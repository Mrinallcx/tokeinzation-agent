import "dotenv/config";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as esbuild from "esbuild";
import { allowedMcpHosts, getChainConfig, publicBaseUrl } from "./config.ts";
import { createTokenizationMcp } from "./mcp.ts";
import { buildMetadata } from "./metadata.ts";
import { assetFields, assetTypes, getAssetType, validateFields } from "./schemas.ts";
import { getTokenization, newId, saveTokenization, type Tokenization } from "./store.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const MCP_PATH = "/mcp";
const port = Number(process.env.PORT ?? 8787);

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function send(res: ServerResponse, status: number, body: unknown, type = "application/json; charset=utf-8") {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { "content-type": type, "access-control-allow-origin": "*" });
  res.end(payload);
}

function cors(res: ServerResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "content-type, mcp-session-id, mcp-protocol-version"
  );
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");
}

async function readJson<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8") || "{}";
  return JSON.parse(raw) as T;
}

function hostAllowed(req: IncomingMessage): boolean {
  const configured = process.env.MCP_ALLOWED_HOSTS?.trim();
  if (!configured || configured === "*") return true;
  const host = (req.headers.host ?? "").split(":")[0];
  const allowed = allowedMcpHosts();
  if (allowed.includes(host)) return true;
  try {
    if (process.env.PUBLIC_BASE_URL) {
      const pub = new URL(process.env.PUBLIC_BASE_URL);
      if (pub.hostname === host) return true;
    }
  } catch {
    // ignore invalid PUBLIC_BASE_URL
  }
  return allowed.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

async function createRecord(
  assetType: string,
  fields: Record<string, string>,
  baseUrl: string
): Promise<Tokenization> {
  const checked = validateFields(assetType, fields);
  if (!checked.ok) {
    throw Object.assign(new Error(checked.error), { status: 400 });
  }
  const typed = assetType as Tokenization["assetType"];
  const metadata = buildMetadata(typed, checked.values);
  const id = newId();
  return saveTokenization({
    id,
    assetType: typed,
    fields: checked.values,
    metadata,
    tokenUri: `${baseUrl}/metadata/${id}.json`,
    mintUrl: `${baseUrl}/mint.html?id=${id}`,
    status: "ready_to_mint",
    createdAt: new Date().toISOString(),
  });
}

async function bundleMint(): Promise<void> {
  await esbuild.build({
    absWorkingDir: root,
    entryPoints: ["src/web/mint.ts"],
    bundle: true,
    outfile: "public/mint.js",
    format: "iife",
    platform: "browser",
    target: "es2022",
    logLevel: "silent",
  });
}

function serveStatic(url: URL, res: ServerResponse): boolean {
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  if (pathname.includes("..")) return false;
  const filePath = path.join(publicDir, pathname);
  if (!filePath.startsWith(publicDir) || !existsSync(filePath)) return false;
  const ext = path.extname(filePath);
  res.writeHead(200, { "content-type": mime[ext] ?? "application/octet-stream" });
  res.end(readFileSync(filePath));
  return true;
}

const httpServer = createServer(async (req, res) => {
  try {
    if (!req.url) {
      send(res, 400, { error: "Missing URL" });
      return;
    }

    const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
    cors(res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/health") {
      send(res, 200, { ok: true, chain: getChainConfig() });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/config") {
      send(res, 200, getChainConfig());
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/asset-types") {
      send(
        res,
        200,
        assetTypes.map((type) => ({ ...type, fields: assetFields[type.id] }))
      );
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/tokenizations") {
      const body = await readJson<{ assetType?: string; fields?: Record<string, string> }>(req);
      const asset = getAssetType(body.assetType);
      if (!asset) {
        send(res, 400, { error: "Choose real-estate, artwork, or invoice." });
        return;
      }
      const record = await createRecord(asset.id, body.fields ?? {}, publicBaseUrl(req));
      send(res, 201, record);
      return;
    }

    const tokenizationMatch = url.pathname.match(/^\/api\/tokenizations\/([^/]+)$/);
    if (req.method === "GET" && tokenizationMatch) {
      const record = await getTokenization(tokenizationMatch[1]);
      if (!record) {
        send(res, 404, { error: "Tokenization not found." });
        return;
      }
      send(res, 200, record);
      return;
    }

    const confirmMatch = url.pathname.match(/^\/api\/tokenizations\/([^/]+)\/confirm$/);
    if (req.method === "POST" && confirmMatch) {
      const record = await getTokenization(confirmMatch[1]);
      if (!record) {
        send(res, 404, { error: "Tokenization not found." });
        return;
      }
      const body = await readJson<{ txHash?: string; tokenId?: string; owner?: string }>(req);
      if (!body.txHash) {
        send(res, 400, { error: "txHash is required." });
        return;
      }
      record.status = "minted";
      record.txHash = body.txHash;
      record.tokenId = body.tokenId;
      record.owner = body.owner;
      await saveTokenization(record);
      send(res, 200, record);
      return;
    }

    const metadataMatch = url.pathname.match(/^\/metadata\/([^/]+)\.json$/);
    if (req.method === "GET" && metadataMatch) {
      const record = await getTokenization(metadataMatch[1]);
      if (!record) {
        send(res, 404, { error: "Metadata not found." });
        return;
      }
      send(res, 200, record.metadata);
      return;
    }

    if (req.method === "GET" && url.pathname === "/.well-known/openai-apps-challenge") {
      send(res, 200, process.env.OPENAI_APPS_CHALLENGE ?? "", "text/plain; charset=utf-8");
      return;
    }

    if (url.pathname === MCP_PATH) {
      if (!hostAllowed(req)) {
        send(res, 421, { error: "Host not allowed. Add it to MCP_ALLOWED_HOSTS." });
        return;
      }

      const server = createTokenizationMcp(publicBaseUrl(req));
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });

      res.on("close", () => {
        transport.close();
        server.close();
      });

      await server.connect(transport);
      await transport.handleRequest(req, res);
      return;
    }

    if (req.method === "GET" && serveStatic(url, res)) return;

    send(res, 404, { error: "Not found" });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    const message = error instanceof Error ? error.message : "Server error";
    if (!res.headersSent) send(res, status, { error: message });
  }
});

await bundleMint();

httpServer.listen(port, () => {
  const chain = getChainConfig();
  console.log(`Tokenization plugin`);
  console.log(`  Web demo:  http://localhost:${port}`);
  console.log(`  Mint page: http://localhost:${port}/mint.html`);
  console.log(`  MCP:       http://localhost:${port}/mcp`);
  console.log(`  Network:   ${chain.chainName} (${chain.chainId})`);
  console.log(`  Contract:  ${chain.contractAddress || "not deployed — set CONTRACT_ADDRESS after npm run deploy:sepolia"}`);
});

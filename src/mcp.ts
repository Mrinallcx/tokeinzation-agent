import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getChainConfig, publicBaseUrl } from "./config.ts";
import { buildMetadata } from "./metadata.ts";
import { assetFields, assetTypes, getAssetType, validateFields } from "./schemas.ts";
import { getTokenization, newId, saveTokenization, type Tokenization } from "./store.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const widgetHtml = readFileSync(path.join(root, "public", "widget.html"), "utf8");
const WIDGET_URI = "ui://widget/tokenize.html";

const assetTypeSchema = z.enum(["real-estate", "artwork", "invoice"]);

function widgetMeta(invoking: string, invoked: string) {
  return {
    ui: { resourceUri: WIDGET_URI },
    "openai/outputTemplate": WIDGET_URI,
    "openai/widgetAccessible": true,
    "openai/toolInvocation/invoking": invoking,
    "openai/toolInvocation/invoked": invoked,
  };
}

function payload(baseUrl: string, tokenization?: Tokenization, assetType?: string) {
  const selected = getAssetType(assetType ?? tokenization?.assetType) ?? null;
  return {
    assetTypes,
    selectedType: selected?.id ?? null,
    fields: selected ? assetFields[selected.id] : [],
    tokenization: tokenization ?? null,
    chain: getChainConfig(),
    mintUrl: tokenization?.mintUrl ?? null,
    baseUrl,
  };
}

function reply(text: string, data: ReturnType<typeof payload>) {
  return {
    content: [{ type: "text" as const, text }],
    structuredContent: data,
  };
}

export function createTokenizationMcp(baseUrl: string) {
  const server = new McpServer({
    name: "tokenization-plugin",
    version: "0.1.0",
  });

  registerAppResource(
    server,
    "tokenize-widget",
    WIDGET_URI,
    {
      description: "Form and mint preview for tokenizing an asset",
      mimeType: RESOURCE_MIME_TYPE,
    },
    async () => ({
      contents: [
        {
          uri: WIDGET_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: widgetHtml,
        },
      ],
    })
  );

  registerAppTool(
    server,
    "list_asset_types",
    {
      title: "List asset types",
      description:
        "List the assets a user can tokenize (real estate, artwork, invoice) and the form fields for each type.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
        destructiveHint: false,
      },
      _meta: widgetMeta("Loading asset types", "Ready to tokenize"),
    },
    async () =>
      reply(
        "You can tokenize real estate, artwork, or an invoice. Ask the user which one, then call start_tokenization.",
        payload(baseUrl)
      )
  );

  registerAppTool(
    server,
    "start_tokenization",
    {
      title: "Start tokenization",
      description:
        "Begin tokenizing an asset. Call when the user wants to tokenize something. Optionally pass assetType: real-estate, artwork, or invoice. Shows the type-specific form.",
      inputSchema: {
        assetType: assetTypeSchema.optional().describe("real-estate, artwork, or invoice"),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
        destructiveHint: false,
      },
      _meta: widgetMeta("Opening the form", "Form ready"),
    },
    async (args) => {
      const assetType = args?.assetType;
      const selected = getAssetType(assetType);
      const text = selected
        ? `Collect these ${selected.name} details, then call submit_tokenization: ${assetFields[selected.id].map((field) => field.label).join(", ")}.`
        : "Ask which asset to tokenize: real estate, artwork, or invoice. Then call start_tokenization with that assetType.";
      return reply(text, payload(baseUrl, undefined, assetType));
    }
  );

  registerAppTool(
    server,
    "submit_tokenization",
    {
      title: "Submit tokenization",
      description:
        "Save the filled form, generate NFT metadata, and return a wallet mint URL. Call after the user has provided every required field. The plugin does not mint; the user must sign in their wallet.",
      inputSchema: {
        assetType: assetTypeSchema.describe("real-estate, artwork, or invoice"),
        fields: z
          .record(z.string(), z.string())
          .describe("Map of field id to user-provided value from the asset form"),
      },
      annotations: {
        readOnlyHint: false,
        openWorldHint: true,
        destructiveHint: false,
      },
      _meta: widgetMeta("Building metadata", "Ready to mint"),
    },
    async (args) => {
      const assetType = args?.assetType;
      const fields = args?.fields ?? {};
      const checked = validateFields(assetType ?? "", fields);
      if (!checked.ok) {
        return reply(checked.error, payload(baseUrl, undefined, assetType));
      }

      const metadata = buildMetadata(assetType as Tokenization["assetType"], checked.values);
      const id = newId();
      const tokenUri = `${baseUrl}/metadata/${id}.json`;
      const mintUrl = `${baseUrl}/mint.html?id=${id}`;
      const record = await saveTokenization({
        id,
        assetType: assetType as Tokenization["assetType"],
        fields: checked.values,
        metadata,
        tokenUri,
        mintUrl,
        status: "ready_to_mint",
        createdAt: new Date().toISOString(),
      });

      return reply(
        `Metadata is ready for "${metadata.name}". The user must open ${mintUrl} and sign mint() in their wallet. Do not ask for a private key or seed phrase.`,
        payload(baseUrl, record, assetType)
      );
    }
  );

  registerAppTool(
    server,
    "get_tokenization",
    {
      title: "Get tokenization",
      description: "Look up a tokenization by id, including metadata, mint URL, and on-chain status after the user signs.",
      inputSchema: {
        id: z.string().min(1).describe("Tokenization id returned by submit_tokenization"),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
        destructiveHint: false,
      },
      _meta: widgetMeta("Checking status", "Status loaded"),
    },
    async (args) => {
      const id = args?.id ?? "";
      const record = await getTokenization(id);
      if (!record) {
        return reply(`No tokenization found for ${id}.`, payload(baseUrl));
      }
      const status =
        record.status === "minted"
          ? `"${record.metadata.name}" is minted as token #${record.tokenId}. Tx ${record.txHash}.`
          : `"${record.metadata.name}" is ready. User still needs to sign at ${record.mintUrl}.`;
      return reply(status, payload(baseUrl, record, record.assetType));
    }
  );

  return server;
}

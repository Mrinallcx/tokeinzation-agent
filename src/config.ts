import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { IncomingMessage } from "node:http";

export type ChainConfig = {
  chainId: number;
  chainName: string;
  rpcUrl: string;
  explorerUrl: string;
  contractAddress: `0x${string}` | "";
};

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadDeployedAddress(chainId: number): string {
  if (process.env.CONTRACT_ADDRESS) return process.env.CONTRACT_ADDRESS;
  const dir = path.join(root, "deployments");
  try {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      const record = JSON.parse(readFileSync(path.join(dir, file), "utf8")) as {
        address?: string;
        chainId?: number;
      };
      if (record.chainId === chainId && record.address) return record.address;
    }
  } catch {
    // no deployments yet
  }
  return "";
}

export function getChainConfig(): ChainConfig {
  const chainId = Number(process.env.CHAIN_ID ?? 11155111);
  return {
    chainId,
    chainName: process.env.CHAIN_NAME ?? "Sepolia",
    rpcUrl: process.env.RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com",
    explorerUrl: process.env.EXPLORER_URL ?? "https://sepolia.etherscan.io",
    contractAddress: loadDeployedAddress(chainId) as ChainConfig["contractAddress"],
  };
}

export function publicBaseUrl(req?: IncomingMessage): string {
  if (process.env.PUBLIC_BASE_URL) {
    return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
  }
  const host = req?.headers.host ?? `localhost:${process.env.PORT ?? 8787}`;
  const forwarded = req?.headers["x-forwarded-proto"];
  const proto =
    typeof forwarded === "string"
      ? forwarded.split(",")[0]
      : host.includes("localhost") || host.startsWith("127.0.0.1")
        ? "http"
        : "https";
  return `${proto}://${host}`;
}

export function allowedMcpHosts(): string[] {
  const extra = (process.env.MCP_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);
  return ["localhost", "127.0.0.1", ...extra];
}

export { mintAbi } from "./abi.ts";

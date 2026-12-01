import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NftMetadata } from "./metadata.ts";
import type { AssetType } from "./schemas.ts";

export type TokenizationStatus = "ready_to_mint" | "minted";

export type Tokenization = {
  id: string;
  assetType: AssetType["id"];
  fields: Record<string, string>;
  metadata: NftMetadata;
  tokenUri: string;
  mintUrl: string;
  status: TokenizationStatus;
  createdAt: string;
  txHash?: string;
  tokenId?: string;
  owner?: string;
};

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const dataFile = path.join(dataDir, "tokenizations.json");

let cache: Map<string, Tokenization> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function load(): Promise<Map<string, Tokenization>> {
  if (cache) return cache;
  try {
    const raw = await readFile(dataFile, "utf8");
    const parsed = JSON.parse(raw) as Tokenization[];
    cache = new Map(parsed.map((item) => [item.id, item]));
  } catch {
    cache = new Map();
  }
  return cache;
}

async function persist(map: Map<string, Tokenization>): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  await writeFile(dataFile, `${JSON.stringify([...map.values()], null, 2)}\n`);
}

export async function saveTokenization(record: Tokenization): Promise<Tokenization> {
  const map = await load();
  map.set(record.id, record);
  writeQueue = writeQueue.then(() => persist(map));
  await writeQueue;
  return record;
}

export async function getTokenization(id: string): Promise<Tokenization | undefined> {
  const map = await load();
  return map.get(id);
}

export async function listTokenizations(): Promise<Tokenization[]> {
  const map = await load();
  return [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function newId(): string {
  return crypto.randomUUID().slice(0, 8);
}

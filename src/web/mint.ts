import { encodeFunctionData, getAddress } from "viem";
import { mintAbi } from "../abi.ts";

type ChainConfig = {
  chainId: number;
  chainName: string;
  rpcUrl: string;
  explorerUrl: string;
  contractAddress: string;
};

type Tokenization = {
  id: string;
  assetType: string;
  metadata: { name: string; description: string; attributes: { trait_type: string; value: string }[] };
  tokenUri: string;
  status: string;
  txHash?: string;
  tokenId?: string;
  owner?: string;
};

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
    };
  }
}

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const $ = (id: string) => document.getElementById(id)!;

function hexChainId(id: number) {
  return `0x${id.toString(16)}`;
}

function explorerTx(chain: ChainConfig, hash: string) {
  return `${chain.explorerUrl}/tx/${hash}`;
}

async function ensureChain(chain: ChainConfig) {
  const ethereum = window.ethereum;
  if (!ethereum) throw new Error("No wallet found. Install MetaMask.");
  const current = (await ethereum.request({ method: "eth_chainId" })) as string;
  if (current.toLowerCase() === hexChainId(chain.chainId).toLowerCase()) return;

  try {
    await ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: hexChainId(chain.chainId) }],
    });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 4902) throw error;
    await ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: hexChainId(chain.chainId),
          chainName: chain.chainName,
          nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
          rpcUrls: [chain.rpcUrl],
          blockExplorerUrls: [chain.explorerUrl],
        },
      ],
    });
  }
}

async function waitForReceipt(hash: string) {
  const ethereum = window.ethereum!;
  for (let i = 0; i < 60; i += 1) {
    const receipt = (await ethereum.request({
      method: "eth_getTransactionReceipt",
      params: [hash],
    })) as { status?: string; logs?: { topics: string[] }[] } | null;
    if (receipt) return receipt;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("Timed out waiting for confirmation. Check the transaction in your wallet.");
}

function tokenIdFromReceipt(receipt: { logs?: { topics: string[] }[] }) {
  const log = receipt.logs?.find((item) => item.topics?.[0]?.toLowerCase() === TRANSFER_TOPIC);
  const topic = log?.topics?.[3];
  if (!topic) return "";
  return BigInt(topic).toString();
}

function setStatus(text: string, kind: "info" | "error" | "ok" = "info") {
  const el = $("status");
  el.hidden = false;
  el.dataset.kind = kind;
  el.textContent = text;
}

async function main() {
  const id = new URLSearchParams(window.location.search).get("id");
  if (!id) {
    setStatus("Missing tokenization id.", "error");
    return;
  }

  const [record, chain] = await Promise.all([
    fetch(`/api/tokenizations/${id}`).then(async (res) => {
      if (!res.ok) throw new Error("Tokenization not found.");
      return res.json() as Promise<Tokenization>;
    }),
    fetch("/api/config").then((res) => res.json() as Promise<ChainConfig>),
  ]);

  $("asset-name").textContent = record.metadata.name;
  $("token-uri").textContent = record.tokenUri;
  $("network").textContent = chain.chainName;
  $("contract").textContent = chain.contractAddress || "Not deployed yet";

  const attrs = $("attrs");
  attrs.replaceChildren();
  for (const attr of record.metadata.attributes) {
    const row = document.createElement("div");
    row.className = "meta-row";
    row.innerHTML = `<dt></dt><dd></dd>`;
    row.querySelector("dt")!.textContent = attr.trait_type;
    row.querySelector("dd")!.textContent = attr.value;
    attrs.appendChild(row);
  }

  const connectBtn = $("connect") as HTMLButtonElement;
  const mintBtn = $("mint") as HTMLButtonElement;
  let account = "";

  if (!chain.contractAddress) {
    setStatus("Deploy AssetToken first, then set CONTRACT_ADDRESS in .env and restart.", "error");
    connectBtn.disabled = true;
    mintBtn.disabled = true;
  }

  if (record.status === "minted" && record.txHash) {
    setStatus(`Already minted as token #${record.tokenId}.`, "ok");
    mintBtn.disabled = true;
    $("explorer").hidden = false;
    ($("explorer") as HTMLAnchorElement).href = explorerTx(chain, record.txHash);
    ($("explorer") as HTMLAnchorElement).textContent = "View transaction";
  }

  connectBtn.addEventListener("click", async () => {
    try {
      if (!window.ethereum) throw new Error("Install MetaMask and refresh this page.");
      await ensureChain(chain);
      const accounts = (await window.ethereum.request({ method: "eth_requestAccounts" })) as string[];
      account = getAddress(accounts[0]);
      $("wallet").textContent = account;
      mintBtn.disabled = !chain.contractAddress || record.status === "minted";
      setStatus("Wallet connected. Review the details, then mint. Your wallet will ask you to approve or reject.", "info");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not connect wallet.", "error");
    }
  });

  mintBtn.addEventListener("click", async () => {
    try {
      if (!window.ethereum) throw new Error("Install MetaMask.");
      if (!account) throw new Error("Connect your wallet first.");
      if (!chain.contractAddress) throw new Error("Contract is not deployed.");
      await ensureChain(chain);

      const data = encodeFunctionData({
        abi: mintAbi,
        functionName: "mint",
        args: [account as `0x${string}`, record.tokenUri],
      });

      setStatus("Confirm or reject the mint in your wallet.", "info");
      const hash = (await window.ethereum.request({
        method: "eth_sendTransaction",
        params: [{ from: account, to: chain.contractAddress, data }],
      })) as string;

      setStatus("Waiting for confirmation…", "info");
      const receipt = await waitForReceipt(hash);
      if (receipt.status && Number(receipt.status) === 0) {
        throw new Error("Transaction reverted.");
      }

      const tokenId = tokenIdFromReceipt(receipt);
      await fetch(`/api/tokenizations/${id}/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ txHash: hash, tokenId, owner: account }),
      });

      setStatus(tokenId ? `Minted token #${tokenId}.` : "Mint confirmed.", "ok");
      $("explorer").hidden = false;
      ($("explorer") as HTMLAnchorElement).href = explorerTx(chain, hash);
      ($("explorer") as HTMLAnchorElement).textContent = "View transaction";
      mintBtn.disabled = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Mint failed.";
      const rejected = /reject|denied|user rejected/i.test(message);
      setStatus(rejected ? "You rejected the mint. Nothing was created on-chain." : message, "error");
    }
  });
}

main().catch((error) => {
  setStatus(error instanceof Error ? error.message : "Failed to load mint page.", "error");
});

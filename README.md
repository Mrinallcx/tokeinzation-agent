# Tokenization plugin

ChatGPT (or this local web demo) collects asset details, builds NFT metadata, then the **user’s wallet** mints the token. The app never sees a private key.

```text
Choose asset → fill form → metadata JSON → wallet Approve/Reject → NFT on Sepolia
```

## What this repo contains

| Piece | Path | Deploy? |
|---|---|---|
| Web demo (form + review) | `public/` + `src/server.ts` | HTTPS server |
| ChatGPT MCP plugin | `/mcp` + `public/widget.html` | Same server |
| Metadata files | `/metadata/:id.json` | Same server |
| Wallet mint page | `/mint.html` | Same server |
| NFT contract | `contracts/AssetToken.sol` | Sepolia (once) |

You deploy **two** things: the contract on Sepolia, and this Node app on HTTPS. You do not deploy a custodian or a signing bot.

## 1. Run locally (no ChatGPT yet)

Needs Node 20+ and MetaMask.

```bash
cp .env.example .env
npm install
npm run dev
```

Open [http://localhost:8787](http://localhost:8787). You can fill the form and generate metadata immediately. Minting needs the contract below.

## 2. Deploy the NFT contract (Sepolia)

1. Get free Sepolia ETH: [https://sepoliafaucet.com](https://sepoliafaucet.com) (or Alchemy/Google faucets).
2. Put a **deployer** private key in `.env` as `DEPLOYER_PRIVATE_KEY`. Use a throwaway wallet. This key only deploys the contract; users still mint from their own wallets.
3. Run:

```bash
npm run compile
npm run deploy:sepolia
```

4. Copy the printed address into `.env`:

```bash
CONTRACT_ADDRESS=0xYourContract
CHAIN_ID=11155111
```

5. Restart `npm run dev`.

On the mint page: Connect wallet → switch to Sepolia → **Mint NFT**. MetaMask asks Approve or Reject.

## 3. Connect ChatGPT (demo)

ChatGPT cannot call `localhost`. While `npm run dev` is running:

```bash
ngrok http 8787
```

Put the ngrok URL in `.env` and restart the app so metadata links are public:

```bash
PUBLIC_BASE_URL=https://your-subdomain.ngrok-free.app
MCP_ALLOWED_HOSTS=your-subdomain.ngrok-free.app
```

In ChatGPT:

1. Settings → Apps & Connectors → Advanced → enable developer mode.
2. Create a connector / add a custom MCP server.
3. URL: `https://your-subdomain.ngrok-free.app/mcp`
4. In a new chat, mention the plugin and say: **Tokenize an artwork**.

ChatGPT shows the form widget, then a mint link. Signing still happens on `/mint.html` in the browser, because ChatGPT cannot pop MetaMask itself.

## 4. Deploy for other people (laptop off)

| What | Where | Why |
|---|---|---|
| `AssetToken` contract | Sepolia (already done in step 2) | Lives on-chain forever |
| This Node app (`npm start`) | [Railway](https://railway.app), [Render](https://render.com), or [Fly.io](https://fly.io) | ChatGPT and wallets must reach HTTPS |
| Metadata JSON | Served by the same app | `tokenURI` on the NFT |
| Pinata / IPFS | Optional later | Only if you want metadata to survive the server |

Do **not** use Vercel/Netlify serverless for the first deploy. The MCP endpoint is a long-running HTTP server (`POST /mcp`), which fits Railway/Render/Fly better.

Set these env vars on the host:

```bash
PORT=8787
PUBLIC_BASE_URL=https://your-service.up.railway.app
CONTRACT_ADDRESS=0xYourContract
CHAIN_ID=11155111
CHAIN_NAME=Sepolia
RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
EXPLORER_URL=https://sepolia.etherscan.io
MCP_ALLOWED_HOSTS=*
```

Start command: `npm start`

Then point ChatGPT’s MCP URL at `https://your-service.up.railway.app/mcp`.

Public ChatGPT directory listing is optional and needs a stable domain plus OpenAI’s review. For a demo, a private connector is enough.

## MCP tools

| Tool | What ChatGPT uses it for |
|---|---|
| `list_asset_types` | Real estate / artwork / invoice |
| `start_tokenization` | Show the matching form |
| `submit_tokenization` | Save answers, build metadata, return mint URL |
| `get_tokenization` | Status after the user signs |

## Security

- Never paste a seed phrase or private key into ChatGPT or the form.
- `DEPLOYER_PRIVATE_KEY` is only for publishing the contract.
- `mint()` is public on this demo contract so any connected wallet can tokenize a record.
- The NFT is a **record of the form**, not legal ownership of the house, painting, or invoice.

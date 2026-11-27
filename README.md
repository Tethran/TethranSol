# Tethran Solana

**Tethran** is a payout rail for freelance work on Solana: a client funds a milestone in SPL test USDC, the freelancer delivers, and payment releases only after on-chain approval or a 2-of-3 dispute. Each released milestone writes a Receipt PDA — a tokenized invoice (invoice number, amounts, parties) for that completed work. Built for the Dev3pack Global Hackathon (29 Nov 2026).

- Live demo: [https://tethran-solana.vercel.app](https://tethran-solana.vercel.app)
- Demo video: _Coming soon — paste the public URL here once the recording is uploaded._ (Main cut ≤ 3 minutes; a Pollar-track cut ≤ 2 minutes.)
- Public repo: [https://github.com/Tethran/tethran-solana](https://github.com/Tethran/tethran-solana)

This repo is a weekend port of [Tethran](https://github.com/Tethran/Tethran): the product UI is reused; the Ethereum/Solidity contracts are replaced by a new Anchor program on Solana.

## What was pre-existing vs built this weekend

**Pre-existing (from Tethran, not built during the hackathon):**

- The web app under `app/` — Vite, React, TanStack Start, Tailwind, shadcn/ui, role dashboards, invoice and escrow UI.
- Product concept: milestone escrow, approval, dispute, refund, platform fee, settlement receipts.

The original Tethran stack ran Solidity contracts on Sepolia (TestUSDT, MilestoneEscrow, ProviderVault, ReceiptNFT) with a TypeScript backend and Policy Service. That chain layer is **not** in this repo.

**Built during the Dev3pack weekend:**

- The Solana program `programs/tethran_escrow` (Rust / Anchor): PDA-backed escrow vault, 6-decimal mock USDC faucet, client-signed `create_and_fund`, `approve`, `dispute`, on-chain 2-of-3 `cast_decision`, permissionless `release` with a 5% fee split, timeout `refund`, and a soulbound-style Receipt PDA.
- Tests under `tests/`, local validator coverage, and this Solana workspace.

The web app now talks to this program from the browser via `@solana/wallet-adapter` (Phantom, Solflare) and a shared TypeScript client in `lib/escrow`. The client uses `@anchor-lang/core` 1.2.2, which matches this program's Anchor 1.2 IDL — not `@coral-xyz/anchor` 0.32, which is a different line and cannot load this IDL.


## Credits

Original Tethran team, whose UI and product this port starts from:

- **Benedict Isaac** — Engineering
- **Sarah Terwase** — Product Manager
- **Gideon Wada** — Design and Motion

Solana program and hackathon port by Benedict Isaac for Dev3pack 2026.

## Program

- Name: `tethran_escrow`
- Program id: `2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p`
- Devnet program: [Solana Explorer](https://explorer.solana.com/address/2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p?cluster=devnet)
- Mock USDC mint (PDA `["mint"]`): [`2J3otsCL5SYDvF3GGHUjNnaFaA2CR7w9hphZpFovMARo`](https://explorer.solana.com/address/2J3otsCL5SYDvF3GGHUjNnaFaA2CR7w9hphZpFovMARo?cluster=devnet)
- Config PDA: [`8bwEmguYEKNRUJ5rLDFagcCTc5XGMCH4hgstm9ghUppe`](https://explorer.solana.com/address/8bwEmguYEKNRUJ5rLDFagcCTc5XGMCH4hgstm9ghUppe?cluster=devnet)
- Initialize tx: [Explorer](https://explorer.solana.com/tx/4VEYhL4ZS33HEDHVsmPhBh2d8Yyf4TyHHbKqGpde4DRCQk5fmFKcL5tabMPPxaRQ1AnoRLUPDkdYgL4B4Z5GeeK7?cluster=devnet)
- Live app: [https://tethran-solana.vercel.app](https://tethran-solana.vercel.app)

The program keypair that signs this id is **not** in this repository. Keep `keys/tethran_escrow-keypair.json` only on your machine (it is gitignored). To deploy (or upgrade) with the same program id against a reliable RPC:

```bash
mkdir -p target/deploy
cp keys/tethran_escrow-keypair.json target/deploy/tethran_escrow-keypair.json
solana program deploy target/deploy/tethran_escrow.so \
  --program-id keys/tethran_escrow-keypair.json \
  --url https://api.devnet.solana.com \
  --use-rpc \
  --with-compute-unit-price 10000 \
  --max-sign-attempts 60
```

If a write fails, resume with `--buffer <ADDRESS>`, or close leftover buffers to reclaim SOL: `solana program close --buffers --bypass-warning`. If you do not have the program keypair, a new deploy will use a new id — update `declare_id!`, `VITE_PROGRAM_ID`, and this README.
- Token: 6-decimal mock SPL mint, PDA `["mint"]`, mint authority = config PDA. Faucet instruction `mint_test_usdc`.
- Fee: 500 bps (5%), deducted on `release` only; refunds return 100% to the funder.

### Instructions

| Instruction | Who | What |
|---|---|---|
| `initialize` | authority | Creates config + mock mint (`fee_bps=500`) |
| `mint_test_usdc` | anyone (payer) | Faucet: mint test tokens to a recipient ATA |
| `create_and_fund` | client | Creates milestone + vault PDAs, pulls tokens from the client |
| `approve` | client | Funded → Approved |
| `dispute` | client or provider | Funded → Disputed, extends timeout by 7 days |
| `cast_decision` | client, provider or arbiter | On-chain vote; two agreeing votes settle (Approved or refund) |
| `release` | anyone (crank) | After Approved: net to provider ATA, fee to fee_recipient, write Receipt PDA |
| `refund` | anyone (crank) | After timeout, Funded or Disputed: full amount to funder |
| `refund_approved` | releaser during hold, or funder after hold+3d grace | Rescue / chargeback path |

### PDAs

- Config: `["config"]`
- Mint: `["mint"]`
- Milestone: `["milestone", milestone_id]`
- Vault token account: `["vault", milestone_id]` (authority = milestone PDA)
- Receipt: `["receipt", milestone_id]`

### Payments, stablecoins, and tokenized invoices

Tethran is a Solana payments app: milestone escrow and payouts use an SPL test-USDC mint (6 decimals), with Solana Actions / Blinks for pay-in links. On `release`, 95% goes to the freelancer's ATA and a 5% platform fee to the fee recipient; a Receipt PDA is written as an on-chain invoice for that real-world work (invoice number `INV-` + the first eight hex characters of the milestone id, gross / fee / net, bill-from and bill-to). The shareable page is `/receipt/:id`.

## Solana libraries and SDKs

The program and app make substantial use of:

- **Anchor 1.2.2** — Rust program in `programs/tethran_escrow` and its IDL.
- **`@anchor-lang/core` 1.2.2** — TypeScript client in `lib/escrow` (not `@coral-xyz/anchor` 0.32, which cannot load this IDL).
- **`@solana/web3.js`** — connections, transactions, and Explorer links.
- **`@solana/spl-token`** — mock USDC mint, associated token accounts, escrow vault, fee split, and the sandbox cash-out transfer.
- **`@solana/wallet-adapter-react`**, **`-react-ui`**, Phantom and Solflare adapters — connect and sign.
- **Solana Actions / Blinks** — `GET`/`POST` `/api/actions/pay` and `GET /actions.json` (Solana Pay-style links via [dial.to](https://dial.to)).
- **Memo program** (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) — memo on the sandbox cash-out transfer.
- **`@pollar/core` and `@pollar/react`** — optional freelancer wallet, social login, and stablecoin send/receive on Solana (see Pollar below).

## Quick start

Prerequisites: Rust (1.89), Solana/Agave CLI, Anchor 1.2.2, Node 22+.

```bash
# Anchor 1.2 defaults to surfpool; this workspace uses the classic local validator.
anchor test --validator legacy
```

Toolchain used to develop this checkout: rustc 1.89.0, solana-cli 4.4.1 (Agave), anchor-cli 1.2.2, Node v24.

The program is deployed and initialized on Solana devnet. The live demo at https://tethran-solana.vercel.app talks to it.


## Frontend (Solana)

The app under `app/` is the pre-existing Tethran UI, rewired to the program:

- Connect Phantom or Solflare. `ConnectionProvider` reads `VITE_SOLANA_RPC` / `VITE_SOLANA_CLUSTER`.
- Program calls (via the shared client): `mint_test_usdc`, `create_and_fund`, `approve`, `dispute`, `cast_decision`, `release`, `refund`. The receipt page reads the Receipt PDA. Each transaction links to Solana Explorer (devnet cluster, or a custom local URL).
- Addresses are compared and validated as case-sensitive base58 (`isPubkey` / `samePubkey`). Do not lowercase them.
- Operator vault and WDK/Sepolia send are stubbed. Copy is Solana / test USDC. Product framing: a payout rail for Nigerian freelancers (USDC in, work approved or disputed on-chain, naira out next). The wallet and milestone pages have **Payout with Pollar** (when a key is set) and a **Cash out to naira** sandbox. There is no live naira off-ramp.
- Contract metadata lives in this browser (`localStorage`). The optional HTTP backend is unused on the on-chain path.

```bash
cp .env.example .env          # defaults to localnet
# In another terminal: solana-test-validator, then:
npx tsx scripts/init.ts       # initialize config + mint
npm --prefix app run dev      # http://localhost:3000
```

`npm run build` (from the repo root or `app/`) type-bundles the app.

## Scripts

```bash
# Initialize config + mock mint on a cluster (uses ~/.config/solana/id.json)
CLUSTER=localnet npx tsx scripts/init.ts
CLUSTER=devnet   npx tsx scripts/init.ts

# Headless happy path against a running, initialized validator (same client as the app)
CLUSTER=localnet npx tsx scripts/smoke.ts

# Start (or reuse) a local validator, deploy, init, and smoke
bash scripts/local-smoke.sh
```


## Solana Actions / Blinks

`GET`/`POST` `/api/actions/pay` (plus `GET /actions.json`) implement a "Pay this milestone" Action per the Solana Actions spec. The POST body is `{ "account": "<payer>" }` and the response is a base64 `create_and_fund` transaction for that account.

The Action URL is self-contained (milestone id, amount, provider, arbiter, timeout, title) because contract metadata lives in the browser. Invoice and milestone pages have a **Share pay link** button that copies a [dial.to](https://dial.to) Blink URL:

```
https://dial.to/?action=solana-action%3Ahttps%3A%2F%2F<origin>%2Fapi%2Factions%2Fpay%3F...
```

dial.to needs a public HTTPS origin. Locally, copy the Action URL or set `VITE_PUBLIC_URL` to a tunnel. CORS headers allow any Action client (`Access-Control-Allow-Origin: *` on these routes only).

```bash
# After the program is initialized on localnet:
CLUSTER=localnet npx tsx scripts/test-action.ts
```

That script POSTs the Action handler, signs the returned transaction, and asserts the milestone is Funded.

## Cash out to naira (sandbox)

After release, the freelancer can open **Cash out to naira** on the milestone or wallet page: pick a Nigerian bank, enter a 10-digit account number, see a USDC→NGN quote, and confirm.

What actually happens:

1. An indicative rate is fetched from the public Textile USDC/NGN feed, or Frankfurter USD/NGN as a proxy, or a fixed `VITE_USDC_NGN_RATE` fallback. The source is labelled; it is not a guaranteed payout quote.
2. The wallet sends a **real SPL USDC transfer** to the sandbox settlement address (`VITE_OFFRAMP_SETTLEMENT`, or the program fee-recipient) with an SPL memo `tethran:payout:<id>`.
3. A payout record is stored in this browser (`pending` → `paid` once the transfer confirms).

This is clearly labelled **Sandbox payout**. **No naira is sent to a real bank. There is no live naira off-ramp.**

The flow goes through an `OffRampProvider` interface (`lib/offramp`). `SandboxNgnProvider` is the naira path used in the demo. The Pollar NGN provider stays unimplemented on purpose — Pollar does not offer a Nigerian naira off-ramp (see below).

## AI delivery check, Firecrawl, and arbiter

At contract creation, each milestone has acceptance criteria (separate with `;` or new lines). The freelancer submits a GitHub PR/repo URL, an optional live site / docs / PDF URL, and notes. `POST /api/delivery/check` fetches GitHub via the public API and fetches the live URL with **Firecrawl v2** (`POST https://api.firecrawl.dev/v2/scrape`) when `FIRECRAWL_API_KEY` is set (markdown + HTML, with optional change-tracking). If the key is missing, the server falls back to a plain HTTP fetch and the UI does not claim Firecrawl. When a source was actually scraped by Firecrawl, the verdict card shows **Evidence fetched via Firecrawl**. If `GROQ_API_KEY` or `GEMINI_API_KEY` is present, an LLM scores each criterion against the cleaned evidence; otherwise the UI is clearly marked **AI unavailable** and the delivery is still recorded. The verdict JSON is stored off-chain; its SHA-256 is submitted on-chain with `submit_delivery` and copied onto the Receipt at release. Source metadata (including `fetchedVia`) is not part of the hash.

Get a free Firecrawl key at [https://firecrawl.dev](https://firecrawl.dev) and set `FIRECRAWL_API_KEY` in the root `.env` and on Vercel (server-only; never prefix with `VITE_`).

If the milestone's arbiter is the server-held AI key (`AI_ARBITER_KEYPAIR`) and confidence is at least `AI_ARBITER_MIN_CONFIDENCE` (default 0.7), `POST /api/delivery/arbitrate` can `cast_decision`. A human arbiter can always be set instead, and can still vote when the AI declines.

## Receipts, reputation and marketplace

- `/receipt/:id` is a shareable on-chain invoice (invoice number, bill-from / bill-to, gross, 5% fee, net, verdict hash, release transaction). `id` can be the local milestone id or the 32-byte hex on-chain id.
- `/verdict/:hash` shows the stored verdict document.
- `/u/:wallet` aggregates Receipt PDAs for that provider (jobs, earned, disputes, on-time) into a simple badge score.
- `/market` lists skill listings by category, with starting prices in naira and an indicative USDC amount. **Hire** opens a prefilled contract. Demo seed listings are labelled. Listings, messages and verdicts are stored in a JSON file (`data/store.json`, or `TETHRAN_DATA_DIR` — on Vercel this is `/tmp/tethran-data`).
- Each milestone has a simple polling message thread (not realtime).

## Pollar

**Product idea.** After a milestone is released, the freelancer holds test USDC on Solana. Tethran wants a wallet they can sign into without already having Phantom, plus a path to send/receive stablecoins and, later, cash out locally. Pollar is the payments layer we use for that wallet and settlement story.

**User flow.**

1. Client starts a contract and funds escrow in SPL test USDC (wallet adapter or Demo Mode, or a Blink pay link).
2. Freelancer delivers (GitHub + live URL). The AI check may use Firecrawl evidence. Client approves, or a 2-of-3 dispute settles, then anyone can `release`.
3. The Receipt PDA is the invoice for that work.
4. On the wallet or paid-out milestone page, **Payout with Pollar**: sign in (email, Google or GitHub), open a Solana wallet, send or receive stablecoins, optionally open Pollar's local ramp.
5. **Cash out to naira** remains a labelled sandbox. It is not a Pollar ramp, and it does not send naira to a real bank.

**How Pollar is integrated.**

- The app depends on `@pollar/core` and `@pollar/react` (0.12). A client-only island (`PollarWallet`) loads `PollarProvider` in the browser and uses `usePollar` for `openLoginModal`, `openSendModal`, `openReceiveModal`, `openWalletBalanceModal`, and `openRampModal`.
- It is gated by `VITE_POLLAR_API_KEY`. Use a **Test** publishable key (`pub_testnet_…`) from [dashboard.pollar.xyz](https://dashboard.pollar.xyz) → Developers → API keys. Test mode uses **Solana devnet**. Add `https://tethran-solana.vercel.app` (and localhost when developing) under Developers → Websites.
- An optional `POLLAR_SECRET_KEY` (`sec_testnet_…`) is for Pollar's Server API only; do not expose it to the client.
- The Pollar MCP gateway (`https://mcp.api.pollar.xyz/mcp`) is for agent-assisted app setup (create the app, API keys, enable Solana and tokens). It uses a Personal Access Token (`pat_…`), not the publishable key, and is not on the runtime path.
- Pollar's documented local ramps cover LatAm corridors (BRL, COP, MXN, BOB), not NGN. The UI never claims a live naira off-ramp. Tethran's escrow uses a **mock USDC mint** on devnet; Pollar send/receive uses the assets enabled on the Pollar app (typically official USDC). They are not the same token in this demo.
- Without `VITE_POLLAR_API_KEY`, the island explains how to enable Pollar and the rest of the demo still works.

## Demo Mode

**Try demo** (landing and marketplace) uses server-held keypairs for a client, freelancer and arbiter. Visitors do not need Phantom. The UI role switcher is labelled **DEMO**. Transactions are signed on the server (`POST /api/demo/action`) and rate-limited. The real-wallet path is unchanged.

```bash
# After the program is initialized:
CLUSTER=localnet npm run demo:init
CLUSTER=devnet   npm run demo:init
# then add the printed DEMO_*_KEYPAIR paths to .env and restart the app.
```

The script writes `keys/demo-*.json` (gitignored) and mints test USDC. On localnet it airdrops SOL; on devnet it transfers a small amount of SOL from the deployer and leaves a reserve (`DEMO_FUND_SOL` default 0.2, `DEMO_AUTHORITY_RESERVE_SOL` default 2). Those keypairs must never be committed.

### Demo walkthrough (happy path)

1. Click **Try demo**. You start as the demo client; a sample "Logo design" contract is created in this browser.
2. Open the invoice and fund escrow (server signs as the demo client).
3. Switch the DEMO role to **Freelancer**. On the milestone, submit a GitHub URL (and optional live URL). The AI check runs, then `submit_delivery` records the verdict hash.
4. Switch back to **Client** and approve, then release.
5. Switch to **Freelancer** and use **Cash out to naira** (sandbox). No real naira is sent.

### Dispute path

After a delivery, the client (or freelancer) can **Open a dispute**. If the contract used the AI arbiter address, **Ask the AI arbiter to vote** may cast a decision when confidence is high enough. Otherwise switch the DEMO role to **Arbiter** (or Client) and vote on-chain. Two of three parties settle.

## License


The pre-existing UI follows the Tethran project. New program code in `programs/tethran_escrow` is provided for the hackathon submission.

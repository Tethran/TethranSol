# Tethran Solana

Tethran is escrow and instant invoicing for freelancers on Solana. A client locks test USDC in a program-owned escrow; an AI delivery check, with evidence fetched through Firecrawl, scores the work against the milestone's criteria; if the client disagrees, an AI arbiter can vote and two of three parties settle the dispute on-chain. Release writes a Receipt PDA — a shareable, tokenized invoice — and the freelancer's public reputation is built from those receipts.

- Live demo: [https://tethran-solana.vercel.app](https://tethran-solana.vercel.app)
- Program id: [`2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p`](https://explorer.solana.com/address/2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p?cluster=devnet) (Solana devnet)
- Public repo: [https://github.com/Tethran/tethran-solana](https://github.com/Tethran/tethran-solana)
- Demo freelancer reputation: [`/u/5BdVjaGzBuwm7MVSGrLQFfwGnHfABPwNJJJ4yxXrbiAP`](https://tethran-solana.vercel.app/u/5BdVjaGzBuwm7MVSGrLQFfwGnHfABPwNJJJ4yxXrbiAP)

### Demo videos

Paste the public URLs after upload (files are already cut, with voiceover):

- **Main cut** (≤ 3 minutes): `tethran-demo-main.mp4` — _URL to be added._
- **Pollar-track cut** (≤ 2 minutes): `tethran-demo-pollar.mp4` — _URL to be added._

The demo uses **Solana devnet** and **test USDC**. The naira cash-out in the videos and on the site is a labelled **sandbox** (a memo'd test-USDC transfer, not a live naira off-ramp).

## Try it with two real wallets (no demo mode)

Everything below is on Solana devnet with test USDC (no value). You need two wallets (two Phantom/Solflare accounts, or a Pollar email wallet for the freelancer) and a little devnet SOL for fees (the Wallet page has a **Get devnet SOL** button).

1. **Client** connects a wallet on **Wallet** and mints **any amount** of test USDC (no cap; type `237.5` if you like).
2. **Client** opens **Start a contract**, pastes the **freelancer's own wallet address**, sets a milestone with **any amount** and acceptance criteria. The arbiter defaults to the Tethran AI arbiter (a neutral third wallet that only votes if there is a dispute); paste a person's address to use a human arbiter instead.
3. **Client** copies the **contract link** (`/join?c=…`, it holds the agreement but never a key) and sends it to the freelancer, then funds escrow from their own wallet (milestone ids are 32 random bytes, so nothing is guessable).
4. **Freelancer** opens the link on their own device, connects their own wallet, and the page confirms "You are the freelancer on this contract". They submit a GitHub / live URL; the AI delivery check (Firecrawl for the live URL) runs and its verdict hash is written on-chain.
5. **Client** approves (or either side opens a dispute: two of client / freelancer / arbiter decide on-chain); anyone can then **Release**: 95% to the freelancer, 5% fee, and a Receipt PDA.

What each wallet may do is decided by the connected wallet, not by a role switch: only the client's wallet sees Approve, only the freelancer's wallet sees the delivery form, and a wallet that is not a party can only view. Escrows are also **discovered on-chain**: connect a wallet on a fresh browser and every escrow where it is client, freelancer or arbiter appears (titles come from the contract link). There is no admin, pause or operator key in this program: the only privileged account is the one-time `initialize` authority, and funds can only move by approve → release, a 2-of-3 vote, or the timeout refund.

Headless proof with two fresh wallets plus a third arbiter wallet: `CLUSTER=devnet npx tsx scripts/e2e-two-wallets.ts` (custom amounts, deliver, approve, release; dispute, 2-of-3 refund).

## Built before vs during the hackathon

This repo is a weekend port of [Tethran](https://github.com/Tethran/Tethran), which originally existed as an EVM / Sepolia app (TestUSDT, Solidity milestone escrow, a TypeScript backend and Policy Service) built for the W3Node hackathon. That chain layer is **not** in this repository.

**Already existed (not built during Dev3pack):**

- The product idea: milestone escrow, approval, dispute, refund, a platform fee, and settlement receipts.
- The web UI under `app/` — Vite, React, TanStack Start, Tailwind, shadcn/ui, role dashboards, invoice and escrow screens. It was rewired to Solana this weekend; the original Ethereum/Solidity contracts were replaced, not reused.

**Built during Dev3pack (27–29 November 2026), from the first commit in this repo onward:**

- A new Rust / Anchor program, `tethran_escrow`, deployed on Solana devnet (`2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p`): PDA escrow vault, mock USDC faucet, `create_and_fund`, `approve`, `dispute`, on-chain 2-of-3 `cast_decision`, permissionless `release` with a 5% fee, timeout `refund`, `submit_delivery`, and a Receipt PDA (tokenized invoice).
- The TypeScript escrow client (`lib/escrow`) on `@anchor-lang/core` 1.2.2, `@solana/web3.js`, `@solana/spl-token`, and Solana wallet adapter (Phantom, Solflare), plus Solana Actions / Blinks.
- AI delivery check (live Groq, with Gemini as a fallback): evidence from a GitHub repo and a live URL, scored against each acceptance criterion, with the verdict hash written on-chain.
- Firecrawl v2 (`POST /v2/scrape`) as the live-URL evidence source, with an **Evidence fetched via Firecrawl** badge when a source was actually scraped that way.
- AI arbiter: when the milestone's arbiter is the server-held AI key and confidence is high enough, it casts a `cast_decision` vote; two of three settle.
- Public receipts and `/u/:wallet` reputation, a skills marketplace, Demo Mode (server-held demo wallets, auto top-up so the client cannot run dry), a Vercel production build, and a Pollar island (email / Google sign-in, embedded Solana devnet wallet, sandbox naira cash-out).

The app talks to this program from the browser via `@solana/wallet-adapter` and the shared client in `lib/escrow`. That client uses `@anchor-lang/core` 1.2.2, which matches this program's Anchor 1.2 IDL — not `@coral-xyz/anchor` 0.32, which cannot load this IDL.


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
- **Known limitation:** the AI delivery check (the document behind the on-chain verdict hash) lives in that server store. On Vercel the store is `/tmp`, so it can be lost between serverless instances. When it is missing, the other party still sees the on-chain delivery time and verdict hash, and the freelancer's own browser keeps the full check. Escrow state, funds, approvals, votes and releases are all on-chain and are never affected. A production deploy should point the store at Supabase (an adapter is in `lib/store/supabase.ts`).
- Each milestone has a simple polling message thread (not realtime).

## Pollar

**Product idea.** After a milestone is released, the freelancer holds test USDC on Solana. Tethran wants a wallet they can sign into without already having Phantom, plus a path to send/receive stablecoins and, later, cash out locally. Pollar is the payments layer we use for that wallet and settlement story.

**User flow.**

1. Client starts a contract and funds escrow in SPL test USDC (wallet adapter or Demo Mode, or a Blink pay link).
2. Freelancer delivers (GitHub + live URL). The AI check may use Firecrawl evidence. Client approves, or a 2-of-3 dispute settles, then anyone can `release`.
3. The Receipt PDA is the invoice for that work.
4. On the wallet or paid-out milestone page, **Payout with Pollar**: sign in (email or Google), get a Solana wallet, and **use that wallet's address as the freelancer payout address** (copy it, or start a contract that pays it); the release sends the escrow payout straight to it and the page shows its Tethran test-USDC balance. Send, receive and balance open Pollar's own modals; the local ramp is Pollar's.
5. **Cash out to naira** remains a labelled sandbox. It is not a Pollar ramp, and it does not send naira to a real bank.

**How Pollar is integrated.**

- The app depends on `@pollar/core` and `@pollar/react` (0.12). A client-only island (`PollarWallet`) loads `PollarProvider` in the browser and uses `usePollar` for `openLoginModal`, `openSendModal`, `openReceiveModal`, `openWalletBalanceModal`, and `openRampModal`.
- It is gated by `VITE_POLLAR_API_KEY`. Use a **Test** publishable key (`pub_testnet_…`) from [dashboard.pollar.xyz](https://dashboard.pollar.xyz) → Developers → API keys. Test mode uses **Solana devnet**. Add `https://tethran-solana.vercel.app` (and localhost when developing) under Developers → Websites.
- An optional `POLLAR_SECRET_KEY` (`sec_testnet_…`) is for Pollar's Server API only; do not expose it to the client.
- The Pollar MCP gateway (`https://mcp.api.pollar.xyz/mcp`) is for agent-assisted app setup (create the app, API keys, enable Solana and tokens). It uses a Personal Access Token (`pat_…`), not the publishable key, and is not on the runtime path.
- Pollar's documented local ramps cover LatAm corridors (BRL, COP, MXN, BOB), not NGN. The UI never claims a live naira off-ramp. Tethran's escrow uses a **mock USDC mint** on devnet. That mint is enabled as an asset (`tethUSDC`) on the Pollar app, so a Pollar wallet shows it, receives escrow payouts in it, and can send it through Pollar's Send flow (verified on devnet: Pollar `build-sign-submit` of 2 test USDC, finalized).
- Without `VITE_POLLAR_API_KEY`, the island explains how to enable Pollar and the rest of the demo still works.

## Demo Mode

**Try demo** (landing and marketplace) uses server-held keypairs for a client, freelancer and arbiter. Visitors do not need Phantom. The UI role switcher is labelled **DEMO**. Transactions are signed on the server (`POST /api/demo/action`) and rate-limited. The real-wallet path is unchanged.

```bash
# After the program is initialized:
CLUSTER=localnet npm run demo:init
CLUSTER=devnet   npm run demo:init
# then add the printed DEMO_*_KEYPAIR paths to .env and restart the app.
```

The script writes `keys/demo-*.json` (gitignored) and mints test USDC. HTTP e2e (`npm run demo:e2e`) uses a **separate** set of wallets (`keys/e2e-*.json`, `E2E_*_KEYPAIR`) so test runs never write receipts to the public demo freelancer's `/u/` page. On localnet it airdrops SOL; on devnet it transfers a small amount of SOL from the deployer and leaves a reserve (`DEMO_FUND_SOL` default 0.2, `DEMO_AUTHORITY_RESERVE_SOL` default 2). Those keypairs must never be committed.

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

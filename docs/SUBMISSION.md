# Dev3pack submission — Tethran Solana

Copy-paste helper for the hackathon form. Links and claims match the live demo on Solana devnet. The naira cash-out is a sandbox; this is not a live naira ramp. Do not mention any other bounty platform.

## Project name

Tethran Solana

## Short description

**One line.** Escrow and instant invoicing for freelancers on Solana: an AI delivery check (Firecrawl evidence) and an AI arbiter that settles disputes two-of-three, with a tokenized invoice on release.

**Paragraph.** Tethran lets a client lock test USDC in a program-owned Solana escrow, and only release it when the work is actually checked. The freelancer submits a GitHub repo and a live URL; Firecrawl v2 scrapes the live evidence; a live model scores every acceptance criterion and writes a verdict hash on-chain. If the client disagrees, either party opens a dispute, an AI arbiter can vote, and two of three signatures settle it — no support ticket. Release pays the freelancer 95% and a 5% platform fee, and mints a Receipt PDA (a shareable invoice). Those receipts feed a public reputation page. Freelancers can sign in with Pollar for an embedded Solana wallet, or use a labelled sandbox cash-out. The demo runs on Solana devnet with test USDC.

## Links

- Live demo: https://tethran-solana.vercel.app
- Repo: https://github.com/Tethran/tethran-solana
- Program (Solana devnet): https://explorer.solana.com/address/2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p?cluster=devnet
- Program id: `2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p`
- Mock USDC mint: `2J3otsCL5SYDvF3GGHUjNnaFaA2CR7w9hphZpFovMARo`
- Demo freelancer reputation: https://tethran-solana.vercel.app/u/5BdVjaGzBuwm7MVSGrLQFfwGnHfABPwNJJJ4yxXrbiAP
- Demo videos (upload, then paste URLs): main cut `tethran-demo-main.mp4` (≤ 3 min); Pollar cut `tethran-demo-pollar.mp4` (≤ 2 min)

## Main / Best App Overall

Tethran is a complete freelancer payout flow on Solana, not just a contract demo. A visitor can click Try demo — no Phantom required — fund a milestone in test USDC, submit a real repo and docs site, watch an AI check the work with Firecrawl evidence, approve or open a dispute, and see an AI arbiter vote. Two of three signatures settle on-chain. Release pays 95% to the freelancer and 5% to the platform, then writes a Receipt PDA that anyone can verify on Solana Explorer. Those receipts roll up into a public reputation page and a skills marketplace. The program is Rust/Anchor on devnet; the app uses the Solana web3 library, wallet adapter, Demo Mode with auto top-up, Pollar for wallet onboarding, and a clearly labelled sandbox cash-out. It is a finished path from “fund the work” to “here is the invoice.”

## DeFi (payments / stablecoins, invoice receipts)

Tethran is a payments app for stablecoin escrow and invoicing. The client pays in 6-decimal SPL test USDC; `create_and_fund` locks the amount in a program-owned vault. Neither party can take it alone. On `release`, the program splits 95% to the freelancer’s ATA and 5% to the fee recipient in one transaction — there is no operator vault hop. That release also writes a Receipt PDA: invoice number, gross, fee, net, bill-from / bill-to, optional verdict hash, and a disputed flag when the job was settled two-of-three. The receipt page verifies the PDA on-chain and links the transaction on Solana Explorer. Together they are a tokenized invoice for completed work, usable as a simple RWA-style record of a paid milestone, all in stablecoins on Solana devnet.

## Firecrawl

When a freelancer submits a live documentation or project URL, the server calls Firecrawl v2 at `POST https://api.firecrawl.dev/v2/scrape` (markdown and HTML, with optional change-tracking) if `FIRECRAWL_API_KEY` is set. GitHub is fetched via the public API. The cleaned page text, not the raw prompt, is what the AI delivery check reads when it scores each acceptance criterion (met / unmet / unclear) with a short reason. The verdict JSON is stored off-chain; its SHA-256 is submitted on-chain and copied onto the receipt. If a source was actually scraped by Firecrawl, the milestone UI shows an “Evidence fetched via Firecrawl” badge and lists the URL. If the key is missing, the server falls back to a plain HTTP fetch and the UI does not claim Firecrawl. Firecrawl is the evidence layer; the model is the judge; the chain holds the hash.

## Pollar

After release, a freelancer may not already have Phantom. Tethran embeds Pollar (`@pollar/core`, `@pollar/react`) as a client-only island on the wallet and paid-out milestone pages. The freelancer signs in with email, Google or GitHub, and Pollar creates an embedded Solana wallet. The app is provisioned in Pollar test mode on Solana devnet, with Circle’s devnet USDC enabled for send and receive. We never treat this as a live naira ramp: Pollar’s documented local corridors do not include NGN, and the UI says so. The separate “Cash out to naira” card is a labelled sandbox — it sends test USDC to a settlement address with a memo; no naira goes to a real bank. Demo Mode still works if the Pollar key is unset. Test mode, sandbox cash-out, no live off-ramp.

## Nigeria local track

Tethran is built around how Nigerian freelancers actually get paid: a foreign or local client, stablecoin escrow so the money is real before the work starts, and a path toward naira at the end. The product copy, Demo Mode walkthrough, and sandbox cash-out all assume that story — pick a Nigerian bank, see an indicative USDC/NGN quote, confirm a memo’d test-USDC transfer. The marketplace lists work in naira with an indicative USDC amount. Reputation is public and wallet-based, so a freelancer in Lagos or Abeokuta can show completed, on-chain invoices without a platform score. We are honest about what is live: the escrow, AI check, disputes and receipts run on Solana devnet; the naira cash-out is a sandbox, not a licensed ramp. That is the honest local payment rail we could ship in a weekend.

## Solana libraries and SDKs

- Anchor 1.2.2 (Rust program `tethran_escrow` and its IDL)
- `@anchor-lang/core` 1.2.2 (TypeScript client; not `@coral-xyz/anchor` 0.32)
- `@solana/web3.js` (connections, transactions, Explorer links)
- `@solana/spl-token` (mock USDC mint, ATAs, vault, fee split, sandbox transfer)
- `@solana/wallet-adapter-react` / `-react-ui`, Phantom and Solflare adapters
- Solana Actions / Blinks (`/api/actions/pay`, `/actions.json`, dial.to pay links)
- SPL Memo program (memo on the sandbox cash-out)
- `@pollar/core` and `@pollar/react` (embedded wallet, social login, devnet send/receive)

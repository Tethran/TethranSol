# Tethran on Solana (Dev3pack Global Hackathon)

On-chain milestone escrow for cross-border freelance work, ported to **Solana** for the Dev3pack Global Hackathon (29 Nov 2026).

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
- Program id (localnet / intended devnet): `2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p`

The program keypair that signs this id is **not** in this repository. Keep `keys/tethran_escrow-keypair.json` only on your machine (it is gitignored). To deploy with the same program id:

```bash
mkdir -p target/deploy
cp keys/tethran_escrow-keypair.json target/deploy/tethran_escrow-keypair.json
anchor deploy --provider.cluster devnet
```

If you do not have that keypair, `anchor deploy` will use a new id — update `declare_id!`, `VITE_PROGRAM_ID`, and this README.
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

## Quick start

Prerequisites: Rust (1.89), Solana/Agave CLI, Anchor 1.2.2, Node 22+.

```bash
# Anchor 1.2 defaults to surfpool; this workspace uses the classic local validator.
anchor test --validator legacy
```

Toolchain used to develop this checkout: rustc 1.89.0, solana-cli 4.4.1 (Agave), anchor-cli 1.2.2, Node v24.

Devnet deploy is separate and only when the deployer wallet has test SOL.


## Frontend (Solana)

The app under `app/` is the pre-existing Tethran UI, rewired to the program:

- Connect Phantom or Solflare. `ConnectionProvider` reads `VITE_SOLANA_RPC` / `VITE_SOLANA_CLUSTER`.
- Program calls (via the shared client): `mint_test_usdc`, `create_and_fund`, `approve`, `dispute`, `cast_decision`, `release`, `refund`. The receipt page reads the Receipt PDA. Each transaction links to Solana Explorer (devnet cluster, or a custom local URL).
- Addresses are compared and validated as case-sensitive base58 (`isPubkey` / `samePubkey`). Do not lowercase them.
- Operator vault and WDK/Sepolia send are stubbed. Copy is Solana / test USDC. Product framing: a payout rail for Nigerian freelancers (USDC in, work approved or disputed on-chain, naira out next). The wallet and milestone pages have a **Cash out to naira** placeholder — there is no live off-ramp yet.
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

The flow goes through an `OffRampProvider` interface (`lib/offramp`):

- `SandboxNgnProvider` — the implementation used in the demo.
- `PollarProvider` — a stub only. Pollar's docs (docs.pollar.xyz, Nov 2026) list ramp providers for BRL, COP, MXN and BOB; the testnet sandbox anchor is for ARS, PEN and COP on Stellar, not NGN and not Solana USDC. There is no key-free NGN sandbox we could wire. A later integration can implement the same interface.

## License

The pre-existing UI follows the Tethran project. New program code in `programs/tethran_escrow` is provided for the hackathon submission.

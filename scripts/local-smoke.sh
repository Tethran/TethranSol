#!/usr/bin/env bash
# Start (or reuse) a local validator, deploy the program, initialize, and run the smoke client.
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
LEDGER="$ROOT/test-ledger"
RPC="http://127.0.0.1:8899"
PROGRAM_ID="$(solana-keygen pubkey "$ROOT/keys/tethran_escrow-keypair.json")"
SO="$ROOT/target/deploy/tethran_escrow.so"
if [[ ! -f "$SO" ]]; then
  echo "Building program…"
  cp -f "$ROOT/keys/tethran_escrow-keypair.json" "$ROOT/target/deploy/tethran_escrow-keypair.json"
  anchor build
fi
started=0
if ! curl -sS -m 2 -X POST "$RPC" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' | grep -q ok; then
  echo "Starting solana-test-validator…"
  mkdir -p "$LEDGER"
  solana-test-validator --ledger "$LEDGER" --reset --quiet >/tmp/tethran-validator.log 2>&1 &
  started=1
  for i in $(seq 1 40); do
    if curl -sS -m 2 -X POST "$RPC" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' | grep -q ok; then
      break
    fi
    sleep 0.5
  done
fi
solana config set --url "$RPC" >/dev/null
solana airdrop 100 >/dev/null || true
solana program deploy "$SO" --program-id "$ROOT/keys/tethran_escrow-keypair.json"
export CLUSTER=localnet VITE_SOLANA_CLUSTER=localnet VITE_SOLANA_RPC="$RPC" VITE_PROGRAM_ID="$PROGRAM_ID"
npx tsx "$ROOT/scripts/init.ts" --cluster localnet --min-timeout 1
npx tsx "$ROOT/scripts/smoke.ts"
echo "local smoke finished (validator left running=$started)"

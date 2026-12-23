#!/usr/bin/env bash
# P3-02 LOCAL Anvil LP NFT lifecycle runner (official PositionManager; reproducible on a FRESH node).
# - Starts its OWN Anvil on 127.0.0.1 (chain 31337); never reuses or kills another node.
#   P302_PORT unset: first FREE loopback port pair from 8645 upward. P302_PORT set: exactly that
#   port (and PORT+1 for the wrong-chain probe); STOPS if busy.
# - Signs nothing itself: Anvil dev accounts are node-unlocked; forge uses --unlocked and the
#   verifier uses eth_sendTransaction. No private key / mnemonic is read, printed or stored.
# - Stops only the node processes it started. Evidence goes to out-p302/ (gitignored).
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=127.0.0.1
OUT=out-p302
SCRIPT=script/local/P302LocalLp.s.sol:P302LocalLp
mkdir -p "$OUT"

busy() { (exec 3<>"/dev/tcp/${HOST}/$1") 2>/dev/null; }
if [ -n "${P302_PORT:-}" ]; then
  PORT="$P302_PORT"
else
  PORT=""
  for candidate in $(seq 8645 2 8743); do
    if ! busy "$candidate" && ! busy "$((candidate + 1))"; then
      PORT=$candidate
      break
    fi
  done
  [ -n "$PORT" ] || { echo "STOP: no free loopback port pair in 8645-8744" >&2; exit 2; }
fi
BAD_PORT=$((PORT + 1))
RPC="http://${HOST}:${PORT}"
BAD_RPC="http://${HOST}:${BAD_PORT}"
echo "== endpoints: main ${RPC} (chain 31337), wrong-chain probe ${BAD_RPC} (chain 1337)"
for p in "$PORT" "$BAD_PORT"; do
  if busy "$p"; then
    echo "STOP: ${HOST}:${p} is already in use; refusing to reuse or terminate a foreign node" >&2
    exit 2
  fi
done

PIDS=()
cleanup() { for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT

wait_rpc() {
  for _ in $(seq 1 100); do
    cast chain-id --rpc-url "$1" >/dev/null 2>&1 && return 0
    sleep 0.1
  done
  echo "STOP: node at $1 did not start" >&2
  exit 3
}

account() { cast rpc eth_accounts --rpc-url "$1" | python3 -I -c "import json,sys;print(json.load(sys.stdin)[$2])"; }
roles() {
  export P302_DEPLOYER P302_ALICE P302_BOB P302_TRADER P302_MALLORY
  P302_DEPLOYER=$(account "$1" 0)
  P302_ALICE=$(account "$1" 1)
  P302_BOB=$(account "$1" 2)
  P302_TRADER=$(account "$1" 3)
  P302_MALLORY=$(account "$1" 4)
}

echo "== toolchain"
forge --version | head -1
anvil --version | head -1
printf '%s  %s\n' 99f2070b776e9714f1f76c43c229cf99b8978a92938ee8d2364c6de11c1a03d4 .tools/solc-0.8.17 | sha256sum --check
FOUNDRY_SOLC="$PWD/.tools/solc-0.8.17" FOUNDRY_PROFILE=permit2 forge build
forge build

echo "== wrong-chain guard (disposable node, chain 1337)"
anvil --host "$HOST" --port "$BAD_PORT" --chain-id 1337 --silent --max-persisted-states 0 &
PIDS+=($!)
wait_rpc "$BAD_RPC"
if python3 -I -B script/local/p302_verify.py --rpc "$BAD_RPC" --guard-only; then
  echo "STOP: verifier guard accepted chain 1337" >&2
  exit 4
fi
roles "$BAD_RPC"
if forge script "$SCRIPT" --rpc-url "$BAD_RPC" --broadcast --unlocked --sender "$P302_DEPLOYER" --slow \
  >"$OUT/wrong-chain.log" 2>&1; then
  echo "STOP: script broadcast on the wrong chain" >&2
  exit 4
fi
grep -q "WrongChain" "$OUT/wrong-chain.log"
test "$(cast nonce "$P302_DEPLOYER" --rpc-url "$BAD_RPC")" = 0
test "$(cast block-number --rpc-url "$BAD_RPC")" = 0
echo "wrong chain: PRECHECK_BLOCKED (verifier guard + WrongChain(1337), nonce 0, block 0)"
kill "${PIDS[0]}"
PIDS=()

echo "== fresh Anvil ${RPC} (chain 31337)"
anvil --host "$HOST" --port "$PORT" --chain-id 31337 --silent --max-persisted-states 0 &
PIDS+=($!)
wait_rpc "$RPC"
python3 -I -B script/local/p302_verify.py --rpc "$RPC" --guard-only
test "$(cast block-number --rpc-url "$RPC")" = 0
roles "$RPC"

echo "== broadcast official deploy / initialize / fund / finite LP approvals"
forge script "$SCRIPT" --rpc-url "$RPC" --broadcast --unlocked --sender "$P302_DEPLOYER" --slow \
  >"$OUT/broadcast.log" 2>&1 || { tail -40 "$OUT/broadcast.log" >&2; exit 5; }
grep -q "ONCHAIN EXECUTION COMPLETE & SUCCESSFUL" "$OUT/broadcast.log"

echo "== LP NFT lifecycle transactions, receipts, state reconciliation, negatives"
python3 -I -B script/local/p302_verify.py --rpc "$RPC" \
  --broadcast broadcast/P302LocalLp.s.sol/31337/run-latest.json --out "$OUT/report.json"

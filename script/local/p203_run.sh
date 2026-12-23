#!/usr/bin/env bash
# P2-03 LOCAL Anvil end-to-end runner (reproducible on a FRESH node).
# - Starts its OWN Anvil on 127.0.0.1 (chain 31337); never reuses or kills another project's node.
#   P203_PORT unset: picks the first FREE loopback port pair from 8545 upward (P2-04).
#   P203_PORT set: uses exactly that port (and P203_WRONG_CHAIN_PORT or PORT+1); STOPS if busy.
# - Signs nothing itself: Anvil dev accounts are node-unlocked; forge uses --unlocked and the
#   verifier uses eth_sendTransaction. No private key / mnemonic is read, printed or stored.
# - Stops only the node processes it started. Evidence goes to out-p203/ (gitignored).
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=127.0.0.1
OUT=out-p203
SCRIPT=script/local/P203LocalFlow.s.sol:P203LocalFlow
mkdir -p "$OUT"

busy() { (exec 3<>"/dev/tcp/${HOST}/$1") 2>/dev/null; }
if [ -n "${P203_PORT:-}" ]; then
  PORT="$P203_PORT"
  BAD_PORT="${P203_WRONG_CHAIN_PORT:-$((PORT + 1))}"
else
  PORT=""
  for candidate in $(seq 8545 2 8643); do
    if ! busy "$candidate" && ! busy "$((candidate + 1))"; then
      PORT=$candidate
      break
    fi
  done
  [ -n "$PORT" ] || { echo "STOP: no free loopback port pair in 8545-8644" >&2; exit 2; }
  BAD_PORT=$((PORT + 1))
fi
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
if python3 -I script/local/p203_verify.py --rpc "$BAD_RPC" --guard-only; then
  echo "STOP: verifier guard accepted chain 1337" >&2
  exit 4
fi
BAD_DEPLOYER=$(account "$BAD_RPC" 0)
if P203_DEPLOYER="$BAD_DEPLOYER" P203_LP=$(account "$BAD_RPC" 1) P203_TRADER=$(account "$BAD_RPC" 2) \
  forge script "$SCRIPT" --rpc-url "$BAD_RPC" --broadcast --unlocked --sender "$BAD_DEPLOYER" --slow \
  >"$OUT/wrong-chain.log" 2>&1; then
  echo "STOP: script broadcast on the wrong chain" >&2
  exit 4
fi
grep -q "WrongChain" "$OUT/wrong-chain.log"
test "$(cast nonce "$BAD_DEPLOYER" --rpc-url "$BAD_RPC")" = 0
test "$(cast block-number --rpc-url "$BAD_RPC")" = 0
echo "wrong chain: REJECTED_BEFORE_BROADCAST (WrongChain(1337), nonce 0, block 0)"
kill "${PIDS[0]}"
PIDS=()

echo "== fresh Anvil ${RPC} (chain 31337)"
anvil --host "$HOST" --port "$PORT" --chain-id 31337 --silent --max-persisted-states 0 &
PIDS+=($!)
wait_rpc "$RPC"
python3 -I script/local/p203_verify.py --rpc "$RPC" --guard-only
test "$(cast block-number --rpc-url "$RPC")" = 0
export P203_DEPLOYER P203_LP P203_TRADER P203_POOR
P203_DEPLOYER=$(account "$RPC" 0)
P203_LP=$(account "$RPC" 1)
P203_TRADER=$(account "$RPC" 2)
P203_POOR=$(account "$RPC" 3)

echo "== broadcast deploy/initialize/seed/approve/swap/revoke"
forge script "$SCRIPT" --rpc-url "$RPC" --broadcast --unlocked --sender "$P203_DEPLOYER" --slow \
  >"$OUT/broadcast.log" 2>&1 || { tail -40 "$OUT/broadcast.log" >&2; exit 5; }
grep -q "ONCHAIN EXECUTION COMPLETE & SUCCESSFUL" "$OUT/broadcast.log"

echo "== receipts, state reconciliation, on-chain negative cases"
python3 -I script/local/p203_verify.py --rpc "$RPC" \
  --broadcast broadcast/P203LocalFlow.s.sol/31337/run-latest.json --out "$OUT/report.json"

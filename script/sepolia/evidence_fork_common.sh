#!/usr/bin/env bash
# P7-3b part C (C2): shared helpers for the evidence-tool fork runners. SOURCE this file, do not run it.
# Self-review by the model family that wrote it, NOT an independent review.
#
# What it gives a runner (everything LOCAL: an own Anvil fork of Sepolia on a loopback port, chain id 11155111):
#   ef_init OUT          create OUT, status file, helpers note/expect, EXIT trap that stops the node
#   ef_start_node        NOT RUN (exit 3) when LIQSENTRY_SEPOLIA_RPC_URL is unset; first free port from 8845;
#                        sets HOST PORT RPC SENDER; the fork URL is handed only to `anvil --fork-url` and the
#                        node output passes a URL filter
#   ef_deploy VER DIR    the three-stage deploy through script/sepolia/deploy_stage.sh --local-fork
#                        (typed confirmation per stage, Anvil's node-unlocked dev account signs, no key anywhere);
#                        VER is the LS_SALT_VERSION (v1: WETH is currency1, v2: WETH is currency0)
#   ef_snapshot / ef_revert   EVM snapshot of the fork (evm_snapshot / evm_revert)
#   ef_scan_logs         no URL other than the local node in the saved evidence
# The RPC URL of the real network is never printed and never stored.
# Exit codes used by the runners: 0 all assertions hold | 1 an assertion failed | 2 setup | 3 NOT RUN | 6 URL in logs.

HOST=127.0.0.1
OK=0
BAD=0
PIDS=()

ef_cleanup() { for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done; }

ef_init() { # OUT
  OUT="$1"
  mkdir -p "$OUT"
  : >"$OUT/status.txt"
  trap ef_cleanup EXIT
}
note() { echo "$*" | tee -a "$OUT/status.txt"; }
expect() { # NAME ACTUAL EXPECTED
  if [ "$2" = "$3" ]; then OK=$((OK + 1)); note "  OK   $1 (= $3)"; else BAD=$((BAD + 1)); note "  FAIL $1: got '$2', expected '$3'"; fi
}
ef_busy() { (exec 3<>"/dev/tcp/${HOST}/$1") 2>/dev/null; }

ef_start_node() {
  if [ -z "${LIQSENTRY_SEPOLIA_RPC_URL:-}" ]; then
    echo "NOT RUN: LIQSENTRY_SEPOLIA_RPC_URL is not set (this is not a pass)"
    exit 3
  fi
  PORT=""
  for candidate in $(seq 8845 1 8900); do
    if ! ef_busy "$candidate"; then PORT=$candidate; break; fi
  done
  [ -n "$PORT" ] || { echo "STOP: no free loopback port in 8845-8900" >&2; exit 2; }
  RPC="http://${HOST}:${PORT}"
  note "toolchain: $(forge --version | head -1) | $(anvil --version | head -1)"
  note "== local Anvil fork on ${RPC} (chain-id 11155111, URL filtered from logs)"
  anvil --host "$HOST" --port "$PORT" --chain-id 11155111 --silent --max-persisted-states 0 \
    --fork-url "$LIQSENTRY_SEPOLIA_RPC_URL" \
    > >(sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g' >"$OUT/anvil.log") 2>&1 &
  PIDS+=($!)
  for _ in $(seq 1 300); do
    cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && break
    sleep 0.2
  done
  [ "$(cast chain-id --rpc-url "$RPC" 2>/dev/null)" = "11155111" ] || { echo "STOP: fork node did not start with chain id 11155111" >&2; exit 2; }
  SENDER=$(cast rpc eth_accounts --rpc-url "$RPC" | python3 -I -c "import json,sys;print(json.load(sys.stdin)[0])")
  note "forkBlock=$(cast block-number --rpc-url "$RPC") sender(anvil dev account 0, public)=$SENDER"
}

ef_deploy() { # VERSION DIR   (stages A, B, C; each with its typed confirmation)
  local ver="$1" dir="$2" st
  . script/sepolia/addresses_env.sh >/dev/null
  rm -rf "$dir"; mkdir -p "$dir"
  for st in A B C; do
    printf '%s\n' "APPROVE-$st-11155111" | LS_SALT_VERSION="$ver" script/sepolia/deploy_stage.sh --stage "$st" --local-fork "$PORT" --out "$dir" >"$OUT/deploy-$ver-$st.log" 2>&1
    expect "deploy $ver stage $st exit" "$?" "0"
  done
}

ef_snapshot() { cast rpc evm_snapshot --rpc-url "$RPC" | tr -d '"'; }
ef_revert() { # SNAPSHOT_ID
  [ "$(cast rpc evm_revert "$1" --rpc-url "$RPC")" = "true" ]
}

ef_scan_logs() { # files or globs
  if grep -R -n -E '[a-zA-Z][a-zA-Z0-9+.-]*://' "$@" 2>/dev/null | grep -v -E "://${HOST}:" | grep -v '<url-filtered>' | grep -v -E 'https?://(book\.getfoundry\.sh|getfoundry\.sh|github\.com)'; then
    echo "STOP: a non-local URL appears in the saved evidence" >&2
    exit 6
  fi
  if grep -R -n -F -e "$LIQSENTRY_SEPOLIA_RPC_URL" "$@" >/dev/null 2>&1; then
    echo "STOP: the real RPC URL appears in the saved evidence" >&2
    exit 6
  fi
  note "evidence scan: no non-local URL and no real RPC URL in the saved evidence"
}

# Running LiqSentry locally

The operational detail behind the short "Run locally" section of [`README.md`](../README.md#run-locally):
the full build and test commands, the local web demo on Anvil, the `/activity` and `/lab` pages, the
web security headers, CI, and the wallet rule for every devstack rebuild.

Everything here runs on a local machine or a local Anvil node (chain 31337), except the last section, an
operations note for the Sepolia demo that describes a call made from your own wallet. No command in this
file signs or sends a transaction to a public network.

## Requirements

Linux x86_64, git, curl, Python 3, Node >= 22.18, Foundry **1.7.1** on `PATH`. Docker is also needed
for the indexer's PostgreSQL tests (`test:pg`, `test:anvil`); it is not needed for the rest. The
indexer declares Node >= 22.18 (`engines`) and runs its `.ts` files directly; CI uses 24.19.0.

Foundry has to be exactly 1.7.1, commit `4072e48705af9d93e3c0f6e29e93b5e9a40caed8` (the pin in
`script/ci/bootstrap.sh`; CI installs the same version, `v1.7.1`, in `.github/workflows/ci.yml`). With Foundry's
installer `foundryup` on `PATH`:

```bash
foundryup --install v1.7.1   # installs 1.7.1 and makes it the active forge, cast and anvil
forge --version              # must print "Version: 1.7.1" and the commit above
foundryup --list             # installed versions; `foundryup --use <version>` switches back later
```

`bootstrap.sh` checks `forge`, `cast` and `anvil`; if any of them is another version it prints
`STOP: <tool> is not Foundry 1.7.1 (...)` and exits with status 3. `P204_ALLOW_FOUNDRY_DRIFT=1` skips that
check. Use it only if you accept what it costs: the Solidity compilers are still the checksum-verified ones in
`.tools/`, but `forge fmt --check`, the test runner and its cheatcodes, and Anvil are not the versions CI runs,
so a result on that machine (pass or fail, and the test counts) cannot be compared with CI's.

## Build and full check

```bash
script/ci/bootstrap.sh   # pinned submodules, toolchain check, checksum-verified solc 0.8.26 / 0.8.17
script/ci/verify.sh      # everything below, fail-fast
```

`verify.sh` runs: tracked-file hygiene and secret scan, `forge fmt --check`, the memory-bounded
staged build (`script/ci/staged_build.sh`: Permit2, then each viaIR entry file on its own, then the
full build), `forge test` (unit + fuzz + invariants), the same suite with `--fuzz-runs 1024`, the
P2-03 swap flow, the P3-02 LP NFT lifecycle and the P4 TradeGuard flow on fresh Anvil nodes, the
SDK suites, and the web app's typecheck, unit tests, production build and Playwright browser E2E.

A monolithic cold `forge build` needs one solc job above 3.8 GB and can exhaust a small machine
(it crashed a 7.4 GB WSL host); the staged build peaks below 1.5 GB. On a cold clone it takes
minutes, not seconds: 827 s (49 viaIR stages plus the full build, measured on one WSL2 machine
with about 10 GB RAM on 2026-11-26, at commit `281a04a`); `bootstrap.sh` took 56 s there. `main` at
`45f4772` has 59 viaIR stages; its staged build took 822 s in CI (GitHub-hosted runner, run 49804527159,
2026-12-16). A clean-clone run on a WSL2 machine with about 10 GB RAM (other programs running) took 1,032 s
on `main` at `238467e` (2026-12-16). Expect roughly 14 to 18 minutes on machines like these, longer on a
smaller or busier one. Later runs reuse `out/`.

`verify.sh` does **not** run the indexer suites (`services/indexer`) or the Security Lab; they have
their own commands below and their own workflows (`indexer.yml`, `indexer-anvil.yml`).

### Individual pieces

Run these outside `verify.sh` with the same compiler settings it exports:

```bash
export FOUNDRY_OFFLINE=true FOUNDRY_SOLC=$PWD/.tools/solc-0.8.26
script/ci/staged_build.sh                                                   # memory-bounded build
FOUNDRY_PROFILE=permit2 FOUNDRY_SOLC=$PWD/.tools/solc-0.8.17 forge build   # needed once before tests
forge test                                                                  # Foundry suite
FOUNDRY_INVARIANT_RUNS=256 FOUNDRY_INVARIANT_DEPTH=64 forge test --match-path 'test/invariant/v4/*' -vv
python3 -I test/tradeguard/reference/tradeguard_reference.py --check        # P4 reference vectors
script/local/p4_run.sh                                                      # TradeGuard on a fresh Anvil node
script/local/p302_run.sh                                                    # LP lifecycle on a fresh Anvil node
```

When you run a single test with `--match-test` or `--match-path`, check the `Ran N tests` line:
forge can exit 0 when no test matched.

### Indexer, read API and Security Lab

Run after `bootstrap.sh` and `staged_build.sh`, because the event ABI test and the Anvil tests read
the forge artifacts in `out/`:

```bash
cd services/indexer
npm ci --ignore-scripts --no-audit --no-fund   # its own lockfile; bootstrap.sh installs only the SDK and web
npm run typecheck && npm test                  # unit: no Docker, no Anvil
npm run test:abi                               # needs out/ from staged_build.sh
npm run test:pg                                # needs Docker (own throwaway PostgreSQL 17)
npm run test:anvil                             # needs anvil, out/ and Docker
cd ../.. && script/local/p6_lab_run.sh         # Security Lab: scenarios L01-L11 on its own Anvil node
(cd apps/web && npm run typecheck && npm test) # web unit tests
```

Always check that the `ℹ tests N` line is above 0. The first `test:pg` run may pull the pinned
PostgreSQL image. Details, environment variables and the API routes: `services/indexer/README.md`.
Recorded test counts, with the commit or date of each run, are in the "Tests and CI" section of
[`README.md`](../README.md#tests-and-ci).

The Anvil runners start their own node on a free loopback port, use node-unlocked development
accounts (no private keys are read or stored), refuse to run against a non-31337 chain, and stop
only the node they started. Evidence goes to `out-p203/`, `out-p302/` and `out-p6-lab/` (gitignored).

## Local web demo (Anvil only)

```bash
script/ci/bootstrap.sh && script/ci/staged_build.sh   # once
cd apps/web
npm run devstack        # fresh Anvil on 127.0.0.1:8545, official stack + quoter, 2 seeded pools,
                        # writes public/deployment.local.json (public addresses only); Ctrl+C stops it
npm run dev             # http://127.0.0.1:5317
```

In a browser wallet add network `http://127.0.0.1:8545`, chain id 31337, and import one of the
public Anvil development accounts printed by `anvil` (never use them anywhere else). The app never
switches network by itself, refuses any non-31337 or non-loopback configuration in a local build,
and blocks every transaction when the configured deployment does not match the chain (for example
after Anvil was restarted: run the devstack again and reload). No key, mnemonic or signer exists in
the app or its tests: the browser E2E (`npm run e2e`) injects a test EIP-1193 provider that forwards
to Anvil's node-unlocked accounts.

### Operating rule: every devstack rebuild

In MetaMask (Vietnamese UI) open Cài đặt → Công cụ dành cho nhà lập trình → "Xóa dữ liệu hoạt động
và số nonce" (clear activity and nonce data). A fresh Anvil restarts account nonces at 0 while the
wallet remembers the old ones, so without the reset transactions stay "Chờ xử lý" (pending) on a
nonce mismatch. Check with `cast rpc txpool_status --rpc-url http://127.0.0.1:8545`: `queued` must
be `0x0`.

## `/activity` and `/lab`

Two read-only pages next to the trading UI. They never sign or send anything.

- **`/activity`** reads the indexer read API (GET only): swaps, liquidity changes and positions, 20 rows per page with
  keyset paging, and a sync badge that says how fresh the data is (synced, catching up, node behind, node unstable,
  outdated, needs resync, unknown). Unknown lag is shown as "unavailable", never as 0. A wrong-shaped answer, a lost
  connection or a 429/503 shows a notice with a retry button; it never shows an empty list in place of an error.
- **`/lab`** shows the 11 Security Lab scenarios (L01-L11): expected versus actual and a **TEST** PASS/FAIL per
  scenario, the scope of validity (one local fixture, mock oracle, M = 200 bps) and the known limits (TH-024, TH-049,
  ADV-P4-02b). It reads one sanitized snapshot, `apps/web/public/lab-snapshot.json`; it needs no API and no chain.
  It is a test report, not a proof of protection, and raw mUSDC measurements are never shown as USD.
- Easy/Expert and VI/EN change only the amount of detail and the language, never the requests, the warnings or the checks.
- The pages are addressed by path (`/activity`, `/lab`) through the History API; no router library.
- **API address:** `VITE_LIQSENTRY_API_URL`, default `http://127.0.0.1:8787` (the address the API binds to by default).
  The API allows one browser origin through `LIQSENTRY_API_ORIGIN` (default `http://127.0.0.1:5317`, the web dev server).
  The preview server (`vite preview`) is on `5318`: start the API with `LIQSENTRY_API_ORIGIN=http://127.0.0.1:5318` to use it.
- **Deploy web and API together.** The web schemas are strict: a response with a key the web does not know is refused, not
  ignored. So a new API key needs a new web build at the same time; the contract test below is the early warning.
- **Refresh the Lab snapshot** (the page is only as new as this file): on a clean checkout run
  `script/local/p6_lab_run.sh`, then `node apps/web/scripts/lab-snapshot.ts out-p6-lab/latest.json`
  and commit `apps/web/public/lab-snapshot.json`. The tool drops the command line, rpc port, accounts and receipt hashes.
- **Tests without Docker:** `npm run e2e` runs `/activity` and `/lab` against a small `node:http` fake API on `127.0.0.1:8787`
  (port must be free) that serves the real response shapes. The indexer contract test
  (`services/indexer/test/db/web-contract.pg.ts`, `npm run test:pg` in `services/indexer`) checks that the real API
  answers of all 12 routes pass the web schemas and match the web fixtures.

## Web security headers

`apps/web/public/_headers` (Cloudflare Pages format) sets a strict Content-Security-Policy on every path
(`script-src 'self'` and `style-src 'self'` without `unsafe-inline`, `object-src`/`base-uri`/`form-action`/`frame-ancestors`
`'none'`, `img-src 'self' data:`), plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: no-referrer` and a minimal `Permissions-Policy`. `connect-src` is `'self'` plus origins that
`vite build` fills into `dist/_headers`:

- the API origin from `VITE_LIQSENTRY_API_URL` (the value the app itself uses);
- the RPC origin from `LIQSENTRY_WEB_RPC_URL` (default `http://127.0.0.1:8545`; set it to the `rpcUrl` of the
  `deployment.local.json` you ship);
- hosted Sepolia build only: the RPC origin of the LP inventory scan from `LIQSENTRY_WEB_LOGS_RPC_URL`
  (`apps/web/scripts/hosted-build.ts`). A local build, or one where it equals the RPC origin, drops this source.

A bad value fails the build; an unfilled token is not a valid CSP source, so a file shipped without the build
step fails closed. The Playwright spec `e2e/csp.spec.ts` serves the build with these headers on every page
(Easy/Expert × VI/EN) and fails on any CSP violation. `vite dev` / `vite preview` do not send them.

## CI

Three GitHub Actions workflows run on pushes to `main` and on pull requests (the two indexer
workflows only when a file in their path filter changes), on `ubuntu-24.04` with SHA-pinned actions
and read-only permissions:

| Workflow | File | What it runs |
|---|---|---|
| Foundry Lab and v4 integration | `.github/workflows/ci.yml` | `bootstrap.sh`, then `verify.sh` (build, Foundry suite, Anvil flows, SDK, web unit, build and Playwright) |
| Indexer (P6) | `.github/workflows/indexer.yml` | indexer typecheck, unit tests and PostgreSQL tests |
| Indexer Anvil + Security Lab (P6) | `.github/workflows/indexer-anvil.yml` | staged build, indexer ABI and Anvil tests, then the Security Lab |

The result and test counts of each hosted run are in the repository's Actions tab.

## Sepolia demo: restoring the PoolManager's token balance

The two demo tokens on Sepolia (chain 11155111) are test mocks with no value, and anyone can call their `mint`
(`THREAT-MODEL.md` TM-NEW-11). mWETH is solmate's `MockERC20`, which also has a public
`burn(address from, uint256 value)`, so anyone can burn the mWETH that the PoolManager holds for the demo pool
(TM-NEW-12; accepted by the Owner for the testnet on 16/12/2026).

**Symptom.** A swap that pays out mWETH, or an LP withdrawal that takes mWETH out, reverts when the PoolManager
transfers the token, because the PoolManager holds less mWETH than the pool owes.

**Fix.** Anyone can put the balance back by calling the token's public `mint` with the PoolManager as the
recipient, from any Sepolia wallet. Amounts are raw units (mWETH has 18 decimals, MockUSDC 6). This adds tokens
to the PoolManager's balance only; it does not change the pool's state or any position.

| Token | Address (Sepolia) | Function to call | Can anyone burn it? |
|---|---|---|---|
| mWETH ("MockWETH DEMO", 18 decimals) | `0x4E397C8Bc06ad9FB4bEaA38447758f07F02AF3D8` | `mint(address to, uint256 value)` (`lib/v4-periphery/lib/v4-core/lib/solmate/src/test/utils/mocks/MockERC20.sol:13-15`) | Yes: `burn(address from, uint256 value)` (`MockERC20.sol:17-19`) |
| MockUSDC (6 decimals) | `0x3c16EaBca07170CeeDAB410A918CBA3AF74D437e` | `mint(address to, uint256 amount)` (`test/integration/v4/helpers/MockUSDC.sol:8`) | No: `MockUSDC` has no `burn` |

Recipient `to` = the PoolManager, `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543`. The addresses come from the
deployment record `docs/evidence/p7/sepolia-deploy-2026-12-03.txt`; the PoolManager is also listed in
`docs/deploy/sepolia-sources.md:47`. The mWETH contract is deployed by `script/sepolia/DeploySepolia.s.sol:556`.
MockUSDC cannot be burned, so the burn above does not affect it; its `mint` is listed for completeness.

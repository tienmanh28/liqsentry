# LiqSentry

LiqSentry is a learning and portfolio project working toward a **risk-transparent trading and
liquidity-management layer on top of the official Uniswap v4 contracts**. The product goal is to
help traders and liquidity providers (LPs) see and limit the risks that are easy to miss: an
operator that can move an LP position's value, a swap or withdrawal that pays the wrong recipient,
approvals that never expire, a position that silently went out of range.

[![Foundry Lab and v4 integration](https://github.com/tienmanh28/liqsentry/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/ci.yml)
[![Indexer (P6)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer.yml)
[![Indexer Anvil + Security Lab (P6)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer-anvil.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer-anvil.yml)

**Current state: an integration and verification lab, not a product.** The repository proves how
the official v4 stack behaves (on a local EVM and on a local Anvil node) with tests, invariants and
mined transaction receipts. On top of it sit a TypeScript/viem SDK (transaction builders, position
read model, official V4Quoter) and a React web MVP. Since P7 the TradeGuard hook, its Chainlink
oracle adapter and two mock tokens run on the Sepolia testnet next to the official v4 contracts
there, and a public demo is at https://liqsentry.pages.dev (the P6 indexer and its read-only API
are hosted too). The Security Lab still runs only against a local Anvil node.

> Not production software. Not audited. Deployed only to the Sepolia testnet, not to mainnet;
> its tokens are mocks with no real value. Use only test accounts, on Sepolia or a local chain.

## What exists today

| Area | Status | Where |
|---|---|---|
| Constant-product AMM math lab (Phase 1) | Implemented, tested | `src/lab`, `test/lab` |
| Official v4 pool init, liquidity, settlement (Phase 2) | Tested on Foundry EVM | `test/integration/v4` |
| Official UniversalRouter + Permit2 swaps (Phase 2) | Tested, plus mined receipts on local Anvil | `test/integration/v4`, `script/local/p203_*` |
| Official PositionManager LP NFT lifecycle (Phase 3) | Tested on Foundry EVM | `V4PositionManager.t.sol` |
| Adversarial LP security: operators, ERC-721 permits, NFT receivers, subscribers, malformed batches | Tested | `V4Position*.t.sol` |
| Stateful invariants with an independent ghost model and coverage gates | Tested (fuzzed) | `test/invariant/v4` |
| Independent single-step fee/fee-growth oracle | Tested | `V4FeeOracle.t.sol`, `helpers/V4ReferenceMath.sol` |
| LP NFT lifecycle as real mined transactions on a fresh Anvil node | Verified by script | `script/local/p302_*` |
| TypeScript/viem SDK: transaction builders, Permit2 plans, simulation, recipient guards (WP-1) | Implemented, unit + Anvil tests | `packages/sdk` |
| Position read model, ERC-721 event index, official V4Quoter, 11 risk flags (WP-2) | Implemented, unit + Anvil tests | `packages/sdk` |
| React web MVP: wallet, swap, LP dashboard and actions, risk panel, session activity (WP-3) | Local Anvil devstack, plus a hosted Sepolia build (P7); unit + Playwright browser E2E | `apps/web` |
| TradeGuard hook (`beforeSwap` only: oracle age and price-deviation check) with a mock oracle adapter (P4) and a Chainlink oracle adapter (P7) | Implemented; unit, fuzz, invariant, adversarial and reference-vector tests, plus mined receipts on local Anvil; deployed to the Sepolia testnet only (row below); self-reviewed by the same model family, no independent review from a different model family, not audited | `src/tradeguard`, `test/tradeguard`, `script/local/p4_*` |
| PostgreSQL indexer (reorg-safe worker), read-only HTTP API, `/activity` and `/lab` pages, Security Lab L01-L11 (P6) | Local Anvil; indexer and API also hosted against Sepolia (P7), Security Lab local only; unit, PostgreSQL, Anvil and browser tests; self-reviewed, no independent review yet | `services/indexer`, `apps/web`, `script/local/p6_lab_run.sh` |
| Sepolia testnet: TradeGuard hook, Chainlink ETH/USD oracle adapter, MockWETH/MockUSDC; hosted web, indexer and API (P7) | Deployed (testnet only, mock tokens); self-reviewed, no independent review | `docs/deploy`, `docs/evidence/p7` |

All protocol contracts are the **unmodified official** Uniswap v4-core, v4-periphery
(PoolManager, PositionManager, PositionDescriptor, StateView), Permit2 and UniversalRouter,
pinned as git submodules. LiqSentry-authored Solidity outside the Phase 1 lab is the TradeGuard
hook and its oracle adapters (`src/tradeguard`) plus test and verification code.

## Architecture (today)

```
tests / scripts (LiqSentry)                    official contracts (pinned, unmodified)
-------------------------------------          ------------------------------------------
Foundry tests, fuzz, invariant handler  ---->  PositionManager --unlock--> PoolManager (singleton)
Python verifier (cast-encoded calldata) ---->  UniversalRouter --unlock--> PoolManager
                                               Permit2 (two-layer approvals: ERC-20 -> Permit2 -> spender)
                                               StateView (read-only pool/position state)
```

```
apps/web (React UI, no protocol math)  -->  packages/sdk (viem)  -->  official contracts on Anvil 31337 or Sepolia
  tx state machine, wallet (EIP-1193)        builders, read model,      (PositionManager, UniversalRouter,
  runtime config + deployment identity       V4Quoter, risk flags        Permit2, StateView, V4Quoter)
```

## Stack actually used

Solidity 0.8.26 (Permit2 built with its required exact 0.8.17), Foundry 1.7.1 (forge, cast, anvil),
Python 3 standard library for the Anvil receipt verifiers, bash, GitHub Actions. Application:
Node >= 22.18 (24 in CI), TypeScript 6 strict, viem 2.57.13, React 19, Vite 8, Playwright 1.64;
all npm dependencies are exact-pinned with lockfiles. Compilers are
downloaded from a pinned commit and checked by SHA-256.

## Running it

Requirements: Linux x86_64, git, curl, Python 3, Node >= 22.18, Foundry **1.7.1** on `PATH`.
Docker is also needed for the indexer's PostgreSQL tests (`test:pg`, `test:anvil`); it is not needed
for the rest. The indexer declares Node >= 22.18 (`engines`) and runs its `.ts` files directly; CI
and the recorded clean-clone run use 24.19.0.

```bash
script/ci/bootstrap.sh   # pinned submodules, toolchain check, checksum-verified solc 0.8.26 / 0.8.17
script/ci/verify.sh      # everything below, fail-fast
```

`verify.sh` runs: tracked-file hygiene and secret scan, `forge fmt --check`, the memory-bounded
staged build (`script/ci/staged_build.sh`: Permit2, then each viaIR entry file on its own, then the
full build), `forge test` (unit + fuzz + invariants), the same suite with `--fuzz-runs 1024`, the
P2-03 swap flow and the P3-02 LP NFT lifecycle on fresh Anvil nodes, the SDK suites, and the web
app's typecheck, unit tests, production build and Playwright browser E2E.

A monolithic cold `forge build` needs one solc job above 3.8 GB and can exhaust a small machine
(it crashed a 7.4 GB WSL host); the staged build peaks below 1.5 GB. On a cold clone it takes
minutes, not seconds: 827 s (49 viaIR stages plus the full build, measured on one WSL2 machine
with about 10 GB RAM on 2026-11-26); `bootstrap.sh` took 56 s there. Later runs reuse `out/`.

`verify.sh` does **not** run the indexer suites (`services/indexer`) or the Security Lab; they have
their own commands below and their own workflows (`indexer.yml`, `indexer-anvil.yml`).

Individual pieces:

```bash
FOUNDRY_PROFILE=permit2 FOUNDRY_SOLC=$PWD/.tools/solc-0.8.17 forge build   # needed once before tests
forge test                                                                  # Foundry suite
FOUNDRY_INVARIANT_RUNS=256 FOUNDRY_INVARIANT_DEPTH=64 forge test --match-path 'test/invariant/v4/*' -vv
script/local/p302_run.sh                                                    # LP lifecycle on Anvil
```

Indexer, read API and Security Lab (P6; run after `bootstrap.sh` and `staged_build.sh`, because the
event ABI test and the Anvil tests read the forge artifacts in `out/`). Counts are from the
clean-clone run of 2026-11-26 on commit `281a04a`:

```bash
cd services/indexer
npm ci --ignore-scripts --no-audit --no-fund   # its own lockfile; bootstrap.sh installs only the SDK and web
npm run typecheck && npm test                  # unit: 168 tests, no Docker, no Anvil
npm run test:abi                               # 3 tests, needs out/ from staged_build.sh
npm run test:pg                                # 143 tests, needs Docker (own throwaway PostgreSQL 17)
npm run test:anvil                             # 119 tests, needs anvil, out/ and Docker
cd ../.. && script/local/p6_lab_run.sh         # Security Lab: 11/11 scenarios, own Anvil, about 7 s
(cd apps/web && npm run typecheck && npm test) # web unit: 201 tests
```

Always check that the `ℹ tests N` line is above 0. The first `test:pg` run may pull the pinned
PostgreSQL image. Details, environment variables and the API routes: `services/indexer/README.md`.

The Anvil runners start their own node on a free loopback port, use node-unlocked development
accounts (no private keys are read or stored), refuse to run against a non-31337 chain, and stop
only the node they started. Evidence goes to `out-p203/` and `out-p302/` (gitignored).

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
switches network by itself, refuses any non-31337 or non-loopback configuration, and blocks every
transaction when the configured deployment does not match the chain (for example after Anvil was
restarted: run the devstack again and reload). No key, mnemonic or signer exists in the app or its
tests: the browser E2E (`npm run e2e`) injects a test EIP-1193 provider that forwards to Anvil's
node-unlocked accounts.

### `/activity` and `/lab` (P6 Gate 7)

Two read-only pages next to the trading UI. They never sign or send anything.

- **`/activity`** reads the indexer read API (GET only): swaps, liquidity changes and positions, 20 rows per page with
  keyset paging, and a sync badge that says how fresh the data is (synced, catching up, node behind, node unstable,
  outdated, needs resync, unknown). Unknown lag is shown as "unavailable", never as 0. A wrong-shaped answer, a lost
  connection or a 429/503 shows a notice with a retry button; it never shows an empty list in place of an error.
- **`/lab`** shows the 11 Security Lab scenarios (L01-L11): expected versus actual and a **TEST** PASS/FAIL per
  scenario, the scope of validity (one local fixture, mock oracle, M = 200 bps) and the known limits (TH-024, TH-049,
  ADV-P4-02b). It reads one sanitized snapshot, `apps/web/public/lab-snapshot.json`; it needs no API and no chain.
  It is a test report, not a safety proof, and raw mUSDC measurements are never shown as USD.
- Easy/Expert and VI/EN change only the amount of detail and the language, never the requests, the warnings or the checks.
- The pages are addressed by path (`/activity`, `/lab`) through the History API; no router library.
- **API address:** `VITE_LIQSENTRY_API_URL`, default `http://127.0.0.1:8787` (the address the API binds to by default).
  The API allows one browser origin through `LIQSENTRY_API_ORIGIN` (default `http://127.0.0.1:5317`, the web dev server).
  The preview server (`vite preview`) is on `5318`: start the API with `LIQSENTRY_API_ORIGIN=http://127.0.0.1:5318` to use it.
- **Deploy web and API together.** The web schemas are strict: a response with a key the web does not know is refused, not
  ignored. So a new API key needs a new web build at the same time; the contract test above is the early warning.
- **Refresh the Lab snapshot** (the page is only as new as this file): on a clean checkout run
  `script/local/p6_lab_run.sh`, then `node apps/web/scripts/lab-snapshot.ts out-p6-lab/latest.json`
  and commit `apps/web/public/lab-snapshot.json`. The tool drops the command line, rpc port, accounts and receipt hashes.
- **Tests without Docker:** `npm run e2e` runs `/activity` and `/lab` against a small `node:http` fake API on `127.0.0.1:8787`
  (port must be free) that serves the real response shapes. The indexer contract test
  (`services/indexer/test/db/web-contract.pg.ts`, `npm run test:pg` in `services/indexer`) checks that the real API
  answers of all 12 routes pass the web schemas and match the web fixtures.

### Security headers (P7-1)

`apps/web/public/_headers` (Cloudflare Pages format) sets a strict Content-Security-Policy on every path
(`script-src 'self'` and `style-src 'self'` without `unsafe-inline`, `object-src`/`base-uri`/`form-action`/`frame-ancestors`
`'none'`, `img-src 'self' data:`), plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: no-referrer` and a minimal `Permissions-Policy`. `connect-src` is `'self'` plus two origins that
`vite build` fills into `dist/_headers`: the API origin from `VITE_LIQSENTRY_API_URL` (the value the app itself uses) and
the RPC origin from `LIQSENTRY_WEB_RPC_URL` (default `http://127.0.0.1:8545`; set it to the `rpcUrl` of the
`deployment.local.json` you ship). A bad value fails the build. The Playwright spec `e2e/csp.spec.ts` serves the build with
these headers on every page (Easy/Expert × VI/EN) and fails on any CSP violation. `vite dev` / `vite preview` do not send them.

**Operating rule — every devstack rebuild:** in MetaMask (Vietnamese UI) open Cài đặt → Công cụ
dành cho nhà lập trình → "Xóa dữ liệu hoạt động và số nonce" (clear activity and nonce data). A
fresh Anvil restarts account nonces at 0 while the wallet remembers the old ones, so without the
reset transactions stay "Chờ xử lý" (pending) on a nonce mismatch. Check with
`cast rpc txpool_status --rpc-url http://127.0.0.1:8545`: `queued` must be `0x0`.

## CI

`.github/workflows/ci.yml` runs `bootstrap.sh` then `verify.sh` on `ubuntu-24.04` with
SHA-pinned actions and read-only permissions. `verify.sh` includes WP-1..WP-3 (staged build, SDK
unit and Anvil suites, web app typecheck, unit tests and Playwright browser E2E), so every `ci.yml`
run covers them. Hosted runs: Phase 2 on `main` and Phase 3 on PR #2 passed; the result and test
counts of each run are in the repository's Actions tab. Local runs are recorded in the Master Spec.

## Known security limitations (not fixed by this repo)

These are behaviours of the official contracts that an application must handle; they are
reproduced by tests, not patched:

- An approved address or operator of an LP NFT can withdraw its value **to any recipient**.
- `setApprovalForAll` survives NFT transfers and re-arms when an NFT comes back.
- An unused NFT `permit` signature becomes valid again if the NFT returns to the signer.
- Minting or `transferFrom` to a contract that cannot manage NFTs can lock a position.
- A subscriber set by an operator can temporarily block the owner's LP actions (recoverable with
  `unsubscribe`).
- After a downward swap that stops exactly on a tick boundary, `tick = boundary - 1` while the
  price equals the boundary price; "in range" must use the pool tick.

Test limits: exact fee checks cover single-step swaps; multi-tick fee totals are bounded checks.
Fee-on-transfer/rebasing tokens, native-ETH pools and hooks other than TradeGuard are not covered;
the SDK refuses native-ETH pools (zero-address currency) and any hooked pool that is not on its
verified TradeGuard allowlist.

**Recipient and approval guards are off-chain checks, not on-chain protections:** the contracts
accept whatever an authorized caller encodes, so code that calls them directly bypasses every guard
below. The guards live in the SDK (`packages/sdk/src/recipient.ts` refuses protocol and token
contracts and the pool's hook as recipient, and a foreign or contract recipient without explicit
acknowledgement; `packages/sdk/src/approvals.ts` plans exact-amount Permit2 approvals with a 10-minute
expiry by default and allows unlimited approvals or `setApprovalForAll` only with an explicit reason), in the
web app (a HIGH-risk plan is not sent until the user confirms that risk, `apps/web/src/app/executor.ts`)
and in the Anvil verification scripts (`script/local/*_verify.py`).

## Licensing

Code written by the LiqSentry project is under the MIT License ([`LICENSE`](LICENSE)), except files
whose SPDX line names another license: 41 test and script files are AGPL-3.0-only because they build on
AGPL/GPL code. Dependencies keep their own licenses: BUSL-1.1 (Uniswap v4 Core), GPL (Universal Router,
Uniswap v2 and v3) and AGPL-3.0-only (solmate). This project runs on testnets only and is not used for
any commercial purpose. [`NOTICE`](NOTICE) lists every dependency, the files under AGPL-3.0-only, and
why the contracts deployed on Sepolia keep their original SPDX line. Check those licenses yourself
before any reuse.

## Reporting a vulnerability

See [`SECURITY.md`](SECURITY.md): scope (Sepolia testnet and test tokens only), review status, and
how to report privately through GitHub.

## Documentation

`LIQSENTRY_MASTER_SPEC.md` is the single source of truth for requirements, architecture
decisions (ADR-0002/0003 accepted for the P4/Anvil scope only, the rest still PROPOSED), threat model, phase evidence (§11) and open decisions.

# LiqSentry

LiqSentry is a learning and portfolio project that builds a **risk-transparent trading and
liquidity-management layer on top of the official Uniswap v4 contracts**, with a hook (TradeGuard) that checks every swap against a Chainlink price before it runs.

[![Foundry Lab and v4 integration](https://github.com/tienmanh28/liqsentry/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/ci.yml)
[![Indexer (P6)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer.yml)
[![Indexer Anvil + Security Lab (P6)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer-anvil.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer-anvil.yml)

**English** · [Tiếng Việt](README.vi.md)

> [!WARNING]
> **Sepolia testnet only. Not production software. Not audited.**
> The tokens (MockWETH, MockUSDC) are test tokens with no value. The code has been self-reviewed
> only; there has been no independent review. The demo runs on free hosting: the first load after
> the service sleeps can take tens of seconds (two cold starts measured 28.6 s and 39.7 s; the
> hosting runbook allows up to 120 s). After a long sleep the History page also has to catch up with the chain (one run: about
> 18,300 blocks in about 43 minutes) and says so while it does; Swap and Liquidity read the chain directly.

This is a portfolio project, not a maintained service. The Sepolia demo runs on free hosting and may
be slow, out of date or offline. Anyone can mint both demo tokens and anyone can burn mWETH from any
address, so the pool may be in any state. Nothing this repository claims depends on the demo being up:
the four contracts it deployed are verified on Sepolia Etherscan, the evidence files record what was
measured and when, and the tests run in CI.

## Live demo

- Web app: https://liqsentry.pages.dev (Sepolia, chain 11155111; connect a test wallet)
- Read-only API: https://liqsentry-api.onrender.com (for example `/v1/health`, `/v1/sync`)
- Latest release: https://github.com/tienmanh28/liqsentry/releases/latest (changes in [`CHANGELOG.md`](CHANGELOG.md))

## What TradeGuard does

- Before every swap, the hook `LiqSentryHook` compares the pool's spot price with the Chainlink ETH/USD price read through `ChainlinkOracleAdapter`.
- A missing oracle price, or one older than `maxAge` (7,200 s on Sepolia), makes the swap revert.
- When the pool is more than M = 200 bps away from the oracle, only a swap that moves the price back toward the oracle goes through; a swap that pushes it further away reverts with `WorseningSwapBlocked(poolPrice18, oraclePrice18)`.
- Each allowed swap pays a dynamic LP fee: 10 bps toward the oracle; otherwise 10 or 30 bps by deviation tier.
- The web app shows the hook's verdict before you sign. Easy and Expert modes change how much detail you see, never the checks or the warnings.

| Swap allowed (Easy mode) | Swap blocked (Easy mode) |
|---|---|
| ![Swap form with the verdict "allowed" in Easy mode](docs/images/01-swap-allowed-easy.png) | ![Swap form with the verdict "blocked" in Easy mode](docs/images/03-swap-blocked-easy.png) |
| Selling 0.5 mWETH: the hook lets this swap through (verdict from a V4Quoter `eth_call` of this exact swap at block 12,397,140). | Selling 500 MockUSDC for mWETH: "The hook will block this swap because it widens the gap past M. A swap the other way may still go through." (block 12,397,141) |

Screenshots show the Vietnamese UI; the app ships with an English mode (EN toggle, top right). They were taken on
2026-12-23 and 2026-12-24.

| Swap allowed (Expert mode) | Swap blocked (Expert mode) |
|---|---|
| ![Expert view of an allowed swap: oracle, pool price, deviation, direction and fee](docs/images/02-swap-allowed-expert.png) | ![Expert view of a blocked swap: hook error WorseningSwapBlocked with its two arguments](docs/images/04-swap-blocked-expert.png) |
| Oracle 1,489.64 · pool 1,522.97 · deviation 224 bps · direction improving · fee 10 bps (block 12,397,140). | `WorseningSwapBlocked`, selector `0xdbbb4541`; arguments are the spot price18 and the oracle price18 (verdict from a V4Quoter `eth_call` of this exact swap at block 12,397,141; no transaction was sent). |

## How it works

```mermaid
flowchart LR
  U([User + wallet]) --> W[Web app]
  W --> S[SDK, viem]
  S -->|swap| UR[Universal Router]
  S -->|liquidity| PoM[PositionManager]
  UR --> PM[PoolManager]
  PoM --> PM
  PM -->|beforeSwap| H[LiqSentryHook]
  H --> A[ChainlinkOracleAdapter]
  A --> F[Chainlink ETH/USD feed]
  PM -. event logs .-> IW[Indexer worker]
  IW --> DB[(Postgres)]
  DB --> API[Read-only API]
  API --> W
```

The SDK builds every transaction, the web app simulates it, and only then does the wallet sign it. Uniswap v4 contracts are the
official ones, pinned and unmodified. The indexer worker reads event logs into Postgres, and the
read-only API serves the swap, liquidity and position history that the web app shows.

## Evidence you can verify yourself

Captured on https://liqsentry.pages.dev, Sepolia chain 11155111, with a test wallet. Times are UTC.

### 1. An LP position goes in and comes out to the wei

![History → Liquidity: six liquidity events of the pool, five of them from NFT #43057](docs/images/05-lp-lifecycle.png)

| Time (UTC) | NFT | Event | Liquidity change | Tx |
|---|---|---|---:|---|
| 2026-12-03 11:47:24 | #42834 | initial liquidity at deploy | 1,000,000,000,000,000,000 | `0xc51193d9…2e3c9c` |
| 2026-12-09 09:26:36 | #43057 | open position | 147,650,806,635,347 | `0x82c8f4f4…9cf3a6` |
| 2026-12-09 09:42:12 | #43057 | increase | 44,295,241,990,604 | `0x90f4a567…389e69` |
| 2026-12-09 09:57:12 | #43057 | collect fees | 0 | `0x1f566576…156d03` |
| 2026-12-09 10:02:48 | #43057 | withdraw 50% | −95,973,024,312,975 | `0x356455bf…b0ac9d` |
| 2026-12-09 10:07:00 | #43057 | burn NFT | −95,973,024,312,976 | `0x8bfaa8d5…c47d03` |

Deposits equal withdrawals, to the wei:

```
147,650,806,635,347  open        09:26:36
 44,295,241,990,604  increase    09:42:12
───────────────────
191,946,048,625,951

 95,973,024,312,975  withdraw 50%  10:02:48
 95,973,024,312,976  burn NFT      10:07:00
───────────────────
191,946,048,625,951
```

### 2. The swap table's liquidity column matches the LP table

![History → Swaps, synced, lag 0 blocks](docs/images/06-history-swaps.png)

| Swap (2026-12-09, UTC) | Pool liquidity recorded | Why |
|---|---:|---|
| 05:52:24 | 1,000,000,000,000,000,000 | Before #43057 opened: only the 1e18 initial liquidity from the deploy |
| 09:49:12 | 1,000,191,946,048,625,951 | = 1e18 + 191,946,048,625,951, the share of #43057 after open and increase |

Data synced through block 12,403,242, lag 0 blocks (2026-12-24).

### 3. The 333 bps deviation, recomputed from the revert arguments

On 2026-12-12, at block 12,322,853, the hook answered a simulated swap with `WorseningSwapBlocked` and its two
arguments, `1522974696659658899566` (spot price18) and `1473958000910000000000` (oracle price18)
([screenshot](docs/evidence/p7/swap-blocked-2026-12-12-block-12322853.png)):

```
1,522.974696659658899566 / 1,473.958000910 = 1.033255  →  332.6 bps  >  M = 200 bps
```

The hook rounds the deviation up (`deviationBps` in `src/tradeguard/libraries/DeviationMath.sol:27-31`), so the UI showed 333 bps.

The blocked swap in [image 04](#what-tradeguard-does) (2026-12-23, block 12,397,141) checks out the same way, with the
oracle argument `1489640821720000000000`; the UI shows 224 bps:

```
1,522.974696659658899566 / 1,489.640821720 = 1.022377  →  223.8 bps  >  M = 200 bps
```

## More screens

| Liquidity page | Security Lab evidence | Risk & Activity (Expert) |
|---|---|---|
| ![Liquidity page: open-position form with ±1% / ±5% / ±20% / Custom ranges](docs/images/07-liquidity-page.png) | ![Lab page: TEST PASS 11/11 on Anvil 31337](docs/images/08-lab-evidence.png) | ![Risk & Activity page in Expert mode with the QUOTE_STALE signal](docs/images/09-risk-signals.png) |
| Open a position with a ±1%, ±5%, ±20% or custom range. | 11/11 Lab scenarios passed; the page says they ran on Anvil 31337, not Sepolia. | The `QUOTE_STALE` signal with its source, condition and suggestion. |

## Sepolia deployment

| Contract | Address |
|---|---|
| LiqSentryHook (TradeGuard) | `0x6ac6CF7FAaa32FEDab2786f6EA9CbD8bC7Cd4080` |
| ChainlinkOracleAdapter | `0x59C92F283546eBF7F43465D7AA27686E4f4fb658` |
| MockWETH (mWETH, 18 decimals) | `0x4E397C8Bc06ad9FB4bEaA38447758f07F02AF3D8` |
| MockUSDC (6 decimals) | `0x3c16EaBca07170CeeDAB410A918CBA3AF74D437e` |
| PoolManager (official) | `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543` |
| PositionManager (official) | `0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4` |
| Universal Router (official) | `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3` |
| Permit2 (official) | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| StateView (official) | `0xE1Dd9c3fA50EDB962E442f60DfBc432e24537E4C` |
| V4Quoter (official) | `0x68aFa8b853cAa7a2D40B0F6AEE5C4DbC147C8244` |
| Chainlink ETH/USD feed | `0x694AA1769357215DE4FAC081bf1f309aDC325306` |

Hook parameters: M = 200 bps, `maxAge` 7,200 s, tick spacing 60; deployment block 12,262,775.
Source: [`apps/web/deployments/sepolia.json`](apps/web/deployments/sepolia.json) and the deploy record
[`docs/evidence/p7/sepolia-deploy-2026-12-03.txt`](docs/evidence/p7/sepolia-deploy-2026-12-03.txt).
Look up any address on https://sepolia.etherscan.io.

## Tech stack

- **Contracts:** Solidity 0.8.26 (Permit2 0.8.17), Foundry 1.7.1, official Uniswap v4-core, v4-periphery, Universal Router and Permit2 as pinned submodules, Chainlink ETH/USD.
- **SDK:** TypeScript 6.0.3 (strict), viem 2.57.13.
- **Web:** React 19.3.1, Vite 8.3.8, Playwright 1.64.1; hosted on Cloudflare Pages.
- **Indexer and API:** Node.js ≥ 22.18 (CI 24.19.0), PostgreSQL 17 with pg 8.23.1; hosted on Render (API and worker) and Neon (Postgres), free tiers.
- **Tooling:** bash and Python 3 standard library for the Anvil verifiers, GitHub Actions with SHA-pinned actions; every npm dependency is exact-pinned with a lockfile.

## Tests and CI

| Suite | Result | Where it was run |
|---|---|---|
| Foundry: unit, fuzz, invariant | 405 passed, 0 failed | CI on `main` at `45f4772`, 2026-12-16 |
| Web unit tests | 359 passed, 0 failed | CI on `main` at `45f4772`, 2026-12-16 |
| Web browser E2E (Playwright) | 148 passed | CI on `main` at `45f4772`, 2026-12-16 |
| SDK unit tests and SDK Anvil tests | 140 and 4 passed, 0 failed | CI on `main` at `45f4772`, 2026-12-16 |
| Indexer unit tests | 316 passed, 0 failed | CI on `main` at `45f4772`, 2026-12-16 |
| Indexer PostgreSQL, ABI and Anvil tests | 221, 3 and 127 passed, 0 failed | CI on `main` at `45f4772`, 2026-12-16 |
| Security Lab (11 attack scenarios) | 11/11 PASS | Anvil 31337 in CI on `main` at `45f4772`, 2026-12-16; the `/lab` page shows the 2026-11-25 run; not Sepolia |

The CI runs behind these numbers: Foundry Lab and v4 integration 49804527159 (the Foundry suite runs
twice there, the second time with `--fuzz-runs 1024`; 405 passed both times), Indexer 49804527373,
Indexer Anvil + Security Lab 49804527330.

The TradeGuard tests were checked with mutation testing: 7 hand-made mutants of the hook and its
math, 6 killed, 1 equivalent (`LIQSENTRY_MASTER_SPEC.md` §11.30). Three later test files were each
shown to fail on planted bugs before passing on the real code: `apps/web/test/amount-parse-bound.test.ts`
(2 mutants), `packages/sdk/test/fee-growth-wrap.test.ts` (1) and `apps/web/test/sdk-high-risk-guard.test.ts`
(2); all 5 were caught. Those 5 mutants are in the web app and the SDK, not in the hook, and their logs
are kept outside this repository. The Security Lab runs its 11 scenarios
on a fresh local Anvil node with a mock oracle; the `/lab` page shows that report, not a Sepolia result.
The three workflows behind the badges do not all run on every change. The Foundry workflow (`ci.yml`)
runs on every push to `main` and on every pull request. The two indexer workflows run on a push to
`main` or a pull request only when it changes a file in their `paths:` filter: `indexer.yml` watches
`services/indexer/`, `packages/sdk/`, `apps/web/`, `infra/docker/` and its own file; `indexer-anvil.yml`
watches `services/indexer/`, the contracts and how they are built (`src/`, `lib/`, `foundry.toml`,
`remappings.txt`, `.gitmodules`, `script/local/`, `script/ci/bootstrap.sh`, `script/ci/staged_build.sh`,
`test/integration/v4/helpers/`), the parts of `apps/web` and `packages/sdk` its tests import,
`infra/docker/` and its own file. The full lists are under `paths:` in each workflow file. For example,
merge commit `238467e` changed only documentation, and only the Foundry workflow ran on it. All three
can also be started by hand (`workflow_dispatch`). What each runs is in [`docs/RUNNING.md`](docs/RUNNING.md#ci).

## Security posture

The code has been reviewed only by the same AI model family that wrote it. There has been no
independent review from a different model family. Not audited. Scope, review status and how to
report a problem privately are in [`SECURITY.md`](SECURITY.md); threats, assumptions and accepted
limitations are in [`THREAT-MODEL.md`](THREAT-MODEL.md).

## Known security limitations (not fixed by this repo)

- **The hook checks only before the swap** (TH-021, TH-049, LIM-05): it never sees the post-swap price, so one large improving swap can overshoot past the oracle, and one transaction with several swaps can trade a worsening amount beyond M or avoid the 30 bps tier. This is the accepted design (ADR-0002); see `src/tradeguard/LiqSentryHook.sol:43-46`.
- **Same-direction sandwich through the fee tier** (TH-024, **OPEN**): an attacker who is not an LP made +18.484787 MockUSDC in fixture ADV-P4-02c (reproduced by `forge test --match-test test_ADV_P4_02c -vv`). An earlier AI review measured up to 37.67 MockUSDC at M = 200 bps with a proof of concept kept outside this repository; no test here prints that number, and the measurement is recorded in the Master Spec §8.3.
- **Sandwich within the user's slippage** (TH-022): thin liquidity and a public mempool allow sandwiches within the user's tolerance. Not mitigated beyond the slippage bound; there is no private relay.
- **An LP holding all of a pool's liquidity can block one direction** (A-07): it can push the price beyond M = 200 bps from the oracle and block one swap direction for everyone else (an earlier AI review measured 216 bps with a proof of concept kept outside this repository, recorded in the Master Spec §11.1; the test in this repository, ADV-P4-02b, checks only that the push goes beyond M); the direction back toward the oracle always passes. Accepted for the Sepolia demo.
- **Official v4 contract behaviours an application must handle** (reproduced by tests, not patched): an approved operator of an LP NFT can withdraw its value to any recipient (`test/integration/v4/V4PositionManager.t.sol:252`); `setApprovalForAll` stays with the owner, so it applies again when an NFT comes back (`test/integration/v4/V4PositionAdversarial.t.sol:145`); an unused NFT permit becomes valid again if the NFT returns to the signer (`test/integration/v4/V4PositionPermit.t.sol:241`); minting to a contract that cannot manage NFTs can lock a position (`test/integration/v4/V4PositionAdversarial.t.sol:381`); a subscriber installed by an operator can block the owner's LP actions until the owner unsubscribes (`test/integration/v4/V4PositionSubscriber.t.sol:242`).
- **Recipient and approval guards are off-chain checks, not on-chain protections** (LIM-06): the contracts accept whatever an authorized caller encodes, so code that calls them directly bypasses these guards. They live in the SDK (`packages/sdk/src/recipient.ts`, `packages/sdk/src/approvals.ts`) and the web app (`apps/web/src/app/executor.ts`).

Not covered by the SDK or tests: fee-on-transfer and rebasing tokens, and native-ETH pools, which the SDK refuses (`packages/sdk/src/config.ts:26`; THREAT-MODEL.md section 9).

## On a phone

| Swap at 360 px | Lab at 360 px |
|---|---|
| ![Swap page on a 360 px wide phone screen](docs/images/10-mobile-swap.png) | ![Lab page on a 360 px wide phone screen](docs/images/11-mobile-lab.png) |
| The navigation becomes two rows of boxes and the cards stack; nothing scrolls sideways. | The Lab report at the same width. |

## Run locally

Linux x86_64 with git, curl, Python 3, Node.js ≥ 22.18 and Foundry 1.7.1. Everything below runs on
your machine or a local Anvil node (chain 31337) and signs nothing on a public network.

Foundry must be exactly 1.7.1 (commit `4072e48`). With Foundry's installer `foundryup` on your `PATH`,
`foundryup --install v1.7.1` installs that version and makes it the active `forge`, `cast` and `anvil`
(this replaces the version you had; `foundryup --list` shows the installed ones and `foundryup --use <version>`
switches back). `forge --version` must then print `Version: 1.7.1`. If `forge`, `cast` or `anvil` is
another version, `bootstrap.sh` stops with exit 3. Setting `P204_ALLOW_FOUNDRY_DRIFT=1` skips that stop,
at a cost: the Solidity compilers stay pinned in `.tools/`, but `forge fmt`, the test runner, its
cheatcodes and Anvil are then not the versions CI uses, so a pass or a failure on that machine says less,
and the counts may differ from the ones above.

```bash
script/ci/bootstrap.sh                                          # pinned submodules, checksum-verified compilers
export FOUNDRY_OFFLINE=true FOUNDRY_SOLC=$PWD/.tools/solc-0.8.26
script/ci/staged_build.sh                                       # memory-bounded build, see the timing below
forge test                                                      # Foundry: unit, fuzz, invariant
(cd services/indexer && npm ci --ignore-scripts --no-audit --no-fund)  # the Lab needs the indexer's packages
script/local/p6_lab_run.sh                                      # Security Lab, 11 scenarios on a fresh Anvil node
(cd apps/web && npm run devstack)                               # local Anvil + v4 stack; then `npm run dev` in apps/web
```

A cold staged build takes roughly 14 to 18 minutes on a machine like the ones it was measured on:
822 s on a GitHub-hosted runner and 1,032 s on a WSL2 machine with about 10 GB of RAM (other programs
running). Expect longer on a smaller or busier machine; later runs reuse `out/`.

Do not run a single cold `forge build`: one compiler job can use more than 3.8 GB of RAM.
The full check (`script/ci/verify.sh`), the indexer suites, the local web demo with a wallet, the
`/activity` and `/lab` pages, the security headers and CI are described in [`docs/RUNNING.md`](docs/RUNNING.md).

## Repository layout

```
.
├── apps/web/            React web app (Vite), unit tests and Playwright E2E
├── packages/sdk/        TypeScript/viem SDK: transaction builders, read model, risk flags
├── services/indexer/    Postgres indexer worker, read-only API, Security Lab
├── src/
│   ├── tradeguard/      LiqSentryHook, oracle adapters, math libraries
│   └── lab/             constant-product AMM learning lab
├── test/
│   ├── tradeguard/      hook unit, fuzz, invariant, adversarial and reference-vector tests
│   ├── integration/     official v4 contracts: pools, liquidity, router, Permit2, LP NFTs
│   ├── invariant/       stateful invariants with a ghost model
│   └── lab/             AMM lab tests
├── script/
│   ├── ci/              bootstrap, staged build, full verify
│   ├── local/           Anvil runners and verifiers
│   └── sepolia/         Sepolia deploy, fork-check and re-pin scripts
├── scripts/             evidence and re-pin tools
├── docs/
│   ├── deploy/          deploy plans and runbooks
│   ├── evidence/        recorded command output and receipts
│   ├── images/          README screenshots
│   └── RUNNING.md       full local and CI instructions
├── infra/docker/        Postgres for tests
├── lib/                 pinned submodules (Uniswap v4, Universal Router, …)
├── SECURITY.md
├── THREAT-MODEL.md
└── NOTICE
```

## License

MIT for the code of this repository ([`LICENSE`](LICENSE)), except files that carry a different SPDX
line: 41 Solidity files are AGPL-3.0-only. Dependencies keep their own licenses. Details in [`NOTICE`](NOTICE).

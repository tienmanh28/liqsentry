# LiqSentry threat model

For technical reviewers. Written 2026-12-10 against `main` at `ab2d8be` (task P7-6c-9).
This is a self-review by the same model family that wrote much of the code. It is **not** an
independent review, and the project is **not audited** (Master Spec LIM-01, `SECURITY.md`).

`LIQSENTRY_MASTER_SPEC.md` (the Master Spec) is the single source of truth. This file is a reading
guide over it and over the code; it is not a second specification. Where the two disagree, the Master
Spec and the Owner's latest instruction win, and the disagreement is a bug in this file.

How to read this file:

- **Every threat comes from a document or code in this repository.** Each row names its source.
  Nothing here was invented to fill a table; a component with no source says "not analysed".
- **Every mitigation cites evidence**: a `file:line`, a test name (with its file), or a script.
  A mitigation with no such evidence is marked **claimed, not verified**.
- **IDs are reused**: `TH-xxx` (Master Spec §7.5 threat register), `LIM-xx` (§7.2 known
  limitations), `A-xx`, `I-xx`, `R-xx`, `R2-xx`, `B1-xx`, `B2-xx`, `FB4-xx` (review findings recorded
  in the Master Spec §11). Items the Master Spec does not have are numbered **`TM-NEW-xx`**, each with
  the reason it is missing there. A `TM-NEW` item is a proposal for the Owner, not an accepted entry.
- Line numbers refer to `ab2d8be` plus this branch. Many rows of the §7.5 register still carry their
  design-phase status (`INFERRED`, `UNVERIFIED`); the evidence gathered later lives in §11 and in the
  code and tests, and this file points to it.
- Residual risk is written plainly. "Mitigated" never means "solved".

## 1. Scope

In scope:

- The code in this repository: the TradeGuard hook and oracle adapters (`src/tradeguard/`), the
  deployment scripts (`script/`), the SDK (`packages/sdk`), the web app (`apps/web`), the indexer and
  its read-only API (`services/indexer`).
- The four contracts the project deployed on **Sepolia testnet only** (chain id 11155111), addresses
  from `apps/web/deployments/sepolia.json` and `SECURITY.md:14-19`: `LiqSentryHook`,
  `ChainlinkOracleAdapter`, and two test tokens, `MockUSDC` (6 decimals) and `mWETH` (18 decimals).
  One hooked pool is configured: mWETH / MockUSDC, dynamic fee, tick spacing 60,
  `maxDeviationBps` 200, `maxAgeSeconds` 7200 (`apps/web/deployments/sepolia.json:18-33`).
- The hosted demo: static web app on Cloudflare Pages, API + worker on one Render free web service,
  Postgres on Neon Free (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:252-253`).

Not controlled by the project (used as-is, trusted, never patched here):

- Uniswap v4 PoolManager, PositionManager, StateView, the v4 Quoter, UniversalRouter and Permit2 on
  Sepolia (addresses in `apps/web/deployments/sepolia.json:4-11`).
- The Chainlink ETH/USD feed on Sepolia, read through `ChainlinkOracleAdapter`
  (`docs/deploy/deploy-plan-sepolia.md:32`).
- Public RPC providers, the wallet, the browser, and the hosting providers.

Nothing from this project is deployed to Ethereum mainnet or any other network (`SECURITY.md:29`).
Testnet behaviour is not evidence for mainnet behaviour (LIM-08).

## 2. Assets

There are **no real assets on testnet**. The tokens are test tokens with no value: `MockUSDC` can be
minted by anyone and has no USD backing (test
`test_ADV_P4_04_mockUsdcIsFreelyMintable_noUsdBacking` in `test/tradeguard/TradeGuardAdversarial.t.sol`;
TH-020). Sepolia ETH is a faucet token.

What is at stake today:

| Asset | Why it matters on testnet | Master Spec |
|---|---|---|
| Correctness of what the web app and API **display**: prices, guard verdicts, positions, fees, sync status | A wrong number misleads a reviewer or a user about how the system behaves; the indexer is a read model, not the source of truth (LIM-07) | A06, A09, A10 |
| Correctness of what users are asked to **sign**: calldata, spender, recipient, amounts, deadline, chain | The same code paths would move real value on a real network; a wrong plan here is a wrong plan there | A01, A04, A05, A08, A11 |
| Integrity of the indexer database (append-only facts, checkpoint, audit log) | Data served by the API; tampering changes what users see | A09, A10 |
| **Credibility of the documentation's claims** (README, SECURITY.md, this file) | A claim that the evidence does not support is the main way this project could mislead someone | LIM-01..LIM-09 |
| Hook configuration and deployed bytecode matching the source | A mismatch means the reviewed code is not the running code | A07 |

The asset list of the Master Spec (A01..A11, §7.3.1, `LIQSENTRY_MASTER_SPEC.md:2797-2811`) also
covers token balances, LP NFTs and allowances. On testnet their loss has no monetary value, but the
threats against them are analysed (section 5) because the code is the same.

## 3. Actors and trust boundaries

Actors, mapped to the Master Spec actor table (T01..T12, §7.3.2, `LIQSENTRY_MASTER_SPEC.md:2813-2828`):

| Actor | What it can do | Master Spec |
|---|---|---|
| Normal user | Signs swaps and LP actions, retries, switches account or chain mid-flow, edits inputs | T01 |
| Liquidity provider (LP) | Adds and removes its own liquidity in any range, at any time; the hook does not gate LP actions (`src/tradeguard/LiqSentryHook.sol:47`) | T03 |
| LP holding most or all liquidity of the hooked pool | Can move the pool price with a swap whose fee is paid to itself (A-07, section 6) | T03, T06 |
| MEV operator / searcher | Sees pending transactions, orders front and back legs, batches swaps in one transaction | T02, T04 |
| RPC provider | Answers every chain read of the web app, SDK and indexer; can be slow, inconsistent, pruned, or lie | T07 |
| Oracle (Chainlink feed, its proxy owner and node operators) | Sets the reference price the hook compares against | T05, T11 |
| Indexer worker (holds `indexer_writer` credentials) | Inserts facts, flips `canonical`, moves the checkpoint, writes `reorg_log` | T10 (if taken over) |
| Database owner / superuser | Runs migrations; can disable or drop every trigger | LIM-13 |
| Hosting provider (Cloudflare Pages, Render, Neon) | Serves the static app, runs the API/worker, stores the database | T08 |
| Attacker running JavaScript in the page (compromised dependency, injected script) | Everything the page can do: change calldata before the wallet sees it, pollute prototypes, fake the review screen | T08; FB4-N2 (LIM-14) |
| Upstream protocol-fee controller | Uniswap's own authority over protocol fees | T12 |

Trust boundaries (the Master Spec model is B01..B10, §7.3.3, `LIQSENTRY_MASTER_SPEC.md:2830-2843`):

- **Wallet ↔ web app (B01).** The wallet holds the key and is the last place the user can see what
  they sign. Everything before the wallet prompt (SDK checks, risk labels, previews) runs in the page
  and is only as trustworthy as the page (LIM-06). The README says it directly: recipient and approval
  guards are **off-chain checks, not on-chain protections** (`README.md:219-221`).
- **Web app / SDK / indexer ↔ RPC (B02, B07).** The RPC is the only window onto the chain. The SDK and
  the indexer check what can be checked from that same window (chain id, code at addresses, contract
  links, receipts vs logs), but a single RPC that lies consistently is not detected by checks that ask
  the same RPC (T07, LIM-06).
- **Web app ↔ API (B03).** The API serves a read model. The web app must re-read the chain before any
  action; API data is never an authorization (LIM-07).
- **PoolManager ↔ hook (B05).** The hook trusts only calls whose `msg.sender` is its immutable
  PoolManager (`src/tradeguard/LiqSentryHook.sol:148`).
- **Hook ↔ oracle adapter ↔ Chainlink feed (B06).** The hook trusts its immutable adapter without
  re-checking the timestamp (I-02, LIM-11); the adapter trusts the feed's proxy owner and node
  operators (`src/tradeguard/oracle/ChainlinkOracleAdapter.sol:19-25`, LIM-04).
- **Worker / API ↔ database (B08).** Triggers and roles constrain the `indexer_writer` and
  `api_reader` roles. They do not constrain the table owner or a superuser (LIM-13).
- **Local Anvil ↔ Sepolia (B09).** Evidence from Anvil runs is evidence for Anvil only.
- **Source ↔ deployed bytecode and served web build (B10).** The SDK's deployment check does not prove
  the bytecode at an address is the official one (`packages/sdk/src/config.ts:72`).

## 4. Assumptions

Each assumption is something the system relies on and does not check (or checks only partly). If one
is false, the consequence column says what breaks.

| # | Assumption | What the code does about it | If it is false |
|---|---|---|---|
| AS-1 | **1 MockUSDC = 1 USD** (TH-020). The hook compares a MockUSDC/mWETH pool price with a Chainlink **ETH/USD** price. | Nothing can check it: MockUSDC is freely mintable and has no USD backing (`test_ADV_P4_04_mockUsdcIsFreelyMintable_noUsdBacking`, `test/tradeguard/TradeGuardAdversarial.t.sol`). The web app states the assumption next to the guard's price source (`apps/web/src/i18n/strings-guard.ts:24`, CHANGELOG P7-6c-3). | The deviation the hook measures is meaningless as a USD statement; the guard still enforces "pool vs feed", but the "fair price" it protects is a convention, not a market price. On a real network a quote token that de-pegs from USD would make the guard block or allow the wrong direction. |
| AS-2 | **The Chainlink ETH/USD feed is honest and updates within `maxAge`** (7200 s on Sepolia, 2 × the 3600 s heartbeat; `docs/measurements/oracle-sepolia-2026-12.md:166-170`). | The adapter rejects non-positive answers, missing or future timestamps, rounds older than `min(callerMaxAge, adapterMaxAge)`, a decimals change and overflow (`src/tradeguard/oracle/ChainlinkOracleAdapter.sol:121-140`); the hook reverts the swap on any adapter error (`src/tradeguard/LiqSentryHook.sol:152`). | A **wrong but fresh** price passes every check (`src/tradeguard/oracle/ChainlinkOracleAdapter.sol:22-23`: "Freshness is NOT correctness"); the guard then blocks the honest direction and allows the harmful one (LIM-04, TH-019). A feed that stops updating blocks every swap after `maxAge` (fail-closed, TH-018); LP exits keep working (test `test_staleOracle_blocksSwap_butDecreaseCollectBurnSucceed_bothOrders` in `test/tradeguard/TradeGuardLifecycle.t.sol`). Up to 2 hours of staleness is accepted by design (`docs/measurements/oracle-sepolia-2026-12.md:177`). |
| AS-3 | **The PoolManager, PositionManager, UniversalRouter, StateView, Quoter and Permit2 at the configured addresses are the official Uniswap contracts.** | The SDK checks the chain id, that code exists at each address, that PositionManager / UniversalRouter / StateView point to the configured PoolManager, and that PositionManager points to the configured Permit2 (`packages/sdk/src/config.ts:74-102`). It checks that the quoter points to the same PoolManager (`packages/sdk/src/quoter.ts:44-51`). | None of these checks proves the bytecode is official (`packages/sdk/src/config.ts:72`). A look-alike set of contracts that links to each other passes. UniversalRouter's Permit2 address is `internal immutable` and cannot be read, and a fake quoter that returns the right `poolManager()` passes (LIM-12). The guard itself would then be bypassable, because the hook only trusts its own immutable PoolManager. |
| AS-4 | **The RPC returns correct chain data.** | Web and SDK: chain id checked per plan and against the wallet (`apps/web/src/app/executor.ts:66-78`); every transaction is simulated before it is sent (`apps/web/src/app/executor.ts:94-99`). Indexer: every block's `eth_getLogs` result is cross-checked against `eth_getBlockReceipts` and the header bloom; a missing, omitted or extra log stops the pass (`services/indexer/src/ingest/chain-fetch.ts:118-172`). | These checks ask the **same** RPC. A provider that lies consistently (fake receipts that match fake logs, a fake simulation) is not detected (T07, LIM-06). An inconsistent or pruned provider is detected and the system stops rather than writes (section 7), which turns a data problem into an availability problem. |
| AS-5 | **The deployed hook and adapter are built from the reviewed source.** | Source freeze and salt mining after the freeze are deploy-checklist steps (Master Spec §11.30 (d)); the Sepolia deployment record is `docs/evidence/p7/sepolia-deploy-2026-12-03.txt`. The three deployed files keep their original SPDX line so their source still matches the running bytecode (CHANGELOG P7-6c-7). | A mismatch means every statement in this file about the hook describes code that is not running. **Claimed, not verified** here: this task did not re-compare the deployed bytecode with a fresh build. |
| AS-6 | **The browser page runs only the code that was built and served.** | The hosted build sets a Content-Security-Policy; `connect-src` is pinned to the app, the API, the RPC and the LP-logs RPC origins; the Pages build refuses to publish when `connect-src` differs (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:175`). | Injected script can rewrite calldata before the wallet prompt, fake the review screen, and pollute `Object.prototype` (FB4-N2, LIM-14). The SDK reads some flags as own properties only (`packages/sdk/src/pool.ts:61-64`), which closes known pollution paths but not all of them. |
| AS-7 | **The database owner credentials stay out of the worker and the API.** | The worker and the API use the `indexer_writer` and `api_reader` roles (`services/indexer/README.md:231-233`); triggers refuse rewrites by those roles (migrations 0005, 0013, 0015). | The owner or a superuser can disable every trigger and edit or delete `audit_log` rows; the audit log is not tamper-proof against them (`services/indexer/README.md:259-262`, LIM-13). |

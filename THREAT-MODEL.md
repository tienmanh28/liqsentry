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

The asset list of the Master Spec (A01..A11, `LIQSENTRY_MASTER_SPEC.md §7.3.1 A01..A11`) also
covers token balances, LP NFTs and allowances. On testnet their loss has no monetary value, but the
threats against them are analysed (section 5) because the code is the same.

## 3. Actors and trust boundaries

Actors, mapped to the Master Spec actor table (T01..T12, `LIQSENTRY_MASTER_SPEC.md §7.3.2 T01..T12`):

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

Trust boundaries (the Master Spec model is B01..B10, `LIQSENTRY_MASTER_SPEC.md §7.3.3 B01..B10`):

- **Wallet ↔ web app (B01).** The wallet holds the key and is the last place the user can see what
  they sign. Everything before the wallet prompt (SDK checks, risk labels, previews) runs in the page
  and is only as trustworthy as the page (LIM-06). The README says it directly: recipient and approval
  guards are **off-chain checks, not on-chain protections** (`README.md#known-security-limitations-not-fixed-by-this-repo LIM-06`, "Known security limitations (not fixed by this repo)").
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

## 5. Threats by component

Rows reuse the Master Spec threat register (§7.5, `TH-xxx`) and review IDs (`A-xx`, `R2-Lx`, `F-xx`) where one exists.
A row marked `TM-NEW-xx` is new in this file; its description says why the Master Spec has no row for it. Test names are
Foundry test functions or `node:test` titles; the file that holds each one is given. "Claimed, not verified" means this
file found no test, script or line that shows the mitigation works.
Rows for TH-008, TH-011, TH-023, TH-027, TH-029, TH-030, TH-033, TH-039, TH-042 and TH-046 were added (or rewritten) in
task P7-6c-11 by tracing tests that already existed; no test was written for them. "Partly covered" names the part
that no test checks.

### 5.1 Hook (`LiqSentryHook`) and oracle adapter (`ChainlinkOracleAdapter`)

| ID | Threat | Impact | Existing mitigation (evidence) | Residual risk |
|---|---|---|---|---|
| TH-012 | A caller other than the PoolManager calls `beforeSwap`, or the hook mistakes who the sender is. | A forged call could skip the guard or touch hook state. | `beforeSwap` reverts `NotPoolManager` for any other caller (`src/tradeguard/LiqSentryHook.sol:148`); it ignores `sender` and `hookData`; all other callbacks revert `HookNotImplemented` (`src/tradeguard/LiqSentryHook.sol:183-265`). Tests `test_directCall_beforeSwap_revertsNotPoolManager`, `test_otherCallbacks_allRevertHookNotImplemented` (`test/tradeguard/LiqSentryHook.t.sol`). | Low. The hook trusts its immutable PoolManager; if that address is not the official one, every check is moot (AS-3). |
| TH-013 | Wrong salt, init code, constructor arguments or permission bits at deployment. | Hook not called, or called for callbacks it does not implement (swaps revert). | Constructor rejects a bad config and a reversed oracle orientation (`src/tradeguard/LiqSentryHook.sol:92`, `:95`) and checks the address bits (`:112`). Tests `test_constructor_rejectsBadConfigAndWrongOracleOrientation`, `test_hookAddress_encodesExactlyBeforeSwap_bothOrders` (`test/tradeguard/LiqSentryHook.t.sol`). | Deployed bytecode vs source is **claimed, not verified** here (AS-5). |
| TH-014 | The hook is attached to another pool (same hook, other tokens, fee or tick spacing). | Guard runs with the wrong oracle or on a pool nobody reviewed. | `_isSupported` compares all five PoolKey fields (`src/tradeguard/LiqSentryHook.sol:173-178`); others revert `UnsupportedPool` (`:149`). Test `test_unsupportedPool_sameHookOtherKeys_swapReverts` (`test/tradeguard/LiqSentryHook.t.sol`). SDK side: F-03 fix, full-key allowlist (`packages/sdk/src/pool.ts:130-134`). | Low. Other pools can still be initialised with this hook; their swaps revert. |
| TH-015 | Reentrancy or hidden state through the hook or the oracle call. | State corruption, token theft from the hook. | The hook holds no tokens, has no owner, setter or upgrade path (`src/tradeguard/LiqSentryHook.sol:49`); the oracle read is a `view` call (`:152`). Test `test_hookHoldsNoTokens_afterSwapsBothOrders` (`test/tradeguard/LiqSentryHook.t.sol`). | Low. Nothing is held, so there is nothing to drain. |
| TH-016 | Orientation, decimals or sign errors in the deviation math. | Guard measures the wrong deviation and blocks or allows the wrong direction. | Hook derives token order from addresses and reverts `OracleOrientationMismatch` (`src/tradeguard/LiqSentryHook.sol:95`). Tests ADV-P4-03/03b/03c (`test_ADV_P4_03_wrongOrientation_wouldInvertDeviation_andIsRejected` and siblings in `test/tradeguard/TradeGuardAdversarial.t.sol`); Python fraction reference `test/tradeguard/reference/tradeguard_reference.py --check`; `test/tradeguard/TradeGuardMath.t.sol`, `test/tradeguard/TradeGuardBoundaryM.t.sol`. | Low within the tested domain; see TH-025 at the domain edge. |
| TH-017 | The feed returns an invalid value (zero or negative, missing or future timestamp, changed decimals, overflow). | Wrong price fed into the guard. | Adapter rejects each case with a typed error (`src/tradeguard/oracle/ChainlinkOracleAdapter.sol:127-138`); the hook reverts the swap on any adapter error (`src/tradeguard/LiqSentryHook.sol:152`). Tests `test_decimalsChangedAfterDeploy_rejectedOnRead` (`test/tradeguard/ChainlinkOracleAdapter.t.sol`), `test_oracleInvalid_everyTypedError_blocksSwap_bothOrdersBothModes` (`test/tradeguard/LiqSentryHook.t.sol`). | Low for malformed values. A **wrong but well-formed** value is not detected (TH-019). |
| TH-018 | The feed stops updating. | Swaps blocked. | Fail-closed after `min(callerMaxAge, adapterMaxAge)` (`src/tradeguard/oracle/ChainlinkOracleAdapter.sol:132-133`); test `test_adapterMaxAge_isACeiling_onALaxerCaller` (`test/tradeguard/ChainlinkOracleAdapter.t.sol`); the hook does not re-check `updatedAt` itself (I-02, test `test_I02_hookObeysAdapter_staleUpdatedAtIsNotRechecked`, `test/tradeguard/OracleAdapterContract.t.sol`). LP exits still work (TH-031 below). | Availability only: every swap reverts until the feed updates. Up to 7200 s of staleness is accepted (AS-2). |
| TH-019 | The feed, its updater or its proxy is compromised or misconfigured. | Fresh but wrong price: guard blocks the honest direction and allows the harmful one. | Adapter is immutable, has no admin selectors and no fallback (tests `test_selectorSet_isExactlyTheReadOnlySurface`, `test_adminSelectors_absent_noFallback`, `test/tradeguard/ChainlinkOracleAdapter.t.sol`). Nothing checks correctness (`src/tradeguard/oracle/ChainlinkOracleAdapter.sol:22-23`). | **High if it happens; not mitigated.** No second source (LIM-04; section 9). |
| TH-020 | MockUSDC is not USD. | "Fair price" is a convention. | Disclosed (AS-1); test `test_ADV_P4_04_mockUsdcIsFreelyMintable_noUsdBacking` (`test/tradeguard/TradeGuardAdversarial.t.sol`). | Accepted for the testnet demo; would be a design flaw on a real network. |
| TH-023 | Fee boundary or encoding error: 50.5 bps floored to 50, bps confused with pips, override flag missing. | Wrong fee; the LP fee falls back to the stored 0, or the swap reverts. | Deviation is the ceiling of an exact cross-product, so 50.5 bps gives 51 and the 30 bps tier (test `test_fee_fractional_50point5_isMidTier_notFlooredToLow`, `test/tradeguard/TradeGuardMath.t.sol:128`); the Python fraction vectors, the 50.5 bps one included (`test/tradeguard/reference/tradeguard_reference.py:219`), match Solidity (`test_vectors_deviationFeeDirection_matchPythonFractionsReference`, `test/tradeguard/TradeGuardMath.t.sol:77`). Through the live hook and router, one price unit past 50 bps changes the executed fee from 1000 to 3000 pips (`test_feeTierBoundary_50bps_onePriceUnit_bothOrders`, `test/tradeguard/LiqSentryHook.t.sol:324`); every allowed path returns a tier with `OVERRIDE_FEE_FLAG` set (`testFuzz_beforeSwap_returnFlaggedFee_independentOfSender`, `test/tradeguard/LiqSentryHook.t.sol:491`). | Low for the hook. The LP fee / protocol fee split is tested only with protocol fee 0 (`test/tradeguard/LiqSentryHook.t.sol:38-40`); a non-zero protocol fee is TH-048. |
| TH-021, TH-049 | The hook sees only the pre-swap price. A large "improving" swap can overshoot past the oracle to the other side; several swaps in one UniversalRouter transaction can step back inside M and then sell (R2-L1), or split a worsening order to avoid the 30 bps tier (R2-L2). | Pool ends more than M away from the oracle although every single swap passed the guard; LPs lose the tier difference. | Disclosed in the contract (`src/tradeguard/LiqSentryHook.sol:43`). Tests `test_ADV_P4_01_overshoot_improvingSwapEndsBeyondM_onOtherSide_bothOrders`, `test_ADV_P4_01b_TH049_tightestSlippageLimitDoesNotBoundPostPrice` (`test/tradeguard/TradeGuardAdversarial.t.sol`); measured: pool +301 bps, 20 WETH sale ends at −741 bps (Master Spec §8.3). R2-L1/R2-L2 PoCs are outside the repo (Master Spec TH-049 row). | **Open by design.** Owner accepted TH-049 on 18/11/2026, to be reconfirmed at the P7 gate before any public claim (`LIQSENTRY_MASTER_SPEC.md §7.5.2 TH-049`). Root fix (afterSwap / post-check) deferred. See section 6. |
| TH-024 | Fee-tier manipulation: front-run pushes the pool so a same-direction victim pays 30 bps; back-run improving pays 10 bps (sandwich). | Victim and LP economics. | Deterministic policy, improving swaps always 10 bps (ADR-0003 Option B). Tests `test_ADV_P4_02_feeTierManipulation_improvingVictimKeeps10bps_withNumbers`, `test_ADV_P4_02c_F02_sameDirectionVictim_paysTier_attackerBackRunAt10bps_numbers` (`test/tradeguard/TradeGuardAdversarial.t.sol`). | **OPEN** (`LIQSENTRY_MASTER_SPEC.md §7.5.2 TH-024`): attacker (not an LP) profit +18.484787 MockUSDC in fixture ADV-P4-02c; up to 37.67 at M = 200 when the pool starts at the oracle price (one fixture). No profit bound exists. |
| TH-025 | The pool is pushed outside the price domain the math accepts; init front-run at a bad price. | Swap DoS; the hook's single PoolKey stuck at the attacker's price with L = 0. | Saturating path: improving 10 bps, worsening `WorseningSwapBlocked`, uncertain edge `PriceDomainUnsupported` (`src/tradeguard/LiqSentryHook.sol:160-163`; `test/tradeguard/TradeGuardSaturation.t.sol`). Front-run of `initialize` makes the LP's init+mint revert (tests `test_frontRunInit_*`, `test_noFrontRun_atomicInitMint_succeeds_bothOrders`, `test/tradeguard/TradeGuardInitFrontRun.t.sol`). Recovery runbook `docs/deploy/RUNBOOK-R2-L3.md`. | Recovery is operational, not prevention: anyone can init or move an empty pool for ~36k gas and 0 tokens (A-02, `docs/deploy/RUNBOOK-R2-L3.md:95-97`). The re-pin tool is not atomic as Master Spec §8.2.2 describes (`docs/deploy/RUNBOOK-R2-L3.md:98-99`). |
| A-07 | An LP holding 100% of the liquidity pushes the pool 216 bps from the oracle (> M) and blocks one direction for everyone else; the 0.1% fee goes back to that LP. | Swap DoS on one direction; measured cost 0 for that LP vs 141.77 USDC for a non-LP (ADV-P4-02b). | Improving direction always passes, so anyone can pull the price back (`docs/deploy/RUNBOOK-R2-L3.md:102-104`). Test `test_ADV_P4_02b_pushBeyondM_blocksOtherTradersDirection_withCost` (`test/tradeguard/TradeGuardAdversarial.t.sol`). | Accepted limitation (section 6). |
| TH-031 | Oracle unavailable and LP actions gated by it. | LPs cannot exit. | The hook does not gate init, add, remove or donate (`src/tradeguard/LiqSentryHook.sol:47`). Test `test_staleOracle_blocksSwap_butDecreaseCollectBurnSucceed_bothOrders` (`test/tradeguard/TradeGuardLifecycle.t.sol`). | Low on-chain. The web app's LP flow is a separate path (section 5.3). |
| TH-048 | PoolManager protocol fee changed by the upstream owner. | Fee split differs from what the UI shows. | No project mitigation found. | **Not analysed** beyond the Master Spec row (status INFERRED); reason in section 8. |

### 5.2 SDK (`packages/sdk`)

| ID | Threat | Impact | Existing mitigation (evidence) | Residual risk |
|---|---|---|---|---|
| TH-002, TH-003 | Allowance left behind, wrong spender, wrong expiry or a cast overflow in Permit2 approvals. | A spender keeps the right to move the user's tokens. | Spender must be this deployment's UniversalRouter or PositionManager (`packages/sdk/src/approvals.ts:23`); default Permit2 expiry 600 s (`:84-85`); unlimited needs an explicit reason of at least 8 characters (`:87-88`) and is HIGH risk; `uint48` overflow check (`:110`). Tests in `packages/sdk/test/swap-approvals.test.ts`, `packages/sdk/test/verify-deployment-permit2.test.ts`. | Medium: a user who opts into unlimited approval keeps that exposure. The SDK never revokes on its own. |
| TH-006 | Wrong payer or recipient in a built plan. | Output or LP NFT sent to an address that cannot return it. | `resolveRecipient` refuses router sentinels, protocol and token contracts and the pool's hook, needs acknowledgement and a fresh preflight for a foreign address and a second acknowledgement for a contract (`packages/sdk/src/recipient.ts:37-68`; hook excluded at `packages/sdk/src/swap.ts:108`). Test file `packages/sdk/test/recipient-hook.test.ts`. | **Off-chain only** (`packages/sdk/src/recipient.ts:33-36`; `README.md#known-security-limitations-not-fixed-by-this-repo LIM-06` ("Known security limitations (not fixed by this repo)")): code that calls the contracts directly bypasses it. |
| TH-007 | Price moves, slippage limit too wide, or deadline missing. | User accepts a bad fill. | `minAmountOut = 0` refused (`packages/sdk/src/swap.ts:134-135`); deadline checked (`packages/sdk/src/swap.ts:98`); slippage capped at 1000 bps (`packages/sdk/src/constants.ts:64`, `packages/sdk/src/math.ts:82-84`). Test `exact-in refuses minAmountOut = 0 unless explicitly allowed (then HIGH risk)` (`packages/sdk/test/swap-approvals.test.ts`). | Medium: a slippage bound limits the loss, it does not prevent a sandwich within it (TH-022). |
| TH-022 | Thin liquidity and a public mempool allow sandwiches within the user's tolerance. | Loss up to the slippage bound. | Slippage bound as above. | **Not mitigated** beyond the bound; no private relay. |
| TH-008 | Exact-input swap with too little liquidity: the pool fills only part of `amountIn` while the UI says the input is fixed. | The user's actual input differs from what was shown. | The SDK builds exact-in as `SWAP_EXACT_IN_SINGLE + SETTLE + TAKE_ALL` (actions `0x060b0f`; test `exact-in: router target, V4_SWAP, actions 06/0b/0f, params round-trip`, `packages/sdk/test/swap-approvals.test.ts:35`, assertion `:42`). The same action sequence on the official router reverts `CurrencyNotSettled` when liquidity runs out, also with `FLAG_ALLOW_REVERT`, and the input never leaves the wallet (`testFixedInputPlanRejectsPartialFillEvenWithAllowRevertFlag`, `test/integration/v4/V4UniversalRouter.t.sol:409`). | Low. The two tests are joined by the action bytes: the Foundry test builds its own calldata (`test/integration/v4/helpers/V4RouterFixture.sol:442-444`); no test sends SDK-built calldata into a pool that runs dry. |
| TH-011 | Amount parsing, decimals or casts wrong (18/6 units confused, a maximum rounded down, overflow, truncation). | Amount or limit off by orders of magnitude. | The web parser turns a decimal string into a bigint with the token's decimals and refuses zero, negatives, exponents, junk and excess precision (`apps/web/src/app/swap.ts:26-37`; test `amount and slippage parsing: no zero, no junk, no excess precision, bounded slippage`, `apps/web/test/app.test.ts:123`); display rounds minima down and maxima up (`amount display: minima round down, maxima round up ...`, `apps/web/test/ux-swap.test.ts:155`); the SDK refuses `amountIn` of 0 or at least 2^128 (`input validation: amounts, deadline, foreign token`, `packages/sdk/test/swap-approvals.test.ts:79`). | **Partly covered.** No test checks that a form passes the right token's decimals (18 vs 6) to the parser; the parser's own 2^128 bound has no test; there are no independent vectors as the Master Spec row asks. |
| TH-027 | Tick range wrong: negative ticks rounded the wrong way, misaligned to the spacing, lower not below upper, out of bounds, or display endpoints swapped into the ABI. | Revert, or a position other than the one the user meant. | Web tick input must be an integer, aligned, ordered and in bounds (`tick input: valid and invalid table`, `apps/web/test/ticks.test.ts:22`); price input floors the lower tick and ceils the upper so the range covers what was typed, negative ticks with 18/6 decimals included (`rounding always COVERS the typed range (lower floors, upper ceils)`, `apps/web/test/ticks.test.ts:65`); every accepted range passes the SDK `validateTickRange` (`apps/web/test/ticks.test.ts:45`); price/tick round-trip for 18/6, 6/18, 18/18 and 6/6 (`apps/web/test/ticks.test.ts:80`); the SDK refuses a misaligned tick before building calldata (`packages/sdk/test/liquidity.test.ts:65`). | **Partly covered.** A price shown inverted (quote token as currency0) with its endpoints swapped into the ABI was not checked. |
| TH-029 | Position accounting wrong: wrong salt or owner, `L x globalGrowth` counted as lifetime fees, fee growth not taken modulo 2^256. | Misleading fee or withdrawal figures. | The SDK derives uncollected fees from fee growth inside minus the position's last value, for the core position owned by the PositionManager with the tokenId salt (`packages/sdk/src/read.ts:248-250`); on a fresh Anvil node a collect pays exactly the derived amounts (test `WP-2 read model + official V4Quoter + risk flags on a fresh Anvil node (both orders)`, `packages/sdk/test/readmodel.anvil.ts:57`, assertion `:207`). Same range, different salts stay separate on-chain (`testPositionSaltAndPoolIsolation`, `test/integration/v4/V4PositionManager.t.sol:329`). Collected-fee history is marked `unavailable` (`packages/sdk/src/read.ts:251`). | **Partly covered.** Fee growth wrap-around, a liquidity change between accruals, and what the LP table shows were not checked. |
| TH-030 | LP settlement or exit wrong: accrued fees larger than an increase's principal (net credit), collect on an empty position, burn, wrong currency closed. | Exit or modify fails, or a delta stays unresolved. | SDK increase is `INCREASE_LIQUIDITY + CLOSE_CURRENCY x2` (actions `0x001212`; test `increase: INCREASE + CLOSE_CURRENCY x2; non-owner must acknowledge receiving fees`, `packages/sdk/test/liquidity.test.ts:92`, assertion `:95`); the same sequence on the official PositionManager pays out the net fee credit and charges the other token's debt exactly (`testIncreaseSlippageUsesPrincipalNotNetFeeCredit`, `test/integration/v4/V4PositionManager.t.sol:181`). The SDK refuses a collect at L = 0 (`packages/sdk/test/liquidity.test.ts:109`) and allows zero burn minimums only at L = 0 (`packages/sdk/test/liquidity.test.ts:112`); a full decrease keeps the NFT and the empty burn then succeeds (`testFullDecreaseKeepsNftThenEmptyBurn`, `test/integration/v4/V4PositionManager.t.sol:320`). | Low at the plan level. The Foundry tests build their own calldata, joined to the SDK by the action bytes; the SDK Anvil lifecycle increases only before any fee has accrued (`packages/sdk/test/lifecycle.anvil.ts:152`), so an SDK-built net-credit increase was not run; the web app path was not checked. A token that blocks transfers can still block exit (Master Spec row). |
| TH-028 | LP slippage: price moves between estimate and modify. | LP deposits or withdraws at a worse ratio. | Both minimums 0 on a withdrawal refused (`packages/sdk/src/liquidity.ts:171`). Tests in `packages/sdk/test/liquidity.test.ts`. | Low–medium, same as TH-007. |
| TH-026 | Caller is not the owner, approved address or operator of the NFT. | Plan built for a position the caller cannot touch. | Refused before any calldata is built (`packages/sdk/src/liquidity.ts:140`); test `unauthorized caller is refused before any calldata exists` (`packages/sdk/test/liquidity.test.ts`). | Upstream behaviour stays: an approved address or operator can withdraw to any recipient (`README.md#known-security-limitations-not-fixed-by-this-repo`, "Known security limitations (not fixed by this repo)"). |
| TH-041, TH-047 | Wrong deployment addresses, or links between them, or a look-alike quoter. | Approvals and swaps go to contracts the user did not mean. | `verifyDeployment` checks chain, code presence and cross-links (`packages/sdk/src/config.ts:74-102`); quoter bound to the same PoolManager and verified on every quote by default (A2-03, `packages/sdk/src/quoter.ts:44-51`, `:80-86`); tests `packages/sdk/test/quoter-verify.test.ts`, `packages/sdk/test/verify-deployment-permit2.test.ts`. | Look-alike contracts that link to each other still pass (LIM-12, AS-3). |
| A2-02 / R-05 | Input object changes between validation and encoding (getter returns 1, then 0). | A checked value is not the encoded value. | Inputs are copied once into a snapshot (`packages/sdk/src/flow.ts:46-58`); tests `A2-02 PoC-1 ...` and `A2-02: a minAmountOut getter (0, then 1) is refused, not encoded as 1` (`packages/sdk/test/input-snapshot.test.ts`). | Low. |
| FB4-N2 | Prototype pollution sets flags the SDK reads (for example a hooked-pool allowlist or a skip flag). | Checks skipped by injected properties. | Flags read as own properties only (`packages/sdk/src/pool.ts:61-64`, `packages/sdk/src/quoter.ts:84`). | Closes the known paths only; the real mitigation is CSP (section 6). |

### 5.3 Web app (`apps/web`)

| ID | Threat | Impact | Existing mitigation (evidence) | Residual risk |
|---|---|---|---|---|
| TH-001 | A wrong plan reaches the wallet (stale review screen, HIGH risk not confirmed). | User signs something other than what was shown. | HIGH risk needs a confirmation bound to calldata, value, chain, account, level and warnings (`apps/web/src/app/executor.ts:65`); tests `R2-01 POC-3 ...` (`apps/web/test/risk-ack-binding.test.ts`), `apps/web/test/risk-confirm.test.ts`. | Low for the app's own path; the wallet's display is the last check and is outside this repo. |
| TH-040 | Account or chain changes between review and signing. | Plan sent from another account or chain. | Every plan's `from` and `chainId` compared to the connected wallet; wallet chain and RPC chain re-read before sending (`apps/web/src/app/executor.ts:66-78`); test `R2-01 another account drops the confirmation and the pending plan` (`apps/web/test/risk-confirm.test.ts`). | Low. |
| TH-041 (B-I4) | The node was restarted or the deployment changed since the page loaded. | Transaction to code that is no longer the reviewed deployment. | Deployment identity read fresh before sending (`apps/web/src/app/executor.ts:80-90`); tests in `apps/web/test/executor-deployment-check.test.ts`. | Low on Anvil; on Sepolia the same check has the AS-3 limits. |
| TH-010, TH-044 | A reverting transaction treated as success, or a revert reason lost. | User told a failed action succeeded. | Simulation before every send (`apps/web/src/app/executor.ts:94-99`); mined status 0 reported as `MINED_REVERTED` (`:133-141`). Tests in `apps/web/test/executor-simulation.test.ts`. | Low. |
| TH-043 | No receipt (dropped, replaced) and the user resends. | Double execution. | Timeout gives `UNKNOWN` and the app never resends (`apps/web/src/app/executor.ts:142-146`). | Medium: the user can still resend by hand. |
| TH-042 | Quote or approval race: a late quote overwrites a newer one, an old simulation or tolerance is reused after an approval is mined, a cap is missing after a refresh. | The user signs a stale plan, or an amount widens silently. | A new quote, requote or input drops the HIGH-risk confirmation (`R2-01 a new quote / requote / input drops the confirmation`, `apps/web/test/risk-confirm.test.ts:60`); a swap quote older than 60 s is labelled outdated and nothing is sent until a new quote (`apps/web/e2e/quote-outdated.spec.ts:39`); the LP plan rebuilt at send time is compared with the shown preview, and a drift above the slippage stops the send (`R-09: the amount-pair gate is the B-I5 rule ...`, `apps/web/test/plan-drift.test.ts:53`); the main transaction is simulated after its approval and is not sent if it reverts (`apps/web/test/executor-simulation.test.ts:97`); SDK inputs are read once (A2-02 row). | **Partly covered.** No test makes a late quote response arrive after a newer one in the swap form, and none re-quotes the swap after an approval is mined. |
| TH-007 (web) | User enters a dangerous slippage. | Bad fill. | Swap slippage 0.1 %..5 %, warning above 1 % (`apps/web/src/lib/slippage.ts:7-11`); tests `apps/web/test/slippage.test.ts`. | As TH-022. |
| TH-045 | Hosting, build or a dependency is compromised; injected script. | Calldata rewritten before the wallet prompt; fake review screen. | CSP on every path, `connect-src` pinned and checked at build (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:175`); tests `apps/web/test/security-headers.test.ts`. | **Not mitigated** against a compromised build pipeline or hosting account; dependency provenance is **claimed, not verified** (no lockfile audit in this task). |
| TM-NEW-01 | A position in a pool the SDK does not support (native ETH, `currency0 = 0x0`) makes the whole LP table fail for that wallet. Found in operation (section 7); not in the original Master Spec register because native-ETH pools are out of scope there. Master Spec v2.48 now records it as LIM-15 (`LIQSENTRY_MASTER_SPEC.md §7.2 LIM-15`). | Availability: the wallet sees no LP positions at all, including supported ones. | SDK refuses the zero address (`packages/sdk/src/config.ts:26`). Per-row isolation since P7-6c-15 (commit `5b78c4b`): `readPositions` skips only positions whose pool the SDK refuses and returns them in `skipped`; any other error still fails the scan (`packages/sdk/src/read.ts:273-300`); the LP table shows one line "Skipped N positions…" (`apps/web/src/features/liquidity/PositionsView.tsx:120-122`). Acting on such a pool directly is still refused. Tests: `packages/sdk/test/position-scan.test.ts`, `apps/web/test/lp-skip-unsupported.test.ts`. | **Fixed** in P7-6c-15 (Owner approved 10/12/2026; self-review only, no Owner PASS yet; `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-15`). Residual: native-ETH positions are skipped, not shown. |

### 5.4 Indexer, API and database (`services/indexer`)

| ID | Threat | Impact | Existing mitigation (evidence) | Residual risk |
|---|---|---|---|---|
| TH-032 | Duplicate delivery, restart or overlapping backfill. | Double-counted events. | Same key with different content refused, same content a no-op (LQ001, `services/indexer/db/migrations/0005_guards.sql:2`). | Low. |
| TH-034 | Reorg, re-inclusion or Anvil reset. | Data from an orphaned branch served as canonical. | Rewind to the ancestor, blocks orphaned not deleted, revision + 1; tests in `services/indexer/test/db/rewind.pg.ts`. `head_regressed` rewinds refused outside chain 31337 (LQ007, `services/indexer/db/migrations/0015_head_regressed_chain.sql:1-10`; test `head_regressed on Sepolia (11155111): ...` in `services/indexer/test/db/guards-p7.pg.ts`). | Low for honest RPC data; see TH-036. |
| TH-035 | Crash or a stale view of the checkpoint moves it wrongly. | Gaps or rewrites in the dataset. | Compare-and-set checkpoint (`services/indexer/db/migrations/0005_guards.sql:70-72`); same revision never moves down, target must be canonical, namespace must be active (LQ004/5/6, `services/indexer/db/migrations/0013_fb1_guards.sql:3-9`); tests `B1-02 ...` (`services/indexer/test/db/guards-fb1.pg.ts`). | Low. |
| TH-036 | RPC slow, wrong, missing data, or sources disagree. | Wrong or missing rows. | Per block, `eth_getLogs` cross-checked against `eth_getBlockReceipts` and the header bloom; mismatch stops the pass (`services/indexer/src/ingest/chain-fetch.ts:118-172`). A slow node is `node_behind`, not a reorg; a rate limit is retried a bounded number of times, then `DEGRADED` (`services/indexer/README.md:69`, `:88-90`). | All checks use **one** RPC (AS-4); no failover (section 9). |
| TH-037 | Lag or reorg between page requests. | Rows from different snapshots mixed on one screen. | Pages read as of the cursor block / checkpoint; tests in `services/indexer/test/db/api-positions-asof.pg.ts`. | Low. |
| TH-038 | Hostile query parameters, forged cursors, oversized requests. | Errors, data leaks, SQL injection. | Typed allowlists and bounds (`services/indexer/src/api/validate.ts:9-12`, `:29-38`); per-client token bucket (`services/indexer/src/api/ratelimit.ts:1-4`); tests `hostile values in every parameter of every route ...`, `a forged cursor, field by field ...` (`services/indexer/test/db/api-http-bad.pg.ts`). | The rate limit is in memory: a restart forgets it, and it does not stop distributed traffic. |
| TH-033 | Wallet identity taken from the wrong field: router `Swap.sender`, a smart-wallet bundler as `tx.from`, an NFT moved in the same block. | False wallet history or position attribution. | The API keeps the roles `owner`, `txFrom`, `eventSender` and `locker` apart and says why each row matched; a router-sent `ModifyLiquidity` is not attributed to the token; `ownerAtEvent` follows each transfer and, within one block, the log index orders mint and move (tests `/history: ...`, `services/indexer/test/db/api-routes-pos.pg.ts:62`, same-block assertion `:69`; `/activity: ...`, `services/indexer/test/db/api-routes-pos.pg.ts:73`). | **Partly covered.** A seeded database fixture, not a live chain; no smart-wallet case (bundler as `tx.from`). |
| TH-039 | Analytics without a stated method: MockUSDC shown as USD, total fee shown as LP fee, TVL/APY or a hook reject rate invented. | Misleading financial or security claims. | The pool API returns per-currency volume with its method and no `usd`, `tvl`, `apy` or `apr` field (`/pools/:id: ...`, `services/indexer/test/db/api-routes-pools.pg.ts:38`, assertion `:50`); `/activity` shows an unknown token's raw base units, with no guessed decimals and no USD (`apps/web/test/activity-model.test.ts:24`); Lab measurements in MockUSDC are marked raw, never USD (`apps/web/e2e/lab.spec.ts:25`). | **Partly covered.** Total fee vs LP fee in the UI (see TH-048) and any reject-rate figure were not checked. |
| R-01 (B1-04) | A writer hides canonical blocks behind an invented `reorg_log` row. | Silent rewrite of history. | Unbacked rows and unexplained flips leave `audit_log` rows (migration 0014); test `R-01 PoC R-DB1 ...` (`services/indexer/test/db/guards-p7.pg.ts`). | 0014 **detects, it does not prevent**, and only when `services/indexer/scripts/audit-check.ts` is run; a writer that makes a valid checkpoint move in the same transaction is not flagged (`services/indexer/README.md:242-256`; test `R-01 reverse: a writer doing a REAL rewind by hand ...`). |
| TM-NEW-02 | `/v1/sync` can report `lag 0 blocks` while the status is `DEGRADED`. Found in operation after the Master Spec register was written (`docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:9`); Master Spec v2.48 now records it as LIM-16 (`LIQSENTRY_MASTER_SPEC.md §7.2 LIM-16`). | A reassuring number that is false: users may trust stale data. | Since P7-6c-15 (commit `9f5aaad`): `observed_head` is trusted only while the worker is `SYNCING`, fresh and on a canonical checkpoint; in every other state, `DEGRADED` included, `lagBlocks` is `null` with a `lagUnknownReason` (`services/indexer/src/api/meta.ts:24-56`). The web shows "Lag: unknown"; the hosted smoke prints the reason (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:308`). Tests: `services/indexer/test/unit/api-sync-lag.test.ts`, `apps/web/test/sync-lag-unknown.test.ts`. | **Fixed** in P7-6c-15 (Owner approved 10/12/2026; self-review only, no Owner PASS yet; `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-16`). The Postgres test `services/indexer/test/db/api-routes-pos.pg.ts` was updated but not run locally (no docker); CI runs it. |
| LIM-13 | The DB owner or a superuser bypasses every trigger, `audit_log` included. | Any guard in this section can be undone. | Owner credentials kept out of worker and API (AS-7); TRUNCATE refused even for the owner unless triggers are disabled; test `B1-05 known limit (documented, not a guard): ...` (`services/indexer/test/db/guards-fb1.pg.ts`). | Accepted limitation (section 6). |

### 5.5 Operations and infrastructure

| ID | Threat | Impact | Existing mitigation (evidence) | Residual risk |
|---|---|---|---|---|
| TM-NEW-03 | A public RPC provider omits data (`eth_getBlockReceipts` missing) or has pruned history (code 4444 with HTTP 200). New: the Master Spec register (TH-036) covers a wrong or slow RPC, not a provider whose answers differ by method and age. | Worker stuck `DEGRADED`; LP table errors. | Worker cross-check stops rather than writes (TH-036); worker and LP-logs scan moved to Tenderly gateway (`docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:26`; `docs/deploy/RUNBOOK-P7-5-HOSTING.md:187-188`). | Tenderly's rate limit is **unknown**, no SLA, no retry or fallback in the web (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:189`). One provider. |
| TM-NEW-04 | Free hosting sleeps (Render after 15 min, Neon after 5 min). New: hosting choices were made after the register was written. | Stale data and slow first load; the worker only runs while the service is awake. | Sync badge and cold-start explanation in the UI; status `CATCHING_UP` / `STALE` while catching up (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:224-229`). | Wake-up measured twice (39.7 s and 28.6 s); catch-up ~3.8 and ~8 blocks/s, one measurement each; not a benchmark. |
| F1 (P7-6a) | Parallel `crossCheck` held every receipts response; out of memory on the 96 MB hosted heap. | Worker crash. | Fixed in p7-52 with a 96 MB heap test (`docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:40`). | Found by a review in another session of the **same model family**; condition (a) stays open. |
| TH-046 | Lab, fixtures and evidence labels mixed between environments; a Lab path that signs or targets a public RPC. | Anvil numbers presented as Sepolia facts; unauthorised transactions. | The Lab sender refuses a non-loopback node and any chain other than 31337 before sending (`services/indexer/test/unit/lab-send.test.ts:25`, `:33`); a source scan lets only `services/indexer/lab/anvil-send.ts` send, with no key material (`services/indexer/test/unit/no-signing.test.ts:50`); the web snapshot is refused for another chain ID (`apps/web/test/lab-snapshot.test.ts:78`) and must keep the "ONE local Anvil fixture" disclaimer (`apps/web/test/lab-snapshot.test.ts:208`); `/lab` shows scope of validity and the known limits (`apps/web/e2e/lab.spec.ts:8`). | **Partly covered.** No test asserts that the web `/lab` view has no wallet or send path; a source search in P7-6c-11 found none under `apps/web/src/features/lab/`, which is an observation, not a test. |
| — | Owner key handling for deploy and re-pin. | Loss of the deployer account. | Keystore path only; `repin.sh --execute --account` has never run for real (`docs/deploy/RUNBOOK-R2-L3.md:101`). | Claimed, not verified. |

## 6. Accepted limitations

Each item below is a known weakness that is **not fixed**, with who accepted it and why. "Accepted" means the Owner decided
to ship the Sepolia demo with it; it does not mean the risk is small.

| ID | Limitation | Why it was accepted | Source |
|---|---|---|---|
| A-07 | An LP holding 100% of a pool's liquidity can push the price 216 bps from the oracle (> M = 200 bps) and block one swap direction for everyone else; the 0.1% fee goes back to that LP, so the measured cost is 0 (141.77 USDC for an attacker who is not an LP, ADV-P4-02b). | Only the attacker's own pool is frozen, and only one direction: the improving direction always passes, so anyone can pull the price back with the re-pin tool. Accepted by the Owner on 03/12/2026 for the Sepolia demo, under the assumption that the attacker is an LP holding 100% of the liquidity; Master Spec v2.48 records it as CHẤP NHẬN (accepted) in §11.1 and §11.35. | `docs/deploy/RUNBOOK-R2-L3.md:102-104`; `LIQSENTRY_MASTER_SPEC.md §11.1 A-07`; `LIQSENTRY_MASTER_SPEC.md §11.35 A-07` |
| TH-021, TH-049, LIM-05 | The hook checks only `beforeSwap`: it never sees the post-swap price, so one large improving swap can overshoot past the oracle, and one transaction with several swaps can trade a worsening amount beyond M (R2-L1) or dodge the 30 bps tier (R2-L2). | Option A (before-only) is the accepted design (ADR-0002, ACCEPTED 18/11/2026). The root fix, an `afterSwap` post-check, would change hook permissions and the deployed address; it is deferred and stays a candidate only. TH-049 must be reconfirmed at the P7 gate before any public claim. | `src/tradeguard/LiqSentryHook.sol:43-46`; `LIQSENTRY_MASTER_SPEC.md §7.5.2 TH-021, TH-049`; `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-05`; `LIQSENTRY_MASTER_SPEC.md §8.2 ADR-0002` |
| LIM-10 (A-02, R2-L3) | A hooked pool can be initialised or moved before an LP adds liquidity; moving a pool that already holds someone else's liquidity still works, at a cost that grows with that liquidity. | The Owner chose an operational answer (option (ii), 02/12/2026): init+mint in one transaction, a re-pin runbook, UI warnings. Prevention would need an access-controlled initialise, which the hook does not have by design. The re-pin tool is not atomic (two transactions). | `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-10`; `LIQSENTRY_MASTER_SPEC.md §11.35 OWN-D18-01`; `docs/deploy/RUNBOOK-R2-L3.md:95-99` |
| LIM-11 (I-02) | The hook does not check `updatedAt` itself; it trusts the adapter's freshness check. | One adapter is deployed and it carries the freshness suite (pp7-05). A second adapter would have to pass the same suite. | `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-11`; test `test_I02_hookObeysAdapter_staleUpdatedAtIsNotRechecked` |
| LIM-12 | UniversalRouter's Permit2 address is `internal immutable` and cannot be read; a fake quoter that returns the right `poolManager()` passes the default check. | No on-chain getter exists; the binding is checked through `PositionManager.permit2()` instead. Closing the gap needs bytecode verification, which is out of scope (AS-3, AS-5). | `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-12`; `packages/sdk/src/config.ts:72` |
| LIM-13 | The database owner or a superuser bypasses every trigger and guard, `audit_log` included (`session_replication_role = replica`, dropping or disabling a trigger, editing audit rows). | Postgres gives the owner this power; no trigger can stop it. The guards target the `indexer_writer` and `api_reader` roles and mistakes. Mitigation is operational: keep owner credentials out of the worker and the API, and use the owner role only to migrate and to run `audit-check` / `neon-smoke`. | `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-13`; `services/indexer/README.md:259-261`; test `B1-05 known limit (documented, not a guard): ...` in `services/indexer/test/db/guards-fb1.pg.ts` |
| LIM-14, FB4-N2 | Prototype pollution of the SDK (an attacker sets properties on `Object.prototype` that the SDK then reads). FB4-D1 (double HIGH confirmation, tick cleared every block on a real chain) deferred too. | The attacker must already run JavaScript in the page, and at that point the attacker can rewrite calldata directly. The real mitigation is the Content-Security-Policy (P7); pp7-09 only closes the inherited-allowlist case. | `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-14`; `LIQSENTRY_MASTER_SPEC.md §11.35 FB4-N2`; `packages/sdk/src/pool.ts:61-64`; `docs/deploy/RUNBOOK-P7-5-HOSTING.md:175` |
| TH-024 | Same-direction sandwich through the fee tier: attacker (not an LP) profit +18.484787 MockUSDC in fixture ADV-P4-02c, up to 37.67 at M = 200. | Owner kept M = 200 bps (18/11/2026); the cost of a smaller M (false blocks) is not measured. Still **OPEN**, condition (c) of §11.30. | `LIQSENTRY_MASTER_SPEC.md §7.5.2 TH-024`; `LIQSENTRY_MASTER_SPEC.md §11.30 (c)` |

## 7. Findings from real operations

These came from running the Sepolia deployment and the free hosting, not from design review. Each is written as the lesson,
then the fact behind it.

1. **Public RPC providers are not interchangeable; check every method you depend on, from the host you will run on.**
   The worker was stuck `DEGRADED` with `receipts_missing` on Render: its RPC did not return `eth_getBlockReceipts` data
   that the cross-check needs. A different provider (Tenderly gateway) fixed it. Separately, the LP table's `eth_getLogs`
   scan hit pruned history: the provider answered **HTTP 200 with JSON-RPC error 4444** ("pruned history unavailable"), so a
   status-code check alone would not have seen the failure. The project assumed all public RPCs behaved alike and had only
   tested locally. Residual: one verified provider for the worker, rate limit unknown, no failover.
   (`docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:22-27`, `:44`; `docs/deploy/RUNBOOK-P7-5-HOSTING.md:187-189`, `:284`.)
2. **One unsupported item must not take down a whole view.** A wallet that holds a position in a native-ETH pool
   (`currency0 = 0x0`, example token 42956) makes the SDK refuse that pool, and the whole LP table shows an error for that
   wallet, including its supported positions. The SDK refusal is intended (`packages/sdk/src/config.ts:26`; `README.md#known-security-limitations-not-fixed-by-this-repo`, "Known security limitations (not fixed by this repo)");
   the missing per-row isolation is the bug. Status: found in P7-6c-1; fixed in P7-6c-15 (commit `5b78c4b`): the scan skips only those positions and the table says how
   many it skipped (TM-NEW-01, Master Spec LIM-15). Source: Owner log outside the repo (P7-6c-1 G3); `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-15`.
3. **Free hosting sleeps, so "the data you see" may be old; say so on screen.** Render free sleeps after 15 minutes without
   traffic and the worker runs only while the service is awake; Neon free sleeps after 5 minutes. Wake-up was measured twice
   (39.7 s and 28.6 s); catch-up ran at ~3.8 and ~8 blocks/s, one measurement each, not a benchmark. During catch-up `/v1/sync`
   reports `CATCHING_UP` / `STALE` and the UI explains the cold start. (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:224-229`, `:86`.)
4. **A reassuring number that is false is worse than no number.** `/v1/sync` can report `lag 0` while the status is
   `DEGRADED`, because `observed_head` freezes at the failure. Fixed in P7-6c-15 (commit `9f5aaad`): in that state `lagBlocks` is now
   `null` with a `lagUnknownReason`, never 0 (TM-NEW-02, Master Spec LIM-16). (`docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:48`; `docs/deploy/RUNBOOK-P7-5-HOSTING.md:308`.)
5. **Self-review misses things; a second session found a High.** The coding session missed F1 (parallel `crossCheck` could
   run out of the 96 MB hosted heap); a review in another session found it. That review was the **same model family**, so it is
   not the independent review that condition (a) asks for. (`docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:40`, `:46`.)

## 8. Out of scope / not analysed

- **Upstream contracts** (Uniswap v4 PoolManager, PositionManager, UniversalRouter, StateView, Quoter, Permit2; the Chainlink
  feed): their internal correctness is not analysed here; only how LiqSentry uses them (`SECURITY.md:24-27`). Behaviours of the
  official contracts that the project reproduces but does not patch are listed in `README.md#known-security-limitations-not-fixed-by-this-repo` ("Known security limitations (not fixed by this repo)").
- **Wallet software, browser and extensions, the user's machine.** Not analysed. The wallet's own display is the last check
  before signing (TH-001 row).
- **Signature paths** (typed permits, signed routes, TH-004): excluded from the baseline flow; not analysed.
- **TH-048** (upstream protocol fee): not analysed; the reason is in the table at the end of this section.
- **Mainnet and any network other than Sepolia and local Anvil**: nothing is deployed there (`SECURITY.md:29`); testnet
  results say nothing about mainnet behaviour or economics (LIM-08).
- **Economic attacks beyond the measured fixtures**: TH-024 and A-02 numbers come from single fixtures; no general profit
  bound, no MEV simulation (`docs/deploy/RUNBOOK-R2-L3.md:97`).
- **Hosting accounts and CI secrets** (Cloudflare Pages, Render, Neon, GitHub): account takeover is not analysed beyond
  TH-045; key handling for the Owner's deploy account is in `docs/deploy/RUNBOOK-R2-L3.md:101` and was not exercised here.
- **Deployed bytecode equals source** (AS-5): claimed, not verified in this task.
- **Legal and licensing**: see `NOTICE`; not a security topic here.
- **Master Spec threats not covered by section 5**: TH-005 and TH-009 (token or config substitution, exact-output
  settlement). Their rows and status are in the Master Spec register (§7.5); this file did not find evidence for them,
  so they are **not analysed here**, not dismissed. Ten threats listed here before (TH-008, TH-011, TH-023, TH-027,
  TH-029, TH-030, TH-033, TH-039, TH-042, TH-046) now have rows in section 5, traced to existing tests in P7-6c-11;
  seven of them are only partly covered.

Why each of these 3 threats is not analysed. Each reason is one of: upstream (Uniswap or Chainlink infrastructure the
project does not control); mainnet only (only arises with real assets); covered by another row (named); missing tool or
data (named); open (not done yet and should be done). No reason below is "low risk". One is open: the code that
handles it is the project's own, and no test for it was found.

| ID | Reason type | Reason |
|---|---|---|
| TH-005 | Open | The SDK `Deployment` type holds no token addresses or decimals (`packages/sdk/src/config.ts:8-15`), so whether a substituted token or wrong decimals in the manifest is caught was not checked; fee-on-transfer and rebasing tokens, the other half of the row, are listed in section 9. |
| TH-009 | Upstream | The check that rejects a short exact-output fill is the official UniversalRouter's own (`V4ExactOutputUnfilled`, marked UPSTREAM_TRUST at `LIQSENTRY_MASTER_SPEC.md §8.7 TH-009`); the project's side, never presenting a Quoter estimate as the filled amount, was not checked. |
| TH-048 | Upstream | The protocol fee is set by the PoolManager owner (Uniswap), not by the project; the SDK reads `protocolFee` (`packages/sdk/src/read.ts:62`), but whether the UI shows total fee and LP fee separately was not checked. |

## 9. What a mainnet deployment would need

None of the items below exists today. They are listed so that nobody reads the Sepolia demo as a mainnet candidate.

| Need | Why (current state) | Source |
|---|---|---|
| Independent review by a **different model family** | Condition (a) of Master Spec §11.30 is **OPEN**: every review so far was self-review or the same model family. Condition (e) (independent review of the SDK allowlist change) is also open. | `LIQSENTRY_MASTER_SPEC.md §11.30 (a), (e)`; `SECURITY.md:34-36` |
| A professional security audit | The project is not audited (LIM-01). Tests show the cases they cover, not the absence of bugs. | `SECURITY.md:33`, `:37-38`; `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-01` |
| Close or re-decide TH-024 and reconfirm TH-049 | TH-024 is OPEN (condition (c)); TH-049 must be reconfirmed before any public claim; `afterSwap` is only a candidate. | `LIQSENTRY_MASTER_SPEC.md §7.5.2 TH-024, TH-049`; `LIQSENTRY_MASTER_SPEC.md §11.30 (c)` |
| RPC with an SLA, plus failover | One public provider with an unknown rate limit and no fallback; all indexer cross-checks ask the same RPC. | `docs/deploy/RUNBOOK-P7-5-HOSTING.md:189`, `:284`; AS-4 |
| A second price source or a deviation check between sources | A fresh but wrong Chainlink price passes every check (TH-019, LIM-04). **Not designed in this repo.** | `src/tradeguard/oracle/ChainlinkOracleAdapter.sol:22-23`; `LIQSENTRY_MASTER_SPEC.md §7.2 LIM-04`; `LIQSENTRY_MASTER_SPEC.md §7.5.2 TH-019` |
| Monitoring and alerting | The DB audit trail only matters if someone runs `audit-check`; nothing runs it automatically. No alert exists for `DEGRADED`, stale oracle or a stuck pool. **Not designed in this repo.** | `services/indexer/README.md:242-243` |
| Fee-on-transfer and rebasing token handling | Not covered by the SDK or tests. | `README.md#known-security-limitations-not-fixed-by-this-repo` ("Known security limitations (not fixed by this repo)") |
| Native-ETH pools | Refused by the SDK; since P7-6c-15 a native-ETH position is skipped in the LP table with a one-line notice instead of breaking it (TM-NEW-01). | `README.md#known-security-limitations-not-fixed-by-this-repo` ("Known security limitations (not fixed by this repo)"); `packages/sdk/src/config.ts:26` |
| Verified bytecode and salt mined after source freeze | Condition (d); AS-5 is claimed, not verified here. | `LIQSENTRY_MASTER_SPEC.md §11.30 (d)` |
| Paid hosting without sleep, or a documented stale-data policy | Free tiers sleep (section 7, item 3). | `docs/deploy/RUNBOOK-P7-5-HOSTING.md:224` |

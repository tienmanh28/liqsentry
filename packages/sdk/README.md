# @liqsentry/sdk (WP-1, local lab)

TypeScript/viem helpers that turn user intent into **unsigned transaction plans** for the
official Uniswap v4 contracts (UniversalRouter, PositionManager, Permit2, StateView), with
safety checks before anything reaches a wallet. Private package; not published; not audited;
not production software.

The SDK never holds keys, never signs and never broadcasts. A plan is
`{ kind, chainId, from, to, data, value: 0n, summary, risk, warnings }`; the frontend shows
`summary`/`warnings`, the user confirms, the wallet sends `{ from, to, data, value }`.

## API (implemented)

| Area | Functions |
|---|---|
| Config | `defineDeployment`, `verifyDeployment` (chain id, code, PoolManager links), `chainNow` |
| Pool | `createPoolKey`, `validatePoolKey`, `poolId`, `validateTickRange`, `directionFor` |
| Math | `getSqrtPriceAtTick`, `amountsForLiquidity`, `minWithSlippage`, `maxWithSlippage`, `assertDeadline` |
| Swaps | `buildExactInputSingle`, `buildExactOutputSingle` |
| Liquidity | `readPositionContext`, `buildMintPosition`, `buildIncreaseLiquidity`, `buildDecreaseLiquidity`, `buildCollectFees`, `buildBurnPosition` |
| Approvals | `readPermit2State`, `planPermit2Approvals`, `planPermit2Revoke`, `readNftApprovals`, `planNftApprove`, `planNftRevoke`, `planNftOperator` |
| Recipient | `preflightRecipient`, `resolveRecipient` |
| Simulation/errors | `simulatePlan`, `decodeRevert`, `classifyRevert`, `LiqSentryError` |

A complete, typechecked walkthrough is in [`examples/usage.ts`](examples/usage.ts); the same calls
run against real contracts in [`test/lifecycle.anvil.ts`](test/lifecycle.anvil.ts).

## Safety behaviour

- Swaps: `minAmountOut = 0` is refused unless explicitly allowed; minimums must come from a quote
  the caller trusts. Exact-in uses the full-input-or-revert plan (`SWAP_EXACT_IN_SINGLE`,
  `SETTLE`, `TAKE_ALL`); exact-out bounds the input on-chain (`SETTLE_ALL`).
- Recipients: default to the caller (swaps, mint) or to the NFT **owner** (decrease, collect,
  burn — even when an operator acts). Router sentinels `0x…01`/`0x…02`, protocol contracts and
  the pool's tokens are always refused; any other recipient needs an explicit acknowledgement
  and a fresh `preflightRecipient`; contracts need a second acknowledgement because their ability
  to use or return an NFT cannot be proven by preflight.
- Approvals: exact amounts and a 10-minute Permit2 expiry by default; unlimited only with a
  written reason; `setApprovalForAll` refused without opt-in; revoke helpers included.
- Liquidity: builders require a `PositionContext` read from chain; a caller that is not owner,
  approved or operator is refused before calldata exists (the contract would revert anyway). A
  non-owner `increase` would pay the owner's accrued fees to the caller, so it needs an explicit
  acknowledgement. Deprecated `*_FROM_DELTAS` actions are never emitted.
- Simulation runs `eth_call` as the plan's `from` at the latest block. Passing is not a guarantee
  of inclusion: price, time and approvals can change before mining.

These checks are application-level. The contracts accept whatever an authorized signer encodes;
the SDK cannot stop a user who signs a broad approval elsewhere.

## Errors

`LiqSentryError.code` is one of `WRONG_CHAIN`, `INVALID_INPUT`, `INVALID_POOL`,
`INVALID_TICK_RANGE`, `INSUFFICIENT_BALANCE`, `INSUFFICIENT_ALLOWANCE`, `UNAUTHORIZED_POSITION`,
`POSITION_NOT_FOUND`, `EXPIRED_DEADLINE`, `SLIPPAGE_CONSTRAINT`, `UNSAFE_RECIPIENT`,
`SIMULATION_REVERTED`, `MISSING_REQUIRED_DATA`, `UNSUPPORTED_OPERATION`. Revert codes are assigned
only from decoded revert data; unknown reverts stay `SIMULATION_REVERTED` with the raw bytes.

## Scope limits

ERC-20 currencies only (no native ETH), static-fee hookless pools, single-pool swaps, no quoter
(the caller supplies quotes), no position discovery or fee history (WP-2 read model), no NFT
permits or subscriber management builders.

## Commands

Requires Node >= 22.18 (native TypeScript) and, for the Anvil test, Foundry 1.7.1 plus a built
repository (`script/ci/bootstrap.sh`, `forge build`, Permit2 build).

```bash
npm ci --ignore-scripts
npm run typecheck     # tsc --noEmit, strict
npm test              # unit tests (node:test)
npm run test:anvil    # fresh Anvil node + official contracts + SDK plans
```

# @liqsentry/indexer (P6, Gate 1 skeleton)

Read-model indexer for LiqSentry. It reads Uniswap v4 PoolManager, PositionManager and
MockOracle events into PostgreSQL 17, and is reorg-safe (block hash + parentHash, window W).
Normative design lives in `LIQSENTRY_MASTER_SPEC.md` and the P6 plan, not here.

Gate 1 only proves feasibility: there is no real schema, ingest loop or API yet.

## Layout

```
src/chain/   event ABI generated from forge artifacts (single source: out/*.json)
src/sync/    pure reorg primitives (checkLink, findCommonAncestor)
src/types/   minimal hand-written typings for `pg` (no @types/pg, Owner QĐ-2)
scripts/     gen-event-abi.ts — regenerates src/chain/event-abi.generated.ts
test/unit/   pure tests (no node, no DB)
test/anvil/  spikes on an OWN Anvil (chain 31337, node-unlocked dev accounts)
test/db/     PostgreSQL tests on an OWN throwaway Docker container (127.0.0.1)
test/helpers/ harnesses (Anvil, Postgres)
```

## Commands

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test              # unit
npm run test:anvil    # needs `anvil` and forge artifacts in ../../out (staged_build.sh)
npm run test:pg       # needs Docker; fails with "BLOCKED: docker not available" otherwise
npm run gen:abi       # after contract/artifact changes; the drift test fails until regenerated
```

Always check the `ℹ tests N` line is > 0.

## Postgres for manual use

`infra/docker/compose.indexer.yml` pins `postgres:17` by tag and digest and publishes it only on
127.0.0.1. It needs `LIQSENTRY_PG_PASSWORD` (a local dev value) from an untracked `.env`, which
the Owner creates. Tests do not use it: they start their own container with a random runtime password.

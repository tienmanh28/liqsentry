# @liqsentry/indexer (P6, Gate 4: reorg, worker loop, retire)

Read-model indexer for LiqSentry. It reads Uniswap v4 PoolManager, PositionManager and
MockOracle events into PostgreSQL 17, and is reorg-safe (block hash + parentHash, window W).
Normative design lives in `LIQSENTRY_MASTER_SPEC.md` and the P6 plan, not here.

Gate 2 adds the PostgreSQL schema, a hand-written migration runner and the DB roles. There is no
ingest loop or API yet (Gate 3+).

## Layout

```
src/chain/   event ABI generated from forge artifacts (single source: out/*.json)
src/db/      migration runner (schema_migrations, SHA-256 checksums, one transaction per file)
src/sync/    pure reorg primitives (checkLink, findCommonAncestor)
src/types/   minimal hand-written typings for `pg` (no @types/pg, Owner QĐ-2)
scripts/     gen-event-abi.ts — regenerates src/chain/event-abi.generated.ts
test/unit/   pure tests (no node, no DB)
test/anvil/  spikes on an OWN Anvil (chain 31337, node-unlocked dev accounts)
db/migrations/ NNNN_name.sql, forward-only, no BEGIN/COMMIT inside (runner wraps each file)
test/db/     PostgreSQL tests on an OWN throwaway Docker container (127.0.0.1)
test/helpers/ harnesses (Anvil, Postgres)
```

## Commands

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test              # unit (pure, no forge/docker/anvil)
npm run test:abi      # ABI drift guard; needs forge artifacts in ../../out (staged_build.sh)
npm run test:anvil    # ingest on the real web devstack (own Anvil) + real PostgreSQL; needs `anvil`, forge artifacts and Docker
npm run test:pg       # needs Docker; fails with "BLOCKED: docker not available" otherwise
npm run gen:abi       # after contract/artifact changes; the drift test fails until regenerated
```

Always check the `ℹ tests N` line is > 0.

## Running (local / Anvil only)

Configuration comes from environment variables only (no `.env` file is read):

| variable | meaning |
|---|---|
| `LIQSENTRY_DATABASE_URL` | `postgres://indexer_writer:...@host:port/db` (required; writer role) |
| `LIQSENTRY_MANIFEST` | path of the deployment manifest JSON (required) |
| `LIQSENTRY_RPC_URL`, `LIQSENTRY_CHAIN_ID` | override the manifest RPC URL (optional); chain id (default 31337) |
| `LIQSENTRY_INTERVAL_MS` | pause when caught up (2000) |
| `LIQSENTRY_MAX_RANGE` | blocks per batch (500) |
| `LIQSENTRY_MAX_LOG_RANGE` | cap of one `eth_getLogs` span (unlimited); a node that refuses a range as too wide/rich gets it bisected |
| `LIQSENTRY_WINDOW` | reorg window W (64): a reorg up to W deep is repaired, deeper is `RESYNC_REQUIRED` |
| `LIQSENTRY_MAX_ITERATIONS` | stop after N passes (tests) |

```bash
node src/bin/worker.ts            # the loop; SIGINT/SIGTERM stop it cleanly (also between batches)
node src/bin/retire-namespace.ts --confirm [--reason <a-z0-9_>] [--no-ingest]   # writer role only; reason default operator_resync
```

`retire-namespace` takes the worker lock (exit 3 if a worker holds it), retires the active namespace and opens a new one that is ingested from the
start. Old data is kept; the read views show the active namespace only. Without `--confirm` it does nothing (exit 2).
A reorg never deletes: the blocks above the common ancestor are flagged `canonical = false`, `dataset_revision` goes up by one, in ONE transaction.

Reorg fuzz (seeded, prints the seed and the operation log on failure): `FUZZ_SEED` (20261125), `FUZZ_SEQUENCES` (8), `FUZZ_STEPS` (14), file `test/anvil/reorg-fuzz.anvil.ts`.

## Database (schema `indexer`)

- Facts are append-only. Same key + same content is a silent no-op; same key + different content
  raises SQLSTATE `LQ001`; UPDATE/DELETE on facts (and any change of a block other than `canonical`)
  raises `LQ002`.
- The checkpoint (`indexed_height`, `indexed_hash`, `dataset_revision`) moves only through
  `cas_checkpoint(...)`, which returns false when the caller's expected values are stale.
- All reads go through `v_*` views, which show canonical blocks only.
- Roles (created NOLOGIN by migration 0007): `indexer_writer` (insert, flip `canonical`, CAS) and
  `api_reader` (SELECT on views only). LOGIN and password are set out of band by the operator;
  tests set random runtime passwords.
- `LIQSENTRY_MIGRATIONS_DIR` points the tests at an altered copy of `db/migrations` (mutation checks).

## Reorg test rule (future gates)

`anvil_reorg` must always be called with exactly 1 transaction. No reorg test exists at Gate 2.

## Postgres for manual use

`infra/docker/compose.indexer.yml` pins `postgres:17` by tag and digest and publishes it only on
127.0.0.1. It needs `LIQSENTRY_PG_PASSWORD` (a local dev value) from an untracked `.env`, which
the Owner creates. Tests do not use it: they start their own container with a random runtime password.

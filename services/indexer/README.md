# @liqsentry/indexer (P6: ingest worker, reorg handling, retire, read-only API, Security Lab)

Read-model indexer for LiqSentry. It reads Uniswap v4 PoolManager, PositionManager and
MockOracle events into PostgreSQL 17, and is reorg-safe (block hash + parentHash, window W).
Normative design lives in `LIQSENTRY_MASTER_SPEC.md` and the P6 plan, not here.

Gate 2 added the PostgreSQL schema, a hand-written migration runner and the DB roles; Gates 3-4 the ingest worker and reorg handling; Gate 5 the read-only API; Gate 6 the Security Lab (`lab/`); Gate 7 the web pages that read them (`apps/web`). What is built, and where it differs from the design, is in `LIQSENTRY_MASTER_SPEC.md` §9.12.

## Layout

```
src/chain/   event ABI generated from forge artifacts (single source: out/*.json)
src/db/      migration runner (schema_migrations, SHA-256 checksums, one transaction per file)
src/sync/    pure reorg primitives (checkLink, findCommonAncestor)
src/types/   minimal hand-written typings for `pg` (no @types/pg, Owner QĐ-2)
scripts/     gen-event-abi.ts — regenerates src/chain/event-abi.generated.ts
lab/         Security Lab (Gate 6): scenarios, evidence schema, the only sender (anvil-send.ts), CLI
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
| `LIQSENTRY_RATE_LIMIT_RETRIES` | extra tries after a rate limit (HTTP 429, "rate limit", "too many requests", Retry-After), default 4, 0..20; waits 1, 2, 4, 8 s (Retry-After honoured, cap 30 s) |
| `LIQSENTRY_NODE_BEHIND_POLLS` | chain 31337 only: this many polls in a row of "the node is behind our checkpoint" count as an Anvil `evm_revert` (default 3) |

```bash
node src/bin/worker.ts            # the loop; SIGINT/SIGTERM stop it cleanly (also between batches)
node src/bin/retire-namespace.ts --confirm [--reason <a-z0-9_>] [--no-ingest] [--even-if-healthy]   # writer role only; reason default operator_resync
```

`retire-namespace` takes the worker lock (exit 3 if a worker holds it), retires the active namespace and opens a new one that is ingested from the
start. Old data is kept; the read views show the active namespace only. Without `--confirm` it does nothing (exit 2).
It only retires a namespace that needs it: `RESYNC_REQUIRED`, or a live namespace of another deployment than the manifest (`namespace_conflict`, e.g. after an
Anvil reset). A healthy one (SYNCING, DEGRADED) is refused with exit 2 unless `--even-if-healthy`; nothing is changed by a refusal.

### A slow node is not a reorg; a rate limit is not "range too large"
- **`node_behind`** - the node's head is below our checkpoint but the block it has at ITS head is the very block we stored: it is behind, nothing else.
  The pass is `DEGRADED` / `node_behind`, nothing is orphaned, `dataset_revision` and `reorg_log` stay as they are, the checkpoint does not move, the next
  cycle asks again. However far behind (even more than W), it never becomes `RESYNC_REQUIRED`, and it does not feed the reorg-storm guard.
- **`head_regressed`** - on chain **31337 only**, `LIQSENTRY_NODE_BEHIND_POLLS` (3) polls in a row of `node_behind` **in which the node's head did not
  rise** are read as an Anvil `evm_revert`: the worker rewinds to the node's head (`reorg_log.reason = 'head_regressed'`, `new_hash` NULL). Other chains
  never rewind this way. The streak lives in the worker process (a restart starts it again). It must be K polls IN A ROW: a healthy pass, or a pass that
  ends for ANOTHER reason (RPC down, rate limit, config mismatch), starts the count over, and so does a `node_behind` poll whose head is ABOVE the previous
  one (FB-1 B1-01: a slow node that is catching up is not a revert; before FB-1 three such polls were enough to rewind it). The comment in migration
  0011 ("for several polls in a row") predates this and is left as applied; this paragraph is the rule. How to read a `head_regressed` row: a node
  head that stayed at or below the same height for K polls, with our very blocks below it; a row for a node you know was only slow means the node stalled
  for K polls - the data is re-read from the ancestor, nothing is lost. Tools that run one pass (`retire-namespace`) keep no streak.
  A **chain-31337 fork** (Hardhat or `anvil --fork-url ...`, chain id 31337 too) can be rewound by the same rule: the indexer cannot tell it from a local
  Anvil, so point it at a fork only if a rewind on `evm_revert` is what you want. While the node is behind, `sync_state.observed_head` is the node's LOW head
  and `observed_head_hash` is the node's block at that height (or NULL), never a hash from another height.
- **Shutdown** stops the waiting too: SIGTERM/SIGINT interrupts a rate-limit wait (Retry-After up to 30 s), an outage backoff and an RPC request in flight
  (`RpcError` kind `aborted`, no status written); the worker exits 0 within a few seconds.
- A lower head with ANOTHER hash at that height is a real reorg and is repaired at once (`reason = 'reorg'`). A node whose answer for our tip flaps is
  `node_flapping` after a few looks, not a reorg.
- **`rpc_rate_limited`** - a rate-limited `eth_getLogs`/call is retried a bounded number of times with growing waits (no bisection: splitting would only
  multiply the requests); after that the pass is `DEGRADED` / `rpc_rate_limited` and the checkpoint stays where it was. Only a refusal about SIZE (range,
  result count, response size) is bisected.
A reorg never deletes: the blocks above the common ancestor are flagged `canonical = false`, `dataset_revision` goes up by one, in ONE transaction.

Reorg fuzz (seeded, prints the seed and the operation log on failure): `FUZZ_SEED` (20261125), `FUZZ_SEQUENCES` (8), `FUZZ_STEPS` (14), file `test/anvil/reorg-fuzz.anvil.ts`.
It includes a slow node and a chain that gets shorter, and checks that `reorg_log` rows / `dataset_revision` equal the REAL reorgs (a slow node adds none).

## Read-only API (`src/bin/api.ts`)

A separate process from the worker. It uses only `pg` and `node:http`, connects as `api_reader` (SELECT on the `v_*` views, EXECUTE on one pure function),
never calls an RPC node and holds no key. Every request reads from ONE `REPEATABLE READ READ ONLY` snapshot. Local / Anvil only.

Configuration is environment variables only; no `.env` file is read or created by the repo:

| variable | meaning |
|---|---|
| `LIQSENTRY_API_DATABASE_URL` | `postgres://api_reader:...@127.0.0.1:port/db` (required) |
| `LIQSENTRY_CHAIN_ID` | default 31337 |
| `LIQSENTRY_API_HOST`, `LIQSENTRY_API_PORT` | default `127.0.0.1`, 8787 (0 = any free port; the `start` log line prints it) |
| `LIQSENTRY_API_ORIGIN` | the one browser origin CORS allows, default `http://127.0.0.1:5317` (web dev; preview is `http://127.0.0.1:5318`). The web schema is strict (unknown keys are refused), so web and API are deployed together; `test/db/web-contract.pg.ts` is the early warning. Refreshing `apps/web/public/lab-snapshot.json`: see the root README |
| `LIQSENTRY_API_CONFIRMATIONS`, `LIQSENTRY_WINDOW` | use the worker's values (default 0 and 64) |
| `LIQSENTRY_API_STALE_AFTER_S` | a worker silent for longer is `STALE` (60) |
| `LIQSENTRY_API_RATE_PER_MIN`, `LIQSENTRY_API_BURST` | per-client token bucket (60, 10); who "the client" is: see `LIQSENTRY_TRUSTED_PROXY_HOPS` |
| `LIQSENTRY_TRUSTED_PROXY_HOPS` | default 0: the client is the TCP peer and `X-Forwarded-For` is ignored. N > 0 (at most 10): the client is the N-th `X-Forwarded-For` entry counted from the RIGHT (see below) |
| `LIQSENTRY_API_POOL_SIZE`, `LIQSENTRY_API_STATEMENT_TIMEOUT_MS` | 5 connections, 3000 ms |

**Hosting behind a reverse proxy (P7-1).** Behind a proxy, every request reaches the API from the proxy's address, so with the default (0) all users
share ONE rate-limit bucket. Set `LIQSENTRY_TRUSTED_PROXY_HOPS` to the number of proxies in front of the API that each APPEND the address they
received the request from to `X-Forwarded-For` (one load balancer = 1; CDN + load balancer = 2). The API then reads the N-th entry from the right;
everything to its left was written by the client and is never read. The entry must be a plain IPv4 / IPv6 address; if the header is missing,
malformed or shorter than N, the TCP peer (the proxy) is used, so those requests share the proxy's bucket. Rules:

- set it ONLY when the API cannot be reached except through those proxies (listen on a private address / firewall). If clients can reach the API
  directly while N > 0, they choose their own key with a forged header and the per-client limit is gone;
- the proxies must append, not replace or pass through the client's header unchanged; check your host's docs (some put the client in a separate
  header instead: that header is not read);
- a wrong N is not caught: too small and every user shares the last proxy's bucket, too large and the key comes from the client-written part;
- one IPv6 address is one bucket; a client with a whole IPv6 prefix can still spread requests over many addresses (as with the TCP peer).

Setting up the two roles (once, by the Owner, OUTSIDE the repo; migrations create them NOLOGIN with no password). Pick the passwords yourself, keep them in your
shell or a password manager, never in a file of this repo:

```bash
psql "$ADMIN_URL" -c "ALTER ROLE indexer_writer LOGIN PASSWORD '<writer password>'" -c "ALTER ROLE api_reader LOGIN PASSWORD '<reader password>'"
export LIQSENTRY_DATABASE_URL='postgres://indexer_writer:<writer password>@127.0.0.1:5432/<db>'      # worker
export LIQSENTRY_API_DATABASE_URL='postgres://api_reader:<reader password>@127.0.0.1:5432/<db>'     # api
node src/bin/worker.ts &            # fills the database
node src/bin/api.ts                 # SIGINT/SIGTERM: stops accepting, finishes requests in flight (2 s), exit 0
```

Routes (all `GET`; anything else is 405 with `Allow: GET`). Data routes need `chainId` and `deploymentId` (`d-` + 8 hex; read it from `/v1/sync`):

| route | extra query |
|---|---|
| `/v1/health`, `/v1/sync` | none (no scope needed) |
| `/v1/pools` | `limit`, `cursor` |
| `/v1/pools/:poolId`, `/v1/pools/:poolId/guard` | none |
| `/v1/pools/:poolId/swaps` | `fromTime`, `toTime` (ISO 8601 with zone, block time, inclusive, at most 31 days), `limit`, `cursor` |
| `/v1/pools/:poolId/liquidity` | `limit`, `cursor` |
| `/v1/positions` | `owner` (required), `limit`, `cursor` |
| `/v1/positions/:tokenId`, `/v1/positions/:tokenId/history` | `limit`, `cursor` (history only) |
| `/v1/activity` | `address`, `role` (`eventSender`, `txFrom`, `owner`, `locker`), `limit`, `cursor` |
| `/v1/tx/:txHash` | none |

Every body has `meta` (chain, deployment, as-of block, dataset revision, sync status and lag, methodology). Pages: `limit` default 25, max 100; `page.nextCursor` is an opaque
keyset cursor bound to the route, the filters and the dataset revision. After a reorg (revision change) an old cursor gets 409 `STALE_CURSOR`; use it on another route or filter and it
gets 400 `CURSOR_SCOPE_MISMATCH`. The cursor is NOT signed (Owner decision QĐ-3): it carries no authority, only a position.
A worker that is behind or down is shown in `meta`, never hidden: lag is never reported as 0, and "not found" is only answered when the index is complete (otherwise 503 `INDEX_INCOMPLETE`).
A dead or slow database gives 503 `NOT_READY` without hanging. Errors have a fixed shape `{error:{code,message,requestId,retryable,details?},meta}`; no SQL, path or stack ever appears in them.

```bash
BASE=http://127.0.0.1:8787
curl -s "$BASE/v1/health"
curl -s "$BASE/v1/sync"                                  # -> meta.deploymentId
curl -s "$BASE/v1/pools?chainId=31337&deploymentId=d-0123abcd&limit=10"
curl -s "$BASE/v1/pools/<poolId>/swaps?chainId=31337&deploymentId=d-0123abcd&fromTime=2026-11-25T00:00:00Z&toTime=2026-11-26T00:00:00Z"
curl -s "$BASE/v1/positions?chainId=31337&deploymentId=d-0123abcd&owner=<0x address>"
```

## Security Lab (Gate 6) — RUNBOOK for the Owner

What it is: 11 scenarios (L01-L11) that drive the TradeGuard pool with REAL UniversalRouter / PositionManager
transactions on its OWN Anvil and write one evidence JSON with, per check, `expected` (written in the scenario)
versus `actual` (read from the chain). Every verdict is a **TEST verdict on one local fixture** (mock oracle, one
pool, small liquidity). It is not a safety proof, not an MEV-proof claim, and says nothing about a real oracle or network.

```bash
script/local/p6_lab_run.sh                 # all 11 scenarios (about 10 s after the Foundry artifacts exist)
script/local/p6_lab_run.sh --only L02,L07  # some scenarios
script/local/p6_lab_run.sh --out DIR       # evidence dir (inside the repo only if git-ignored)
```

- Needs `anvil` and `forge` in PATH and built artifacts in `../../out` (`script/ci/staged_build.sh`). No Docker, no database.
- Starts its own Anvil on 127.0.0.1, chain 31337, on the first free port from `P6_LAB_PORT` (default 8945); never reuses or
  kills another node; stops only its own (also on error and Ctrl+C). Dev accounts are node-unlocked: no key, no `.env`.
- **Exit code**: `0` every scenario PASS | `1` at least one FAIL (the table prints `expected …, actual …` for each failed check) |
  `2` the Lab could not run (bad argument, no Anvil, output dir inside the repo and not git-ignored).
- **Evidence**: `out-p6-lab/latest.json` and `evidence-<time>.json` (git-ignored; never commit them). Schema
  `liqsentry.lab.evidence/1`: `meta` (commit, `+uncommitted` if the tree is dirty, command, tools, config, times),
  `summary`, `scenarios[]` with `checks[] {name, expected, actual, ok}`, `measurements`, `receipts` (tx hashes shortened,
  never 64 hex), `limits` and a `disclaimer`. Two runs (even from two separate CLI processes) are equal except `meta` times, rpc port, the command line (its `--out`), tool versions and tx hashes (block numbers and every check are equal).

| ID | What it checks (expected) |
|----|---------------------------|
| L01 | oracle = pool price: sell and buy succeed at 1000 pips (10 bps) |
| L02 | oracle 5% above pool: selling WETH reverts `WorseningSwapBlocked` with the pool and oracle prices; nothing moves; buying is allowed |
| L03 | oracle exactly 3600 s old: swap succeeds; 3601 s: `StaleOraclePrice` (sell and buy) |
| L04 | improving swap beyond M is allowed and pays 1000 pips (ADR-0003) |
| L05 | the router slippage limit still reverts (`V4TooLittleReceived`) through the guarded pool |
| L06 | fee tier by deviation: 0 and 50 bps -> 1000; 51 and ~120 bps -> 3000. The 6000 tier is unreachable while M = 200 |
| L07 | boundary M = 200 bps, both sides: last price within M allowed at 3000; one unit more blocked |
| L08 | stale oracle or deviation blocks swaps but LP collect / decrease / burn still succeed |
| L09 | TH-024: a same-direction front-run moves the victim to 3000; the back-run (improving) pays 1000 |
| L10 | TH-049: one allowed improving swap crosses the oracle and ends beyond M on the other side (accepted limit) |
| L11 | ADV-P4-02b: pushing the pool past M blocks sellers until an improving buy restores it; the push costs the attacker on this fixture |

L09-L11 document KNOWN LIMITS of the guard. Numbers printed there come from this fixture only; the numbers cited in
`limits` (ADV-P4-02b/02c, ~19 bps) are quoted from earlier Owner-reviewed records and are NOT re-measured by the Lab.
Not covered: several swaps in one UniversalRouter transaction (R2-L1/L2), a real oracle, real liquidity, sepolia.

## Database (schema `indexer`)

- Facts are append-only. Same key + same content is a silent no-op; same key + different content
  raises SQLSTATE `LQ001`; UPDATE/DELETE on facts (and any change of a block other than `canonical`)
  raises `LQ002`, and so does TRUNCATE of any append-only table, for the owner too (0013, FB-1 B1-05).
- The checkpoint (`indexed_height`, `indexed_hash`, `dataset_revision`) moves only through
  `cas_checkpoint(...)`, which returns false when the caller's expected values are stale. Since 0013 (FB-1 B1-02) it also
  refuses: the same revision moving down or sideways (`LQ004`), a stored block that is not canonical (`LQ005`), a namespace
  that is not active (`LQ006`). The writer may INSERT only `sync_state(ns)` (B1-03): a new row starts with no checkpoint.
- `audit_log` (0013, B1-04, owner-only, append-only): a `canonical` flip that its own transaction does not explain (no
  `reorg_log` row / checkpoint move in that transaction) and any departure from `RESYNC_REQUIRED`, with `db_user` and time.
  The worker's reorg flow writes none, so a row there means someone or something else changed the data. Read it as the owner:
  `SELECT * FROM indexer.audit_log ORDER BY id`.
- **Known limits.** These guards hold against the writer and API roles and against mistakes, NOT against the table owner or
  a superuser: either can `SET session_replication_role = replica`, `ALTER TABLE ... DISABLE TRIGGER` or drop a trigger
  (a test keeps this limit visible). Run migrations with a dedicated owner role and keep the superuser out of daily use.
  A writer that also touches `sync_state` in the same transaction can revive (FALSE -> TRUE) a block at or below the
  checkpoint without an audit row; that adds nothing to what it may already INSERT.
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

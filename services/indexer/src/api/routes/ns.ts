/**
 * The served namespace, the one door every route uses to read a read-model view (FB4-N1, after R2-04).
 *
 * One database may hold several chains: one ACTIVE namespace per chain id, and the v_* views show every active namespace. The API
 * serves exactly one (db.ts SYNC_SQL picks it by chain id), and the same pool id, PositionManager / oracle address, token id or even
 * tx hash can exist on another chain. So a route never names a view directly: it asks `nsScope(...).rel('v_swaps')`, which is the
 * view already restricted to the served namespace, `(SELECT * FROM indexer.v_swaps WHERE ns = $n::bigint)`. The ns condition and
 * the FROM / JOIN are one string, so a query cannot keep the view and lose the filter. The ns value is a bind parameter.
 *
 * test/db/api-ns-guard.pg.ts scans every SQL string of src/api and fails when a view or table that has an `ns` column
 * (read from information_schema, so a view added later is covered too) is read outside this helper without an ns condition.
 */

/** the statement's bind-parameter list (common.ts Params): add() returns the placeholder text */
export type ParamSink = { add: (v: unknown, cast?: string) => string };

/** a read-model view of the `indexer` schema (the API role can read only these) */
const VIEW = /^v_[a-z_]+$/;

export type NsScope = {
  /** `(SELECT * FROM indexer.<view> WHERE ns = <served ns>)`: give it an alias after the call */
  rel: (view: string) => string;
  /** a JOIN on the PositionManager of the served namespace, matched on `<alias>.<addrCol>` (the R2-04 rule) */
  pmJoin: (alias: string, addrCol: string) => string;
};

export function nsScope(ns: number | string, p: ParamSink): NsScope {
  const id = String(ns);
  if (!/^[0-9]+$/.test(id)) throw new Error('namespace id must be a non-negative integer');
  let placeholder: string | null = null;
  const nsParam = (): string => (placeholder ??= p.add(id, '::bigint'));
  const rel = (view: string): string => {
    if (!VIEW.test(view)) throw new Error(`not a read-model view: ${view}`);
    return `(SELECT * FROM indexer.${view} WHERE ns = ${nsParam()})`;
  };
  return {
    rel,
    pmJoin: (alias, addrCol) => `JOIN ${rel('v_indexed_contracts')} ic ON ic.role = 'position_manager' AND ic.address = ${alias}.${addrCol}`,
  };
}

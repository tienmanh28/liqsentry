/** What the API would see: a content digest of every read-model view (namespace id left out), via api_reader. */
import type { Client } from 'pg';

export const VIEWS = ['v_blocks', 'v_logs', 'v_tx_meta', 'v_pool_inits', 'v_swaps', 'v_liquidity_changes', 'v_donations', 'v_position_mirrors', 'v_nft_transfers', 'v_oracle_rounds'];

export async function viewDigest(reader: Client): Promise<Record<string, { n: number; d: string }>> {
  const out: Record<string, { n: number; d: string }> = {};
  for (const v of VIEWS) {
    const r = (await reader.query(`SELECT count(*)::int AS n, md5(coalesce(string_agg((to_jsonb(x) - 'ns')::text, '|' ORDER BY (to_jsonb(x) - 'ns')::text), '')) AS d FROM indexer.${v} x`)).rows[0] as { n: number; d: string };
    out[v] = r;
  }
  return out;
}

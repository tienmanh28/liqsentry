-- P6 G5: the read-model views the read-only API needs on top of G2's per-event views (0006/0010).
--   salt_to_token_id(): the ModifyLiquidity/ModifyPosition salt IS the PositionManager tokenId as bytes32 (token-id.ts is the TypeScript twin)
--   v_positions: one row per tokenId (liquidity from PositionManager-sent ModifyLiquidity only; owner from the latest Transfer)
--   v_volume:    gross swap amounts per pool and UTC day (no USD, no TVL, no fee/APY)
--   v_activity:  one row per canonical event of any kind, with the actors the address lookup needs
-- Same rules as every view: security_barrier, active namespace, canonical blocks. api_reader gets SELECT on the views and
-- EXECUTE on salt_to_token_id() only (a view checks EXECUTE of the functions it calls against the CALLER, not the view owner;
-- the function is pure: it reads no table). cas_checkpoint() and retire_namespace() stay writer-only.

CREATE FUNCTION salt_to_token_id(p_salt hash32) RETURNS u256
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog, indexer, pg_temp AS $$
DECLARE
  acc numeric := 0;
BEGIN
  FOR i IN 0..7 LOOP
    acc := acc * 4294967296 + (('x' || substr(p_salt, 3 + 8 * i, 8))::bit(32)::bigint)::numeric;
  END LOOP;
  RETURN acc;
END $$;
REVOKE ALL ON FUNCTION salt_to_token_id(hash32) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION salt_to_token_id(hash32) TO api_reader;

CREATE VIEW v_positions WITH (security_barrier = true) AS
WITH liq AS (
  SELECT c.ns, salt_to_token_id(c.salt) AS token_id, c.pool_id, c.tick_lower, c.tick_upper,
         sum(c.liquidity_delta) AS liquidity, max(c.height) AS last_height
    FROM v_liquidity_changes c
    JOIN v_indexed_contracts ic ON ic.ns = c.ns AND ic.role = 'position_manager' AND ic.address = c.event_sender
   GROUP BY c.ns, salt_to_token_id(c.salt), c.pool_id, c.tick_lower, c.tick_upper
), own AS (
  SELECT DISTINCT ON (t.ns, t.token_id) t.ns, t.token_id, t.to_addr AS owner, t.height AS owner_height
    FROM v_nft_transfers t
    JOIN v_indexed_contracts ic ON ic.ns = t.ns AND ic.role = 'position_manager' AND ic.address = t.emitter
   ORDER BY t.ns, t.token_id, t.height DESC, t.tx_index DESC, t.log_index DESC
)
SELECT COALESCE(l.ns, o.ns) AS ns, COALESCE(l.token_id, o.token_id) AS token_id,
       l.pool_id, l.tick_lower, l.tick_upper, l.liquidity,
       o.owner, COALESCE(o.owner = '0x0000000000000000000000000000000000000000', FALSE) AS burned,
       GREATEST(l.last_height, o.owner_height) AS last_height
  FROM liq l FULL JOIN own o ON o.ns = l.ns AND o.token_id = l.token_id;

CREATE VIEW v_volume WITH (security_barrier = true) AS
SELECT s.ns, s.pool_id, s.block_time - s.block_time % 86400 AS day_start,
       count(*) AS swap_count, sum(abs(s.amount0)) AS volume0, sum(abs(s.amount1)) AS volume1, max(s.height) AS last_height
  FROM v_swaps s
 GROUP BY s.ns, s.pool_id, s.block_time - s.block_time % 86400;

CREATE VIEW v_activity WITH (security_barrier = true) AS
SELECT x.*, m.from_addr AS tx_from FROM (
  SELECT ns, block_hash, log_index, height, tx_index, block_time, tx_hash, 'initialize'::text AS kind, pool_id,
         NULL::addr AS event_sender, NULL::addr AS locker, NULL::numeric AS token_id, NULL::addr AS from_addr, NULL::addr AS to_addr,
         NULL::numeric AS amount0, NULL::numeric AS amount1, NULL::numeric AS liquidity_delta
    FROM v_pool_inits
  UNION ALL
  SELECT ns, block_hash, log_index, height, tx_index, block_time, tx_hash, 'swap', pool_id,
         event_sender, NULL, NULL, NULL, NULL, amount0, amount1, NULL
    FROM v_swaps
  UNION ALL
  SELECT c.ns, c.block_hash, c.log_index, c.height, c.tx_index, c.block_time, c.tx_hash, 'modify_liquidity', c.pool_id,
         c.event_sender, NULL, CASE WHEN ic.address IS NOT NULL THEN salt_to_token_id(c.salt) END, NULL, NULL, NULL, NULL, c.liquidity_delta
    FROM v_liquidity_changes c
    LEFT JOIN v_indexed_contracts ic ON ic.ns = c.ns AND ic.role = 'position_manager' AND ic.address = c.event_sender
  UNION ALL
  SELECT ns, block_hash, log_index, height, tx_index, block_time, tx_hash, 'modify_position', pool_id,
         NULL, locker, salt_to_token_id(salt), NULL, NULL, NULL, NULL, liquidity_delta
    FROM v_position_mirrors
  UNION ALL
  SELECT ns, block_hash, log_index, height, tx_index, block_time, tx_hash, 'transfer', NULL,
         NULL, NULL, token_id, from_addr, to_addr, NULL, NULL, NULL
    FROM v_nft_transfers
  UNION ALL
  SELECT ns, block_hash, log_index, height, tx_index, block_time, tx_hash, 'donate', pool_id,
         event_sender, NULL, NULL, NULL, NULL, amount0, amount1, NULL
    FROM v_donations
) x
LEFT JOIN v_tx_meta m ON m.ns = x.ns AND m.tx_hash = x.tx_hash;

GRANT SELECT ON v_positions, v_volume, v_activity TO api_reader;

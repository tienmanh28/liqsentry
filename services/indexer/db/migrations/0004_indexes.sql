-- Indexes follow the read paths of the API routes (keyset order: height DESC, tx_index DESC, log_index DESC).
-- Primary keys already serve /v1/sync (sync_state.ns), occurrence lookups and the CAS.

CREATE INDEX blocks_by_height ON blocks (ns, height);                                   -- reorg walk, orphans included

-- GET /v1/tx/:txHash
CREATE INDEX raw_logs_by_tx ON raw_logs (ns, tx_hash);
-- GET /v1/pools/:poolId/guard (latest oracle round of the pool's oracle)
CREATE INDEX raw_logs_by_emitter ON raw_logs (ns, emitter, height DESC, tx_index DESC, log_index DESC);

-- GET /v1/pools, /v1/pools/:poolId
CREATE INDEX pool_inits_by_pool ON pool_inits (ns, pool_id);
-- GET /v1/pools/:poolId/swaps, /v1/activity (eventSender)
CREATE INDEX swaps_by_pool ON swaps (ns, pool_id, height DESC, tx_index DESC, log_index DESC);
CREATE INDEX swaps_by_sender ON swaps (ns, sender, height DESC, tx_index DESC, log_index DESC);
-- GET /v1/pools/:poolId/liquidity, /v1/positions/:tokenId (+history), /v1/activity
CREATE INDEX liquidity_changes_by_pool ON liquidity_changes (ns, pool_id, height DESC, tx_index DESC, log_index DESC);
CREATE INDEX liquidity_changes_by_salt ON liquidity_changes (ns, salt, height, tx_index, log_index);
CREATE INDEX liquidity_changes_by_sender ON liquidity_changes (ns, sender, height DESC, tx_index DESC, log_index DESC);
CREATE INDEX position_mirrors_by_pool ON position_mirrors (ns, pool_id, height DESC, tx_index DESC, log_index DESC);
CREATE INDEX position_mirrors_by_salt ON position_mirrors (ns, salt, height, tx_index, log_index);
CREATE INDEX donations_by_pool ON donations (ns, pool_id, height DESC, tx_index DESC, log_index DESC);
-- GET /v1/positions?owner=, /v1/positions/:tokenId/history, ownerAtEvent
CREATE INDEX nft_transfers_by_token ON nft_transfers (ns, token_id, height, tx_index, log_index);
CREATE INDEX nft_transfers_by_to ON nft_transfers (ns, to_addr, height DESC, tx_index DESC, log_index DESC);
CREATE INDEX nft_transfers_by_from ON nft_transfers (ns, from_addr, height DESC, tx_index DESC, log_index DESC);
-- GET /v1/activity (txFrom)
CREATE INDEX tx_meta_by_from ON tx_meta (ns, from_addr);

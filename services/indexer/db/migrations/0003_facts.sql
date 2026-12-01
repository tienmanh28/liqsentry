-- Decoded fact tables, one per indexed event. Append-only (0005). Each row is tied to its raw log by a
-- composite foreign key that also pins height, tx_index and the event kind, so a fact can never
-- describe a different block/tx than its log, nor a log of another event type.

-- PoolManager Initialize
CREATE TABLE pool_inits (
  ns         BIGINT  NOT NULL,
  block_hash hash32  NOT NULL,
  log_index  INTEGER NOT NULL,
  height     BIGINT  NOT NULL,
  tx_index   INTEGER NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'initialize' CHECK (kind = 'initialize'),
  pool_id        hash32 NOT NULL,
  currency0      addr   NOT NULL,
  currency1      addr   NOT NULL,
  fee            uint24 NOT NULL,
  tick_spacing   int24  NOT NULL,
  hooks          addr   NOT NULL,
  sqrt_price_x96 u160   NOT NULL,
  tick           int24  NOT NULL,
  PRIMARY KEY (ns, block_hash, log_index),
  FOREIGN KEY (ns, block_hash, log_index, height, tx_index, kind)
    REFERENCES raw_logs (ns, block_hash, log_index, height, tx_index, decoded_kind)
);

-- PoolManager Swap
CREATE TABLE swaps (
  ns         BIGINT  NOT NULL,
  block_hash hash32  NOT NULL,
  log_index  INTEGER NOT NULL,
  height     BIGINT  NOT NULL,
  tx_index   INTEGER NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'swap' CHECK (kind = 'swap'),
  pool_id        hash32 NOT NULL,
  sender         addr   NOT NULL,   -- the router that called PoolManager.swap, NOT the trader
  amount0        i128   NOT NULL,   -- caller-delta sign (raw token units)
  amount1        i128   NOT NULL,
  sqrt_price_x96 u160   NOT NULL,
  liquidity      u128   NOT NULL,
  tick           int24  NOT NULL,
  fee            uint24 NOT NULL,    -- total swap fee in pips (LP fee + protocol fee)
  PRIMARY KEY (ns, block_hash, log_index),
  FOREIGN KEY (ns, block_hash, log_index, height, tx_index, kind)
    REFERENCES raw_logs (ns, block_hash, log_index, height, tx_index, decoded_kind)
);

-- PoolManager ModifyLiquidity
CREATE TABLE liquidity_changes (
  ns         BIGINT  NOT NULL,
  block_hash hash32  NOT NULL,
  log_index  INTEGER NOT NULL,
  height     BIGINT  NOT NULL,
  tx_index   INTEGER NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'modify_liquidity' CHECK (kind = 'modify_liquidity'),
  pool_id         hash32 NOT NULL,
  sender          addr   NOT NULL,  -- PositionManager for NFT positions
  tick_lower      int24  NOT NULL,
  tick_upper      int24  NOT NULL,
  liquidity_delta i256   NOT NULL,  -- authoritative delta of L
  salt            hash32 NOT NULL,   -- tokenId (as bytes32) when sender is the PositionManager
  PRIMARY KEY (ns, block_hash, log_index),
  FOREIGN KEY (ns, block_hash, log_index, height, tx_index, kind)
    REFERENCES raw_logs (ns, block_hash, log_index, height, tx_index, decoded_kind)
);

-- PoolManager Donate (not volume, not LP fees)
CREATE TABLE donations (
  ns         BIGINT  NOT NULL,
  block_hash hash32  NOT NULL,
  log_index  INTEGER NOT NULL,
  height     BIGINT  NOT NULL,
  tx_index   INTEGER NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'donate' CHECK (kind = 'donate'),
  pool_id hash32 NOT NULL,
  sender  addr   NOT NULL,
  amount0 u256   NOT NULL,
  amount1 u256   NOT NULL,
  PRIMARY KEY (ns, block_hash, log_index),
  FOREIGN KEY (ns, block_hash, log_index, height, tx_index, kind)
    REFERENCES raw_logs (ns, block_hash, log_index, height, tx_index, decoded_kind)
);

-- PositionManager ModifyPosition
CREATE TABLE position_mirrors (
  ns         BIGINT  NOT NULL,
  block_hash hash32  NOT NULL,
  log_index  INTEGER NOT NULL,
  height     BIGINT  NOT NULL,
  tx_index   INTEGER NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'modify_position' CHECK (kind = 'modify_position'),
  pool_id         hash32 NOT NULL,  -- topic1 of PositionManager.ModifyPosition is the PoolId, NOT the tokenId
  sender          addr   NOT NULL,  -- the locker that called unlock
  tick_lower      int24  NOT NULL,
  tick_upper      int24  NOT NULL,
  liquidity_delta i256   NOT NULL,  -- mirror of the core event: enrichment only, never summed with liquidity_changes
  salt            hash32 NOT NULL,   -- tokenId (as bytes32)
  PRIMARY KEY (ns, block_hash, log_index),
  FOREIGN KEY (ns, block_hash, log_index, height, tx_index, kind)
    REFERENCES raw_logs (ns, block_hash, log_index, height, tx_index, decoded_kind)
);

-- PositionManager ERC-721 Transfer
CREATE TABLE nft_transfers (
  ns         BIGINT  NOT NULL,
  block_hash hash32  NOT NULL,
  log_index  INTEGER NOT NULL,
  height     BIGINT  NOT NULL,
  tx_index   INTEGER NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'transfer' CHECK (kind = 'transfer'),
  from_addr addr NOT NULL,           -- topic1
  to_addr   addr NOT NULL,           -- topic2
  token_id  u256 NOT NULL,            -- topic3 (ERC-721 id); mint: from = zero address, burn: to = zero address
  PRIMARY KEY (ns, block_hash, log_index),
  FOREIGN KEY (ns, block_hash, log_index, height, tx_index, kind)
    REFERENCES raw_logs (ns, block_hash, log_index, height, tx_index, decoded_kind)
);

-- MockPriceOracleAdapter RoundSet (Anvil only)
CREATE TABLE oracle_rounds (
  ns         BIGINT  NOT NULL,
  block_hash hash32  NOT NULL,
  log_index  INTEGER NOT NULL,
  height     BIGINT  NOT NULL,
  tx_index   INTEGER NOT NULL,
  kind       TEXT    NOT NULL DEFAULT 'round_set' CHECK (kind = 'round_set'),
  answer     i256  NOT NULL,
  decimals   uint8 NOT NULL,
  updated_at u256  NOT NULL,
  PRIMARY KEY (ns, block_hash, log_index),
  FOREIGN KEY (ns, block_hash, log_index, height, tx_index, kind)
    REFERENCES raw_logs (ns, block_hash, log_index, height, tx_index, decoded_kind)
);

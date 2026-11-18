/**
 * Messages for the TradeGuard hook / oracle custom errors (P5 Phase 2, Gate 3). One key per EXACT
 * error name of src/tradeguard/** (`guard.err.<Name>`); the UI looks them up by the decoded name, so a
 * missing key is a type error. Plain words, same meaning in both languages, no softening: a blocked
 * swap is called blocked. Expert mode adds the name, selector, arguments and raw data.
 */
export const GUARD_ERROR_STRINGS = {
  'guard.err.title': { vi: 'Lý do revert', en: 'Revert reason' },
  'guard.err.unknown': {
    vi: 'Giao dịch bị revert với một lỗi không nhận diện được (selector {selector}). Không suy ra được lý do; dữ liệu thô ở bên dưới.',
    en: 'The call reverted with an unrecognised error (selector {selector}). The reason cannot be inferred; the raw data is below.',
  },
  // LiqSentryHook
  'guard.err.NotPoolManager': { vi: 'Hook chỉ nhận lời gọi từ PoolManager.', en: 'The hook only accepts calls from the PoolManager.' },
  'guard.err.HookNotImplemented': { vi: 'Hook không hỗ trợ thao tác này.', en: 'The hook does not support this action.' },
  'guard.err.UnsupportedPool': {
    vi: 'Hook không phục vụ pool này (PoolKey khác pool hook được cấu hình).',
    en: 'The hook does not serve this pool (the PoolKey differs from the one it was configured for).',
  },
  'guard.err.WorseningSwapBlocked': {
    vi: 'Bị chặn: giá pool đã lệch khỏi giá oracle quá ngưỡng M và swap này làm lệch thêm.',
    en: 'Blocked: the pool price is already beyond the limit M from the oracle price and this swap widens the gap.',
  },
  'guard.err.InvalidHookConfig': { vi: 'Cấu hình hook không hợp lệ.', en: 'The hook configuration is invalid.' },
  'guard.err.OracleOrientationMismatch': {
    vi: 'Oracle báo giá cho cặp token khác với cặp của pool, nên hook không dùng được.',
    en: 'The oracle prices a different token pair than the pool, so the hook cannot use it.',
  },
  // PriceMath / DeviationMath
  'guard.err.PriceDomainUnsupported': {
    vi: 'Bị chặn: giá pool nằm ngoài miền giá hook tính được.',
    en: 'Blocked: the pool price is outside the range the hook can compute.',
  },
  'guard.err.OracleAnswerOutOfDomain': {
    vi: 'Bị chặn (fail-closed): giá oracle nằm ngoài miền giá hợp lệ.',
    en: 'Blocked (fail-closed): the oracle price is outside the valid range.',
  },
  'guard.err.DecimalsUnsupported': {
    vi: 'Bị chặn (fail-closed): số chữ số thập phân không được hỗ trợ.',
    en: 'Blocked (fail-closed): the number of decimals is not supported.',
  },
  'guard.err.PriceOutOfDomain': {
    vi: 'Bị chặn: giá pool hoặc giá oracle nằm ngoài miền so sánh được.',
    en: 'Blocked: the pool price or the oracle price is outside the comparable range.',
  },
  // MockPriceOracleAdapter
  'guard.err.InvalidOracleConfig': { vi: 'Cấu hình oracle không hợp lệ.', en: 'The oracle configuration is invalid.' },
  'guard.err.InvalidMaxAge': {
    vi: 'Bị chặn (fail-closed): maxAge bằng 0, oracle từ chối trả giá.',
    en: 'Blocked (fail-closed): maxAge is 0, so the oracle refuses to return a price.',
  },
  'guard.err.NotUpdater': { vi: 'Chỉ tài khoản updater của oracle được ghi giá.', en: 'Only the oracle updater account may write a price.' },
  'guard.err.BadOraclePrice': {
    vi: 'Bị chặn (fail-closed): oracle trả giá bằng 0 hoặc âm.',
    en: 'Blocked (fail-closed): the oracle returned a zero or negative price.',
  },
  'guard.err.NoOracleTimestamp': {
    vi: 'Bị chặn (fail-closed): oracle không có thời điểm cập nhật.',
    en: 'Blocked (fail-closed): the oracle has no update time.',
  },
  'guard.err.FutureOracleTimestamp': {
    vi: 'Bị chặn (fail-closed): thời điểm cập nhật của oracle nằm ở tương lai.',
    en: 'Blocked (fail-closed): the oracle update time is in the future.',
  },
  'guard.err.StaleOraclePrice': {
    vi: 'Bị chặn (fail-closed): giá oracle quá cũ (cũ hơn maxAge).',
    en: 'Blocked (fail-closed): the oracle price is too old (older than maxAge).',
  },
  'guard.err.OracleDecimalsMismatch': {
    vi: 'Bị chặn (fail-closed): oracle báo số chữ số thập phân khác cấu hình.',
    en: 'Blocked (fail-closed): the oracle reports different decimals than configured.',
  },
  'guard.err.OraclePriceOverflow': {
    vi: 'Bị chặn (fail-closed): giá oracle quá lớn, nằm ngoài miền tính được.',
    en: 'Blocked (fail-closed): the oracle price is too large to compute with.',
  },
} as const;

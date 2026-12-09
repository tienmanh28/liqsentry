import type { NetworkName } from '../config/network.ts';

/**
 * TradeGuard panel strings (P5 Phase 2, Gates 2–3). Facts with source and block; the verdict is the
 * V4Quoter simulation, the deviation is a display estimate. No claim that a pool or trade is safe:
 * the hook checks BEFORE a swap only. Same rules as strings.ts: `vi` keeps the meaning of `en`,
 * identical {placeholders}.
 */
export const GUARD_STRINGS = {
  'guard.title': { vi: 'Kiểm tra trước swap (TradeGuard)', en: 'Pre-swap check (TradeGuard)' },
  'guard.none': {
    vi: 'Pool này không gắn TradeGuard: không có kiểm tra oracle hay độ lệch giá trước swap.',
    en: 'This pool has no TradeGuard: no oracle or price-deviation check runs before a swap.',
  },
  'guard.loading': { vi: 'Đang đọc dữ liệu TradeGuard…', en: 'Reading TradeGuard data…' },
  'guard.waitDeployment': { vi: 'Chờ xác minh deployment trước khi đọc TradeGuard.', en: 'Waiting for the deployment check before reading TradeGuard.' },
  'guard.readError': { vi: 'Không đọc được dữ liệu TradeGuard: {error}', en: 'Could not read TradeGuard data: {error}' },
  'guard.atBlock': { vi: 'Tất cả số liệu đọc tại block {block}.', en: 'All values read at block {block}.' },
  'guard.oracle': { vi: 'Giá oracle (Oracle price)', en: 'Oracle price' },
  'guard.oracle.value': { vi: '{price} {quote}/WETH · cập nhật {age} giây trước', en: '{price} {quote}/WETH · updated {age} s ago' },
  'guard.oracle.err': { vi: 'không đọc được ({name})', en: 'unreadable ({name})' },
  // The price source is per NETWORK (P7-6c-3): pick the key with guardOracleSourceKey(NETWORK.name), never a fixed key.
  'guard.src.oracle': { vi: 'nguồn: oracle.latestPrice18 (oracle mock của bản thử nghiệm)', en: 'source: oracle.latestPrice18 (mock oracle of this test deployment)' },
  'guard.src.oracle.sepolia': {
    vi: 'nguồn: oracle.latestPrice18 (ChainlinkOracleAdapter đọc feed Chainlink ETH/USD trên Sepolia, một testnet; guard giả định 1 MockUSDC = 1 USD)',
    en: 'source: oracle.latestPrice18 (ChainlinkOracleAdapter reading the Chainlink ETH/USD feed on Sepolia, a testnet; the guard assumes 1 MockUSDC = 1 USD)',
  },
  'guard.spot': { vi: 'Giá pool (Spot price)', en: 'Pool spot price' },
  'guard.spot.value': { vi: '{price} {quote}/WETH', en: '{price} {quote}/WETH' },
  'guard.src.spot': { vi: 'nguồn: StateView.getSlot0', en: 'source: StateView.getSlot0' },
  'guard.dev': { vi: 'Độ lệch (Deviation)', en: 'Deviation' },
  'guard.dev.value': { vi: '≈ {bps} bps · ngưỡng M = {max} bps · ước tính hiển thị', en: '≈ {bps} bps · limit M = {max} bps · display estimate' },
  'guard.dev.none': { vi: 'không tính được (thiếu giá oracle) · ngưỡng M = {max} bps', en: 'not computable (no oracle price) · limit M = {max} bps' },
  'guard.dev.note': {
    vi: 'Độ lệch là ước tính hiển thị, không dùng để quyết định. Quyết định là kết quả mô phỏng bên dưới.',
    en: 'The deviation is a display estimate and is not used to decide. The decision is the simulation result below.',
  },
  'guard.dir': { vi: 'Chiều swap (Direction)', en: 'Swap direction' },
  'guard.dir.sell': { vi: 'bán WETH: giá pool giảm', en: 'sells WETH: pool price goes down' },
  'guard.dir.buy': { vi: 'mua WETH: giá pool tăng', en: 'buys WETH: pool price goes up' },
  'guard.dir.improving': { vi: 'kéo giá pool về phía oracle (improving, ước tính)', en: 'moves the pool price toward the oracle (improving, estimate)' },
  'guard.dir.worsening': { vi: 'đẩy giá pool ra xa oracle (worsening, ước tính)', en: 'moves the pool price away from the oracle (worsening, estimate)' },
  'guard.dir.unknown': { vi: 'chưa rõ improving hay worsening (thiếu giá oracle)', en: 'improving or worsening is unknown (no oracle price)' },
  'guard.fee': { vi: 'Phí LP do hook đặt (Fee)', en: 'LP fee set by the hook' },
  'guard.fee.value': { vi: '{bps} bps · nguồn: hook.beforeSwap (eth_call)', en: '{bps} bps · source: hook.beforeSwap (eth_call)' },
  'guard.fee.unreadable': { vi: 'không đọc được', en: 'unreadable' },
  'guard.verdict': { vi: 'Kết quả mô phỏng (Verdict)', en: 'Simulation verdict' },
  'guard.verdict.ALLOWED': { vi: 'được phép', en: 'allowed' },
  'guard.verdict.BLOCKED': { vi: 'bị chặn', en: 'blocked' },
  'guard.verdict.ORACLE_FAIL_CLOSED': { vi: 'oracle lỗi nên chặn (fail-closed)', en: 'oracle error, so blocked (fail-closed)' },
  'guard.verdict.OTHER_REVERT': { vi: 'mô phỏng thất bại vì lý do khác', en: 'simulation failed for another reason' },
  'guard.verdict.NO_AMOUNT': { vi: 'nhập số lượng để mô phỏng', en: 'enter an amount to simulate' },
  'guard.verdict.src': {
    vi: 'nguồn: V4Quoter eth_call của đúng swap này tại block {block}',
    en: 'source: V4Quoter eth_call of this exact swap at block {block}',
  },
  'guard.easy.ALLOWED': {
    vi: 'Ở block này hook cho swap này đi qua. Giá có thể đổi trước khi giao dịch của bạn vào block, khi đó kết quả có thể khác.',
    en: 'At this block the hook lets this swap through. The price can change before your transaction is included, and then the result can differ.',
  },
  'guard.easy.BLOCKED': {
    vi: 'Hook sẽ chặn swap này: giá pool đã lệch khỏi giá oracle quá ngưỡng M và swap này làm lệch thêm. Swap theo chiều ngược lại có thể vẫn được phép.',
    en: 'The hook will block this swap: the pool price is already beyond the limit M from the oracle and this swap widens the gap. A swap in the other direction may still be allowed.',
  },
  'guard.easy.ORACLE_FAIL_CLOSED': {
    vi: 'Giá oracle đang lỗi hoặc quá cũ, nên hook chặn mọi swap trong pool này cho tới khi oracle có giá hợp lệ. Rút thanh khoản và thu phí không bị chặn.',
    en: 'The oracle price is broken or too old, so the hook blocks every swap in this pool until the oracle has a valid price. Withdrawing liquidity and collecting fees are not blocked.',
  },
  'guard.easy.OTHER_REVERT': {
    vi: 'Mô phỏng thất bại vì một lý do không thuộc kiểm tra giá của TradeGuard. Xem chi tiết lỗi bên dưới.',
    en: 'The simulation failed for a reason outside the TradeGuard price check. See the error details below.',
  },
  'guard.easy.NO_AMOUNT': {
    vi: 'Nhập số lượng để biết hook có cho đúng swap này đi qua hay không.',
    en: 'Enter an amount to see whether the hook lets this exact swap through.',
  },
  'guard.limits.easy': {
    vi: 'Giới hạn: hook chỉ kiểm tra TRƯỚC swap. Giá sau swap có thể vượt qua giá oracle; nhiều swap trong một giao dịch được kiểm riêng từng swap; người khác có thể chen swap cùng chiều trước và sau bạn (sandwich cùng chiều) mà hook không chặn. Mô phỏng không bảo đảm giao dịch thật cho cùng kết quả.',
    en: 'Limits: the hook checks BEFORE a swap only. The price after the swap can overshoot the oracle price; several swaps in one transaction are checked one by one; someone can place same-direction swaps before and after yours (a same-direction sandwich) and the hook does not stop that. A simulation does not guarantee the real transaction has the same result.',
  },
  'guard.limits': {
    vi: 'Giới hạn: hook chỉ kiểm tra TRƯỚC swap. Giá sau swap có thể vượt qua giá oracle (overshoot); nhiều swap trong một giao dịch được kiểm riêng từng swap; sandwich cùng chiều vẫn có thể xảy ra (TH-049, TH-024). Mô phỏng không bảo đảm giao dịch thật cho cùng kết quả.',
    en: 'Limits: the hook checks BEFORE a swap only. The price after the swap can overshoot the oracle price; several swaps in one transaction are checked one by one; a same-direction sandwich can still happen (TH-049, TH-024). A simulation does not guarantee the real transaction has the same result.',
  },
} as const;

/** The TradeGuard price-source line for this build: the local build reads a mock oracle, the Sepolia build the Chainlink ETH/USD feed (testnet). */
export const guardOracleSourceKey = (network: NetworkName): 'guard.src.oracle' | 'guard.src.oracle.sepolia' =>
  network === 'sepolia' ? 'guard.src.oracle.sepolia' : 'guard.src.oracle';

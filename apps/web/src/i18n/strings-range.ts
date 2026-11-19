/**
 * Custom range strings (P5 L1). Same rules as strings.ts: `vi` keeps the meaning of `en`, no
 * stronger claims, identical {placeholders}. Errors and warnings have ONE key used by both modes.
 */
export const RANGE_STRINGS = {
  'range.custom': { vi: 'Tùy chỉnh', en: 'Custom' },
  'range.custom.help.easy': {
    vi: 'Nhập giá thấp và giá cao bạn muốn (giá {unit}). Ứng dụng đổi sang tick, làm tròn ra ngoài về bội của {spacing} tick để khoảng thật luôn bao trọn khoảng bạn nhập, rồi hiện cả hai.',
    en: 'Enter the low and high price you want ({unit}). The app converts them to ticks and rounds outward to a multiple of {spacing} so the real range always covers the one you typed, then shows both.',
  },
  'range.custom.help.expert': {
    vi: 'Nhập trực tiếp tickLower và tickUpper; cả hai phải là bội của tickSpacing = {spacing}.',
    en: 'Enter tickLower and tickUpper directly; both must be multiples of tickSpacing = {spacing}.',
  },
  'range.in.priceLow': { vi: 'Giá thấp ({unit})', en: 'Low price ({unit})' },
  'range.in.priceHigh': { vi: 'Giá cao ({unit})', en: 'High price ({unit})' },
  'range.in.tickLower': { vi: 'tickLower', en: 'tickLower' },
  'range.in.tickUpper': { vi: 'tickUpper', en: 'tickUpper' },
  'range.shown.typed': { vi: 'Bạn nhập', en: 'You entered' },
  'range.shown.used': { vi: 'Khoảng thực dùng (sau làm tròn)', en: 'Range used (after rounding)' },
  'range.shown.value': { vi: 'tick {lower} → {upper} · giá ≈ {pl} – {pu} {unit}', en: 'ticks {lower} → {upper} · price ≈ {pl} – {pu} {unit}' },
  'range.shown.typedValue': { vi: 'tick ≈ {lower} → {upper} · giá {pl} – {pu} {unit}', en: 'ticks ≈ {lower} → {upper} · price {pl} – {pu} {unit}' },
  'range.shown.rounded': { vi: 'Đã làm tròn ra ngoài về bội của {spacing} tick.', en: 'Rounded outward to a multiple of {spacing} ticks.' },
  'range.shown.exact': { vi: 'Không cần làm tròn.', en: 'No rounding needed.' },

  'range.err.EMPTY': { vi: 'Nhập cả hai giá trị của khoảng.', en: 'Enter both ends of the range.' },
  'range.err.NOT_INTEGER': { vi: 'Tick phải là số nguyên (có thể âm), không có dấu thập phân.', en: 'A tick must be a whole number (it may be negative), with no decimals.' },
  'range.err.PRICE_INVALID': { vi: 'Giá phải là số lớn hơn 0 (ví dụ 1850 hoặc 0.5).', en: 'A price must be a number greater than 0 (for example 1850 or 0.5).' },
  'range.err.NOT_ALIGNED': { vi: 'Tick phải là bội của tickSpacing = {spacing}.', en: 'A tick must be a multiple of tickSpacing = {spacing}.' },
  'range.err.LOWER_GE_UPPER': { vi: 'Giá thấp / tickLower phải nhỏ hơn giá cao / tickUpper.', en: 'The low price / tickLower must be below the high price / tickUpper.' },
  'range.err.OUT_OF_BOUNDS': { vi: 'Ngoài miền cho phép: tick phải nằm trong [{min}, {max}] (đã căn theo tickSpacing {spacing}).', en: 'Out of bounds: ticks must be within [{min}, {max}] (aligned to tickSpacing {spacing}).' },

  'range.warn.OUT_OF_RANGE_BELOW': {
    vi: 'Khoảng này nằm trên giá hiện tại: vị thế chỉ giữ một loại token và chưa kiếm phí cho tới khi giá đi lên vào khoảng.',
    en: 'This range is above the current price: the position holds only one token and earns no fees until the price moves up into it.',
  },
  'range.warn.OUT_OF_RANGE_ABOVE': {
    vi: 'Khoảng này nằm dưới giá hiện tại: vị thế chỉ giữ một loại token và chưa kiếm phí cho tới khi giá đi xuống vào khoảng.',
    en: 'This range is below the current price: the position holds only one token and earns no fees until the price moves down into it.',
  },
  'range.warn.NARROW': {
    vi: 'Khoảng rất hẹp (dưới 3 tickSpacing): giá dễ thoát ra khỏi khoảng nên vị thế dễ ngừng kiếm phí; rủi ro cao hơn.',
    en: 'Very narrow range (under 3 tickSpacing): the price leaves it easily so the position can stop earning fees quickly; higher risk.',
  },
  'range.warn.FULL_RANGE': {
    vi: 'Khoảng toàn dải: gần như luôn trong khoảng nhưng vốn rất loãng nên phí kiếm được trên mỗi đồng vốn thấp.',
    en: 'Full-range position: almost always in range but the capital is spread very thin, so fees per unit of capital are low.',
  },
  'range.warn.easy.OUT_OF_RANGE_BELOW': { vi: 'Nói đơn giản: giá hiện tại đang thấp hơn khoảng bạn chọn, nên bạn chưa được chia phí.', en: 'In plain words: the current price is below your chosen range, so you are not earning fees yet.' },
  'range.warn.easy.OUT_OF_RANGE_ABOVE': { vi: 'Nói đơn giản: giá hiện tại đang cao hơn khoảng bạn chọn, nên bạn chưa được chia phí.', en: 'In plain words: the current price is above your chosen range, so you are not earning fees yet.' },
  'range.warn.easy.NARROW': { vi: 'Nói đơn giản: khoảng quá chật, chỉ cần giá nhích nhẹ là bạn ngừng được chia phí.', en: 'In plain words: the range is tight; a small price move is enough to stop you earning fees.' },
  'range.warn.easy.FULL_RANGE': { vi: 'Nói đơn giản: bạn phủ mọi mức giá, nên hầu như luôn được chia phí nhưng mỗi đồng vốn kiếm được rất ít.', en: 'In plain words: you cover every price, so you almost always earn fees but each unit of capital earns very little.' },

  // ---- LP action previews (increase / decrease / collect / burn)
  'lp.prev.title.increase': { vi: 'Xem trước giao dịch thêm thanh khoản', en: 'Preview the add-liquidity transaction' },
  'lp.prev.title.decrease': { vi: 'Xem trước giao dịch rút thanh khoản', en: 'Preview the remove-liquidity transaction' },
  'lp.prev.title.collect': { vi: 'Xem trước giao dịch nhận phí', en: 'Preview the collect-fees transaction' },
  'lp.prev.title.burn': { vi: 'Xem trước giao dịch rút hết & đóng NFT', en: 'Preview the withdraw-all & burn transaction' },
  'lp.prev.burnWarn': {
    vi: 'Không hoàn tác được: LP NFT bị đốt vĩnh viễn. Toàn bộ thanh khoản được rút về ví (không ít hơn mức tối thiểu bên dưới), muốn có lại vị thế phải mở vị thế mới.',
    en: 'Cannot be undone: the LP NFT is burned permanently. All liquidity is withdrawn to your wallet (never below the minimum shown), and to have the position again you must open a new one.',
  },
  'lp.prev.exit': {
    vi: 'Thao tác này không bị oracle hay TradeGuard chặn, kể cả khi oracle lỗi hoặc giá lệch quá ngưỡng.',
    en: 'This action is not blocked by the oracle or TradeGuard, even when the oracle is broken or the price deviates beyond the threshold.',
  },
  'lp.prev.invalid': { vi: 'Nhập số lượng / phần trăm hợp lệ để xem trước.', en: 'Enter a valid amount / percentage to see a preview.' },
  'lp.prev.summary.max': {
    vi: 'Bạn gửi thêm tối đa {a0} {s0} và {a1} {s1} vào vị thế này (slippage {slip}%); giao dịch hết hạn sau {minutes} phút kể từ lúc bấm.',
    en: 'You add at most {a0} {s0} and {a1} {s1} to this position (slippage {slip}%); the transaction expires {minutes} minutes after you press the button.',
  },
  'lp.prev.summary.min': {
    vi: 'Bạn nhận về ví tối thiểu {a0} {s0} và {a1} {s1} (slippage {slip}%); giao dịch hết hạn sau {minutes} phút kể từ lúc bấm.',
    en: 'You receive at least {a0} {s0} and {a1} {s1} in your wallet (slippage {slip}%); the transaction expires {minutes} minutes after you press the button.',
  },
  'lp.prev.summary.none': {
    vi: 'Phí đã tích lũy được chuyển về ví; thanh khoản của vị thế không đổi. Giao dịch hết hạn sau {minutes} phút kể từ lúc bấm.',
    en: 'Accrued fees are sent to your wallet; the position liquidity is unchanged. The transaction expires {minutes} minutes after you press the button.',
  },
  'lp.prev.raw.min': { vi: 'Lượng {symbol} tối thiểu (amount{n}Min, base units)', en: 'amount{n}Min ({symbol}, base units)' },
} as const;

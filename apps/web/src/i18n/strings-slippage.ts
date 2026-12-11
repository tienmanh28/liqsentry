/** Slippage strings for Liquidity (P5 L3) and Swap (R-08). One key per message, used by both display modes. */
export const SLIPPAGE_STRINGS = {
  'lp.slip.label': { vi: 'Mức trượt giá cho phép khi thêm/rút thanh khoản (Slippage), %', en: 'Slippage tolerance for adding / removing liquidity (%)' },
  'lp.slip.help': {
    vi: 'Mặc định 0,5%; 0,05%–5%. Đặt mức gửi tối đa (mở, thêm) và nhận tối thiểu (rút, đốt).',
    en: 'Default 0.5%; 0.05%–5%. Sets the most you send (mint, add) and the least you get back (remove, burn).',
  },
  'lp.slip.reset': { vi: 'Đặt lại 0,5%', en: 'Reset to 0.5%' },
  'lp.slip.warn': {
    vi: 'Slippage trên 1%: giao dịch dễ thực thi ở mức giá xấu hơn dự kiến.',
    en: 'Slippage above 1%: the transaction can execute at a worse price than expected.',
  },
  'lp.slip.err.FORMAT': { vi: 'Nhập slippage dạng phần trăm, ví dụ 0.5 (tối đa 2 chữ số thập phân).', en: 'Enter slippage as a percent, for example 0.5 (at most 2 decimals).' },
  'lp.slip.err.TOO_LOW': { vi: 'Slippage tối thiểu là 0,05%.', en: 'Minimum slippage is 0.05%.' },
  'lp.slip.err.TOO_HIGH': { vi: 'Slippage trên 5% bị từ chối.', en: 'Slippage above 5% is refused.' },
  'lp.slip.blocked': { vi: 'Sửa slippage để thêm/rút thanh khoản hoặc mở vị thế. Nhận phí (collect) không dùng slippage nên vẫn bấm được.', en: 'Fix the slippage to mint, add or remove liquidity. Collect uses no slippage, so it stays available.' },
  'swap.slip.help': {
    vi: 'Mặc định 0,5%; 0,1%–5%, không nhận 0. Đặt mức nhận tối thiểu (bán) hoặc trả tối đa (mua).',
    en: 'Default 0.5%; 0.1%–5%, never 0. Sets the least you receive (exact input) or the most you pay (exact output).',
  },
  'swap.slip.err.TOO_LOW': { vi: 'Slippage tối thiểu là 0,1% (không cho phép 0).', en: 'Minimum slippage is 0.1% (0 is not allowed).' },
  'swap.slip.blocked': { vi: 'Sửa slippage để lấy báo giá và swap.', en: 'Fix the slippage to get a quote and swap.' },
} as const;

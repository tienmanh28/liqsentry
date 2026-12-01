/** Slippage strings for Liquidity (P5 L3) and Swap (R-08). One key per message, used by both display modes. */
export const SLIPPAGE_STRINGS = {
  'lp.slip.label': { vi: 'Mức trượt giá cho phép khi thêm/rút thanh khoản (Slippage), %', en: 'Slippage tolerance for adding / removing liquidity (%)' },
  'lp.slip.help': {
    vi: 'Mặc định 0,5%. Cho phép từ 0,05% đến 5%. Áp vào lượng token tối đa bạn gửi (mở vị thế, thêm thanh khoản) và lượng tối thiểu bạn nhận (rút, đốt).',
    en: 'Default 0.5%. Allowed 0.05% to 5%. It sets the most you may send (mint, add liquidity) and the least you accept back (remove, burn).',
  },
  'lp.slip.reset': { vi: 'Đặt lại 0,5%', en: 'Reset to 0.5%' },
  'lp.slip.warn': {
    vi: 'Slippage trên 1%: giao dịch dễ khớp ở mức giá xấu hơn dự kiến.',
    en: 'Slippage above 1%: the transaction can fill at a worse price than expected.',
  },
  'lp.slip.err.FORMAT': { vi: 'Nhập slippage dạng phần trăm, ví dụ 0.5 (tối đa 2 chữ số thập phân).', en: 'Enter slippage as a percent, for example 0.5 (at most 2 decimals).' },
  'lp.slip.err.TOO_LOW': { vi: 'Slippage tối thiểu là 0,05%.', en: 'Minimum slippage is 0.05%.' },
  'lp.slip.err.TOO_HIGH': { vi: 'Slippage trên 5% bị từ chối.', en: 'Slippage above 5% is refused.' },
  'lp.slip.blocked': { vi: 'Sửa slippage để thêm/rút thanh khoản hoặc mở vị thế. Nhận phí (collect) không dùng slippage nên vẫn bấm được.', en: 'Fix the slippage to mint, add or remove liquidity. Collect uses no slippage, so it stays available.' },
  'swap.slip.help': {
    vi: 'Mặc định 0,5%. Cho phép từ 0,1% đến 5%; không cho phép 0. Áp vào lượng tối thiểu bạn nhận (bán cố định) hoặc lượng tối đa bạn trả (mua cố định) so với báo giá.',
    en: 'Default 0.5%. Allowed 0.1% to 5%; 0 is not allowed. It sets the least you accept (exact input) or the most you pay (exact output) compared with the quote.',
  },
  'swap.slip.err.TOO_LOW': { vi: 'Slippage tối thiểu là 0,1% (không cho phép 0).', en: 'Minimum slippage is 0.1% (0 is not allowed).' },
  'swap.slip.blocked': { vi: 'Sửa slippage để lấy báo giá và swap.', en: 'Fix the slippage to get a quote and swap.' },
  'lp.slip.send': { vi: 'Gửi tối đa theo slippage {pct}%', en: 'Send at most, with slippage {pct}%' },
} as const;

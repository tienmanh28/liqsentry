/**
 * Liquidity page strings (Master Spec §3.M, FR-009..011). Same rules as strings.ts: `vi` keeps the
 * meaning of `en`, no stronger claims, identical {placeholders}.
 */
export const LIQUIDITY_STRINGS = {
  'lp.title': { vi: 'Vị thế thanh khoản (LP)', en: 'Liquidity positions (LP)' },
  'lp.txTitle': { vi: 'Giao dịch', en: 'Transaction' },
  'lp.txIdle': { vi: 'Chưa có thao tác nào đang chạy.', en: 'No operation in progress.' },
  'lp.refresh': { vi: 'Tải lại', en: 'Refresh' },
  'lp.noWallet': { vi: 'Kết nối ví để xem các LP NFT mà ví đang giữ.', en: 'Connect a wallet to see the LP NFTs it owns.' },
  'lp.scanning': { vi: 'Đang quét sự kiện của PositionManager…', en: 'Scanning PositionManager events…' },
  'lp.loadFailed': { vi: 'không tải được vị thế', en: 'could not load positions' },
  'lp.coverage': {
    vi: 'Quyền sở hữu lấy từ sự kiện ERC-721 trong các block {from}–{to}, mỗi NFT được xác nhận lại bằng ownerOf tại block {block}.',
    en: 'Ownership from ERC-721 events in blocks {from}–{to}, each confirmed with ownerOf at block {block}.',
  },
  'lp.skipped': {
    vi: 'Bỏ qua {n} vị thế thuộc pool không được hỗ trợ (ví dụ pool ETH gốc). Các vị thế khác vẫn hiện bên dưới.',
    en: 'Skipped {n} position(s) in pools that are not supported (e.g. native ETH pools). The other positions are still shown below.',
  },
  'lp.coverage.complete': { vi: 'Quét từ block deployment: đầy đủ cho chain này.', en: 'Scan starts at the deployment block: complete for this chain.' },
  'lp.coverage.incomplete': { vi: 'Quét CHƯA ĐẦY ĐỦ: NFT ngoài khoảng block đã quét sẽ bị thiếu.', en: 'INCOMPLETE scan: NFTs outside the scanned range would be missing.' },
  'lp.empty': { vi: 'Bạn chưa có vị thế thanh khoản nào.', en: 'You have no liquidity position yet.' },
  'lp.empty.easy': {
    vi: 'Dùng khung “Mở vị thế mới” để gửi hai token vào một pool trong khoảng giá bạn chọn. Bạn nhận một LP NFT đại diện cho vị thế; sau này dùng NFT đó để nhận phí hoặc rút thanh khoản.',
    en: 'Use “Open a new position” to deposit two tokens into a pool within a price range you choose. You receive an LP NFT that represents the position; use it later to collect fees or remove liquidity.',
  },
  'lp.empty.expert': { vi: 'Không có LP NFT nào thuộc tài khoản này trong phạm vi quét ở trên.', en: 'No LP NFT owned by this account within the scan coverage above.' },
  'lp.exitNote': {
    vi: 'Rút thanh khoản và nhận phí không bị TradeGuard hay oracle chặn: hook chỉ kiểm tra swap (beforeSwap). Các thao tác này vẫn có thể thất bại vì lý do khác, ví dụ mức tối thiểu (slippage), hết hạn (deadline) hoặc hợp đồng subscriber.',
    en: 'Removing liquidity and collecting fees are not blocked by TradeGuard or the oracle: the hook only checks swaps (beforeSwap). These actions can still fail for other reasons, e.g. minimum amounts (slippage), the deadline or a subscriber contract.',
  },

  // ---- one position
  'lp.pos.owner': { vi: 'Chủ sở hữu (ERC-721)', en: 'Owner (ERC-721)' },
  'lp.pos.you': { vi: 'bạn', en: 'you' },
  'lp.pos.liquidity.easy': { vi: 'Liquidity (đơn vị nội bộ của pool)', en: 'Liquidity (pool-internal units)' },
  'lp.pos.liquidity.expert': { vi: 'Liquidity', en: 'Liquidity' },
  'lp.pos.price': { vi: 'Giá hiện tại ({quote} cho 1 {base})', en: 'Current price ({quote} per {base})' },
  'lp.pos.principal': { vi: 'Đang góp tại block này (ước tính)', en: 'Principal at this block (est.)' },
  'lp.pos.fees': { vi: 'Phí chưa nhận (tại block)', en: 'Uncollected fees (at block)' },
  'lp.pos.approved': { vi: 'Địa chỉ được approve', en: 'Approved address' },
  'lp.pos.none': { vi: 'không có', en: 'none' },
  'lp.pos.readAt': {
    vi: 'Đọc tại block {block}. Số liệu là những gì một giao dịch gửi ngay lúc này sẽ thấy, không phải lời hứa; trước mỗi thao tác ứng dụng đọc lại dữ liệu từ chain.',
    en: 'Read at block {block}. Amounts are what an immediate transaction would see, not a promise; the context is re-read from chain before every action.',
  },
  'lp.pos.flagsNote': { vi: 'Giải thích các tín hiệu này ở trang Rủi ro & Hoạt động.', en: 'These signals are explained on the Risk & Activity page.' },
  'lp.raw.tickLower': { vi: 'Tick dưới (tickLower)', en: 'tickLower' },
  'lp.raw.tickUpper': { vi: 'Tick trên (tickUpper)', en: 'tickUpper' },
  'lp.raw.owner': { vi: 'Chủ sở hữu (owner)', en: 'owner' },
  'lp.raw.approved': { vi: 'Địa chỉ được approve (approved)', en: 'approved' },
  'lp.raw.liquidity': { vi: 'Thanh khoản (liquidity)', en: 'liquidity' },
  'lp.raw.tick': { vi: 'tick hiện tại (current tick)', en: 'current tick' },
  'lp.raw.poolId': { vi: 'poolId', en: 'poolId' },

  // ---- range status and bar
  'range.title.IN_RANGE': { vi: 'Trong khoảng giá', en: 'In range' },
  'range.title.BELOW_RANGE': { vi: 'Dưới khoảng giá', en: 'Below range' },
  'range.title.ABOVE_RANGE': { vi: 'Trên khoảng giá', en: 'Above range' },
  'range.title.CLOSED': { vi: 'Đã đóng', en: 'Closed' },
  'range.title.UNKNOWN': { vi: 'Không xác định', en: 'Unknown' },
  'range.body.IN_RANGE': {
    vi: 'Giá hiện tại nằm trong khoảng giá của bạn: vị thế đang hoạt động và nhận phí swap.',
    en: 'The current price is inside your range: the position is active and earns swap fees.',
  },
  'range.body.BELOW_RANGE': {
    vi: 'Giá đang thấp hơn khoảng giá của bạn: vị thế hiện chỉ giữ token thứ nhất và không nhận phí cho tới khi giá quay lại. Bản thân điều này không phải khoản lỗ.',
    en: 'The price is under your range: the position currently holds only the first token and earns no fees until the price returns. This is not a loss by itself.',
  },
  'range.body.ABOVE_RANGE': {
    vi: 'Giá đang cao hơn khoảng giá của bạn: vị thế hiện chỉ giữ token thứ hai và không nhận phí cho tới khi giá quay lại. Bản thân điều này không phải khoản lỗ.',
    en: 'The price is over your range: the position currently holds only the second token and earns no fees until the price returns. This is not a loss by itself.',
  },
  'range.body.CLOSED': { vi: 'NFT này không còn thanh khoản. Có thể đốt (burn) để đóng hẳn.', en: 'No liquidity is left in this NFT. It can be burned to close it completely.' },
  'range.body.UNKNOWN': { vi: 'Không xác định được trạng thái pool (pool chưa được khởi tạo).', en: 'The pool state could not be determined (pool not initialized).' },
  'range.side.inside': { vi: 'nằm trong khoảng', en: 'inside the range' },
  'range.side.below': { vi: 'thấp hơn khoảng', en: 'below the range' },
  'range.side.above': { vi: 'cao hơn khoảng', en: 'above the range' },
  'range.bar.aria': {
    vi: 'Khoảng giá ≈ {lower} – {upper} {unit}; giá hiện tại ≈ {current}, {side}',
    en: 'Price range ≈ {lower} – {upper} {unit}; current price ≈ {current}, {side}',
  },
  'range.bar.now': { vi: 'Giá hiện tại ≈ {current} ({side})', en: 'Current price ≈ {current} ({side})' },
  'range.bar.easy': {
    vi: 'Thanh ngang là trục giá. Đoạn tô màu là khoảng giá của vị thế, vạch dọc là giá hiện tại. Vạch nằm trong đoạn tô thì thanh khoản đang được dùng và nhận phí; nằm ngoài thì tạm thời không nhận phí. Giá ở đây là gần đúng, tính từ tick.',
    en: 'The bar is a price axis. The shaded part is the position’s price range, the vertical line is the current price. Inside the shaded part the liquidity is used and earns fees; outside it earns nothing for now. Prices here are approximate, derived from ticks.',
  },

  // ---- position actions
  'lp.act.collect': { vi: 'Nhận phí', en: 'Collect fees' },
  'lp.act.decrease': { vi: 'Rút thanh khoản', en: 'Remove liquidity' },
  'lp.act.increase': { vi: 'Thêm thanh khoản', en: 'Add liquidity' },
  'lp.act.burn': { vi: 'Rút hết & đóng NFT', en: 'Withdraw all & burn' },
  'lp.act.burnEmpty': { vi: 'Đốt NFT (burn)', en: 'Burn NFT' },
  'lp.act.pct': { vi: 'Phần trăm muốn rút', en: 'Percent to remove' },
  'lp.act.addTo': { vi: 'Thêm tối đa {symbol}', en: 'Add up to {symbol}' },
  'lp.act.help': {
    vi: 'Nhận phí: chuyển phí đã tích lũy về ví, không đụng tới thanh khoản. Rút thanh khoản: lấy lại một phần (%) token đã góp. Thêm thanh khoản: góp thêm vào cùng khoảng giá. Rút hết & đóng NFT: rút toàn bộ rồi đốt LP NFT.',
    en: 'Collect fees: sends accrued fees to your wallet without touching liquidity. Remove liquidity: takes back a share (%) of your deposit. Add liquidity: deposits more into the same range. Withdraw all & burn: removes everything, then burns the LP NFT.',
  },
  'lp.op.collect': { vi: 'Nhận phí #{id}', en: 'Collect fees #{id}' },
  'lp.op.decrease': { vi: 'Rút {pct}% vị thế #{id}', en: 'Decrease #{id} by {pct}%' },
  'lp.op.increase': { vi: 'Thêm thanh khoản #{id}', en: 'Increase #{id}' },
  'lp.op.burn': { vi: 'Rút hết & đóng #{id}', en: 'Burn #{id}' },
  'lp.op.mint': { vi: 'Mở vị thế {pool} ({preset})', en: 'Mint {pool} ({preset})' },

  // ---- mint form
  'mint.title': { vi: 'Mở vị thế mới', en: 'Open a new position' },
  'mint.range': { vi: 'Khoảng giá (Range)', en: 'Range' },
  'mint.rangeHelp': {
    vi: 'Khoảng giá đặt quanh giá hiện tại. Khoảng hẹp dùng vốn tập trung hơn nhưng giá dễ ra khỏi khoảng (khi đó vị thế tạm không nhận phí); khoảng rộng thì ngược lại.',
    en: 'The range is centred on the current price. A narrow range concentrates your capital but the price leaves it more easily (then the position earns no fees for now); a wide range is the opposite.',
  },
  'mint.max': { vi: 'Tối đa {symbol} muốn gửi', en: 'Max {symbol}' },
  'mint.note': {
    vi: 'Liquidity là mức lớn nhất mà ngân sách của bạn cho phép quanh giá hiện tại; hợp đồng có thể lấy thêm tới +{slip}% (slippage) so với lượng gửi đã tính. NFT được mint về tài khoản đang kết nối.',
    en: 'Liquidity is the largest amount your budgets allow around the current price; the contract may pull up to +{slip}% slippage above the computed deposit. The NFT is minted to your connected account.',
  },
  'mint.submit': { vi: 'Xem lại & mở vị thế', en: 'Review & mint' },
  'mint.submit.confirmDrift': { vi: 'Đồng ý số mới & mở vị thế', en: 'Accept new amounts & mint' },
  'mint.drift.title': { vi: 'Số token tối đa đã đổi', en: 'The maximum amounts changed' },
  'mint.drift.body': {
    vi: 'Giá trong pool vừa thay đổi, nên lượng tối đa cần gửi khác với bản xem trước: trước {old0} {t0} + {old1} {t1}, nay {new0} {t0} + {new1} {t1}. Chưa gửi gì tới ví. Nếu đồng ý với số mới, bấm lại nút bên dưới.',
    en: 'The pool price just moved, so the most you must send differs from the preview: before {old0} {t0} + {old1} {t1}, now {new0} {t0} + {new1} {t1}. Nothing was sent to your wallet. If you accept the new amounts, press the button below again.',
  },
  'mint.drift.raw': {
    vi: 'Tối đa (đơn vị nhỏ nhất): trước {raw_old0} / {raw_old1}, nay {raw_new0} / {raw_new1}; ngưỡng so sánh = slippage {slip}%.',
    en: 'Maxima (smallest units): before {raw_old0} / {raw_old1}, now {raw_new0} / {raw_new1}; comparison threshold = slippage {slip}%.',
  },
  'lp.drift.title.max': { vi: 'Số token tối đa đã đổi', en: 'The maximum amounts changed' },
  'lp.drift.title.min': { vi: 'Số token tối thiểu bạn nhận đã đổi', en: 'The minimum amounts you receive changed' },
  'lp.drift.body': {
    vi: 'Giá trong pool vừa thay đổi, nên số trong giao dịch khác với bản xem trước: trước {old0} {t0} + {old1} {t1}, nay {new0} {t0} + {new1} {t1}. Chưa gửi gì tới ví. Nếu đồng ý với số mới, bấm lại nút.',
    en: 'The pool price just moved, so the amounts in the transaction differ from the preview: before {old0} {t0} + {old1} {t1}, now {new0} {t0} + {new1} {t1}. Nothing was sent to your wallet. If you accept the new amounts, press the button again.',
  },
  'lp.drift.raw': {
    vi: 'Đơn vị nhỏ nhất: trước {raw_old0} / {raw_old1}, nay {raw_new0} / {raw_new1}; ngưỡng so sánh = slippage {slip}%.',
    en: 'Smallest units: before {raw_old0} / {raw_old1}, now {raw_new0} / {raw_new1}; comparison threshold = slippage {slip}%.',
  },
  'lp.act.confirmDrift': { vi: 'Đồng ý số mới & gửi', en: 'Accept new amounts & send' },
  'mint.summary': {
    vi: 'Bạn gửi tối đa {max0} {t0} và {max1} {t1} (slippage {slip}%) vào khoảng giá ≈ {lower} – {upper} {unit} (giá hiện tại ≈ {current}). Bạn nhận 1 LP NFT; giao dịch hết hạn sau {minutes} phút kể từ lúc bấm.',
    en: 'You deposit at most {max0} {t0} and {max1} {t1} (slippage {slip}%) into the price range ≈ {lower} – {upper} {unit} (current price ≈ {current}). You receive 1 LP NFT; the transaction expires {minutes} minutes after you press the button.',
  },
  'mint.step2': { vi: 'Mint: tạo vị thế và nhận LP NFT', en: 'Mint: create the position and receive the LP NFT' },
  'mint.steps.why': {
    vi: 'Approval đi qua Permit2: bạn cho Permit2 dùng đúng số token cần, rồi Permit2 cấp cho PositionManager hạn mức đó trong 10 phút. Nếu quyền đã đủ, bước 1 được bỏ qua.',
    en: 'Approvals go through Permit2: you let Permit2 use exactly the tokens needed, then Permit2 grants PositionManager that allowance for 10 minutes. If permissions already suffice, step 1 is skipped.',
  },
  'mint.preview.hint': { vi: 'Nhập ít nhất một số lượng hợp lệ để xem trước.', en: 'Enter at least one valid amount to see a preview.' },
  'mint.preview.loading': { vi: 'Đang dựng bản xem trước…', en: 'Building the preview…' },
  'mint.raw.spender': { vi: 'spender (PositionManager, qua Permit2)', en: 'spender (PositionManager, via Permit2)' },
  'mint.raw.max': { vi: 'Lượng {symbol} tối đa (amount{n}Max, base units)', en: 'amount{n}Max ({symbol}, base units)' },
  'mint.raw.note': {
    vi: 'Bản xem trước dựng bằng đúng hàm planMint; khi bấm, giao dịch được dựng lại theo block mới nhất (deadline và lượng token có thể khác nếu đã có block mới).',
    en: 'Preview built with the same planMint; on submit the plan is rebuilt at the latest block (deadline and amounts differ if new blocks were mined).',
  },
} as const;

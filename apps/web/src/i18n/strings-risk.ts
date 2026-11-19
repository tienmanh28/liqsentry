/**
 * Risk & Activity page strings (Master Spec §3.M). Signals are facts with source and block, never
 * proof of an attack, and there is no aggregate score: the copy must not suggest a rating.
 * Same rules as strings.ts: `vi` keeps the meaning of `en`, identical {placeholders}.
 */
export const RISK_STRINGS = {
  'risk.title': { vi: 'Tín hiệu rủi ro (Risk signals)', en: 'Risk signals' },
  'risk.intro': {
    vi: 'Dữ kiện đọc từ chain và SDK, kèm nguồn và block. Chúng mô tả điều một địa chỉ CÓ THỂ làm hoặc dữ liệu nào còn thiếu — không phải bằng chứng tấn công, cũng không phải bảo đảm ở mức hợp đồng. Cố ý không có điểm tổng hợp.',
    en: 'Facts read from the chain and the SDK, with their source and block. They describe what an address CAN do or what data is missing — not proof of an attack, and not a contract-level guarantee. There is deliberately no aggregate score.',
  },
  'risk.easyIntro': {
    vi: 'Mỗi thẻ là một dữ kiện đã kiểm tra được, kèm lời giải thích và việc bạn có thể làm. Ứng dụng không chấm điểm và không kết luận ví của bạn ổn hay không.',
    en: 'Each card is a checked fact, with an explanation and what you can do. The app gives no score and does not conclude whether your wallet is fine.',
  },
  'risk.empty': { vi: 'Chưa có tín hiệu nào.', en: 'No signal yet.' },
  'risk.empty.help': {
    vi: 'Mở trang Thanh khoản hoặc lấy báo giá swap để ứng dụng đánh giá. Không có tín hiệu không có nghĩa là không có rủi ro.',
    en: 'Open the Liquidity tab or get a swap quote to evaluate. No signal does not mean no risk.',
  },
  'risk.severity.HIGH': { vi: 'Mức: cao', en: 'Severity: high' },
  'risk.severity.WARNING': { vi: 'Mức: cảnh báo', en: 'Severity: warning' },
  'risk.severity.INFO': { vi: 'Mức: thông tin', en: 'Severity: info' },
  'risk.scope': { vi: 'Áp dụng cho', en: 'Applies to' },
  'risk.scope.position': { vi: 'vị thế LP NFT #{id}', en: 'LP position (NFT) #{id}' },
  'risk.scope.quote': { vi: 'báo giá swap hiện tại', en: 'the current swap quote' },
  'risk.kv.source': { vi: 'Nguồn', en: 'Source' },
  'risk.kv.block': { vi: 'Block', en: 'Block' },
  'risk.kv.confidence': { vi: 'Độ tin cậy dữ liệu (confidence)', en: 'Confidence' },
  'risk.kv.condition': { vi: 'Điều kiện (condition)', en: 'Condition' },
  'risk.kv.raw': { vi: 'Dữ kiện gốc từ SDK (tiếng Anh)', en: 'SDK data' },
  'risk.kv.action': { vi: 'Gợi ý (action)', en: 'Suggested action' },
  'risk.kv.reporter': { vi: 'Trang báo', en: 'Reported by' },
  'risk.whatToDo': { vi: 'Bạn có thể làm gì', en: 'What you can do' },
  'risk.conf.exact': { vi: 'exact — đọc trực tiếp từ hợp đồng tại block này', en: 'exact — read from the contract at this block' },
  'risk.conf.derived': { vi: 'derived — tính từ các giá trị đọc trực tiếp', en: 'derived — computed from exact reads' },
  'risk.conf.partial': { vi: 'partial — phụ thuộc phạm vi quét sự kiện', en: 'partial — depends on the event-scan coverage' },

  'risk.name.OUT_OF_RANGE': { vi: 'Vị thế nằm ngoài khoảng giá', en: 'Position out of range' },
  'risk.name.BROAD_OPERATOR_APPROVAL': { vi: 'Một địa chỉ khác quản lý được TẤT CẢ LP NFT của bạn', en: 'Operator controls all your LP NFTs' },
  'risk.name.TOKEN_APPROVAL_ACTIVE': { vi: 'Một địa chỉ khác quản lý được LP NFT này', en: 'Another address can manage this LP NFT' },
  'risk.name.POSITION_CONTEXT_STALE': { vi: 'Dữ liệu vị thế đã cũ', en: 'Position data is stale' },
  'risk.name.QUOTE_STALE': { vi: 'Báo giá swap đã cũ', en: 'Swap quote is stale' },
  'risk.name.RECIPIENT_REQUIRES_CONFIRMATION': { vi: 'Tiền được gửi tới người nhận khác', en: 'Funds go to a different recipient' },
  'risk.name.UNKNOWN_OPERATOR_HISTORY': { vi: 'Không rõ lịch sử cấp quyền operator', en: 'Operator history unknown' },
  'risk.name.INCOMPLETE_INDEXING': { vi: 'Quét sự kiện chưa đầy đủ', en: 'Event scan incomplete' },
  'risk.name.FEE_ESTIMATE_ONLY': { vi: 'Phí chỉ là ước tính tại một thời điểm', en: 'Fees are a point-in-time estimate' },
  'risk.name.SUBSCRIBER_PRESENT': { vi: 'Vị thế có hợp đồng subscriber', en: 'Position has a subscriber contract' },
  'risk.name.NFT_RETURNED_TO_PREVIOUS_OWNER': { vi: 'NFT đã quay về chủ cũ', en: 'NFT came back to a previous owner' },

  'risk.easy.OUT_OF_RANGE': {
    vi: 'Giá hiện tại nằm ngoài khoảng giá của vị thế, nên vị thế tạm thời không nhận phí swap. Bản thân điều này không phải khoản lỗ.',
    en: 'The current price is outside the position’s range, so it earns no swap fees for now. This is not a loss by itself.',
  },
  'risk.easy.BROAD_OPERATOR_APPROVAL': {
    vi: 'Ví đã cho một địa chỉ (operator) quyền quản lý mọi LP NFT (setApprovalForAll), kể cả NFT quay về ví sau này. Địa chỉ đó có thể rút thanh khoản của các vị thế.',
    en: 'The wallet gave an address (operator) control over every LP NFT (setApprovalForAll), including NFTs that come back later. That address can withdraw the positions.',
  },
  'risk.easy.TOKEN_APPROVAL_ACTIVE': {
    vi: 'LP NFT này đang được approve cho một địa chỉ khác. Địa chỉ đó có thể rút vị thế tới BẤT KỲ người nhận nào.',
    en: 'This LP NFT is approved to another address. That address can withdraw the position to ANY recipient.',
  },
  'risk.easy.POSITION_CONTEXT_STALE': {
    vi: 'Số liệu vị thế được đọc ở một block cũ hơn block hiện tại, nên có thể đã khác.',
    en: 'The position was read at an older block than the current one, so the numbers may have changed.',
  },
  'risk.easy.QUOTE_STALE': {
    vi: 'Báo giá được đọc ở block cũ hoặc đã quá lâu; mức tối thiểu/tối đa cũ có thể không còn bảo vệ bạn.',
    en: 'The quote is from an old block or too old in time; the old minimum/maximum may no longer protect you.',
  },
  'risk.easy.RECIPIENT_REQUIRES_CONFIRMATION': {
    vi: 'Giao dịch sẽ gửi token tới một địa chỉ không phải ví đang kết nối.',
    en: 'The transaction sends tokens to an address that is not the connected wallet.',
  },
  'risk.easy.UNKNOWN_OPERATOR_HISTORY': {
    vi: 'Không đủ lịch sử để liệt kê hết các operator từng được cấp quyền. Thiếu dữ liệu không có nghĩa là không có quyền nào.',
    en: 'There is not enough history to list every operator ever approved. Missing data does not mean there is none.',
  },
  'risk.easy.INCOMPLETE_INDEXING': {
    vi: 'Ứng dụng chưa quét hết các block, nên quyền hoặc NFT ngoài khoảng đã quét có thể bị thiếu.',
    en: 'Not every block has been scanned, so approvals or NFTs outside the scanned range may be missing.',
  },
  'risk.easy.FEE_ESTIMATE_ONLY': {
    vi: 'Số phí chưa nhận được tính từ dữ liệu tại một block; số thực nhận phụ thuộc trạng thái lúc giao dịch thu phí được đưa vào block.',
    en: 'Uncollected fees are computed from one block; the amount actually paid depends on the state when the collect is mined.',
  },
  'risk.easy.SUBSCRIBER_PRESENT': {
    vi: 'Một hợp đồng khác (subscriber) được gọi khi vị thế thay đổi. Nếu hợp đồng đó lỗi (revert), nó có thể chặn thêm/rút thanh khoản, thu phí và đốt NFT.',
    en: 'Another contract (subscriber) is called when the position changes. If it reverts, it can block increase/decrease/collect/burn.',
  },
  'risk.easy.NFT_RETURNED_TO_PREVIOUS_OWNER': {
    vi: 'LP NFT này từng được chuyển đi rồi quay về ví của một chủ trước đó.',
    en: 'This LP NFT was transferred away and came back to a previous owner.',
  },

  'risk.todo.OUT_OF_RANGE': { vi: 'Chờ giá quay lại khoảng, hoặc rút thanh khoản và mở vị thế mới với khoảng giá khác.', en: 'Wait for the price to return, or remove liquidity and open a new position with another range.' },
  'risk.todo.BROAD_OPERATOR_APPROVAL': { vi: 'Nếu không chủ ý cấp quyền này, thu hồi bằng setApprovalForAll(false).', en: 'If you did not intend this, revoke it with setApprovalForAll(false).' },
  'risk.todo.TOKEN_APPROVAL_ACTIVE': { vi: 'Nếu không chủ ý, thu hồi bằng approve(0) cho NFT này.', en: 'If not intended, revoke it with approve(0) for this NFT.' },
  'risk.todo.POSITION_CONTEXT_STALE': { vi: 'Bấm Tải lại ở trang Thanh khoản trước khi quyết định.', en: 'Press Refresh on the Liquidity page before deciding.' },
  'risk.todo.QUOTE_STALE': { vi: 'Lấy báo giá mới trước khi swap.', en: 'Get a new quote before swapping.' },
  'risk.todo.RECIPIENT_REQUIRES_CONFIRMATION': { vi: 'Chỉ tiếp tục nếu bạn chắc chắn địa chỉ người nhận là đúng.', en: 'Only continue if you are sure the recipient is correct.' },
  'risk.todo.UNKNOWN_OPERATOR_HISTORY': { vi: 'Coi “không tìm thấy operator” là CHƯA BIẾT, không phải là không có.', en: 'Treat “no operator found” as unknown, not as none.' },
  'risk.todo.INCOMPLETE_INDEXING': { vi: 'Cần quét rộng hơn trước khi kết luận.', en: 'Extend the scan before drawing conclusions.' },
  'risk.todo.FEE_ESTIMATE_ONLY': { vi: 'Coi số phí là ước tính, không phải số chắc chắn nhận được.', en: 'Treat the fee figure as an estimate, not a promised amount.' },
  'risk.todo.SUBSCRIBER_PRESENT': { vi: 'Chỉ giữ subscriber nếu bạn biết hợp đồng đó; chủ NFT có thể hủy đăng ký (unsubscribe).', en: 'Keep the subscriber only if you know that contract; the owner can unsubscribe.' },
  'risk.todo.NFT_RETURNED_TO_PREVIOUS_OWNER': { vi: 'Kiểm tra các quyền (approve/operator) còn hiệu lực trên NFT này.', en: 'Check which approvals/operators still apply to this NFT.' },

  // ---- activity table
  'act.title': { vi: 'Hoạt động (phiên này)', en: 'Activity (this session)' },
  'act.intro': {
    vi: 'Chỉ liệt kê giao dịch gửi từ phiên trình duyệt này; bản MVP chưa lập chỉ mục toàn bộ lịch sử. Chain {chain}.',
    en: 'Only transactions sent from this browser session are listed. Full history is not indexed by this MVP. Chain {chain}.',
  },
  'act.empty': { vi: 'Chưa có giao dịch nào trong phiên này.', en: 'No transaction yet in this session.' },
  'act.empty.help': {
    vi: 'Khi bạn swap hoặc thao tác thanh khoản, giao dịch sẽ hiện ở đây kèm trạng thái, block và mã giao dịch (tx hash). Yêu cầu bạn từ chối trong ví không được gửi nên không hiện ở đây.',
    en: 'When you swap or manage liquidity, the transaction appears here with its status, block and tx hash. Requests you reject in the wallet are not sent, so they are not listed.',
  },
  'act.col.op': { vi: 'Thao tác', en: 'Operation' },
  'act.col.status': { vi: 'Trạng thái', en: 'Status' },
  'act.col.block': { vi: 'Block', en: 'Block' },
  'act.col.gas': { vi: 'Gas', en: 'Gas' },
  'act.col.hash': { vi: 'Mã giao dịch (tx hash)', en: 'Tx hash' },
  'act.state.CONFIRMED': { vi: 'Thành công — receipt status success', en: 'Succeeded — receipt status success' },
  'act.state.FAILED': { vi: 'Thất bại', en: 'Failed' },
  'act.state.REJECTED': { vi: 'Đã từ chối trong ví', en: 'Rejected in the wallet' },
  'act.state.UNKNOWN': { vi: 'Chưa rõ — kiểm tra hash trước khi thử lại', en: 'Unknown — check the hash before retrying' },
  'act.kind.swapExactInputSingle': { vi: 'Swap (cố định số bán)', en: 'Swap (exact input)' },
  'act.kind.swapExactOutputSingle': { vi: 'Swap (cố định số nhận)', en: 'Swap (exact output)' },
  'act.kind.mintPosition': { vi: 'Mở vị thế LP', en: 'Open LP position' },
  'act.kind.increaseLiquidity': { vi: 'Thêm thanh khoản', en: 'Add liquidity' },
  'act.kind.decreaseLiquidity': { vi: 'Rút thanh khoản', en: 'Remove liquidity' },
  'act.kind.collectFees': { vi: 'Nhận phí', en: 'Collect fees' },
  'act.kind.burnPosition': { vi: 'Đóng vị thế (burn)', en: 'Close position (burn)' },
  'act.kind.erc20Approve': { vi: 'Duyệt token cho Permit2', en: 'Approve token to Permit2' },
  'act.kind.permit2Approve': { vi: 'Cấp hạn mức Permit2', en: 'Permit2 allowance' },
  'act.kind.nftApprove': { vi: 'Approve LP NFT', en: 'Approve LP NFT' },
  'act.kind.nftSetApprovalForAll': { vi: 'Cấp quyền operator cho mọi LP NFT', en: 'Operator approval for all LP NFTs' },
} as const;

/**
 * R-10: risk level and warnings that the SDK attaches to every plan (TransactionPlan.risk / .warnings), shown before
 * the wallet opens. Facts about THIS transaction only; no claim of protection against front-running or MEV.
 */
export const PLAN_RISK_STRINGS = {
  'plan.risk.title.HIGH': { vi: 'Rủi ro CAO: kiểm tra trước khi gửi', en: 'HIGH risk: check before sending' },
  'plan.risk.title.MEDIUM': { vi: 'Cần lưu ý trước khi gửi', en: 'Please note before sending' },
  'plan.risk.title.LOW': { vi: 'Lưu ý về giao dịch', en: 'Notes on this transaction' },
  'plan.risk.body.HIGH': {
    vi: 'Bộ kiểm tra của ứng dụng xếp giao dịch này vào mức rủi ro CAO vì các lý do dưới đây. Nút gửi bị khóa cho tới khi bạn đánh dấu ô xác nhận.',
    en: 'The app’s checks rate this transaction HIGH risk for the reasons below. The send button stays locked until you tick the confirmation box.',
  },
  'plan.risk.ack': {
    vi: 'Tôi đã đọc các cảnh báo trên và vẫn muốn gửi giao dịch này.',
    en: 'I have read the warnings above and still want to send this transaction.',
  },
  'plan.risk.locked': { vi: 'Đánh dấu ô xác nhận rủi ro để gửi', en: 'Tick the risk confirmation box to send' },
  'plan.risk.level': { vi: 'Mức rủi ro (SDK): {level}', en: 'Risk level (SDK): {level}' },
  'plan.risk.raw': { vi: 'Văn bản gốc của SDK:', en: 'SDK text:' },
  'plan.warn.minOutZero': {
    vi: 'Lượng tối thiểu bạn nhận là 0: giao dịch không có bảo vệ giá, bạn có thể nhận rất ít hoặc không nhận gì.',
    en: 'The minimum you receive is 0: there is no price protection, you may receive very little or nothing.',
  },
  'plan.warn.minZero': {
    vi: 'Cả hai lượng tối thiểu đều là 0: phần vốn rút ra không có bảo vệ trượt giá.',
    en: 'Both minimums are 0: the withdrawn principal has no slippage protection.',
  },
  'plan.warn.feesToCaller': {
    vi: 'Phí tích lũy của vị thế này được trả cho bạn (người gọi), không phải cho chủ vị thế.',
    en: 'The accrued fees of this position are paid to you (the caller), not to the owner.',
  },
  'plan.warn.burn': { vi: 'LP NFT #{id} sẽ bị hủy; không thể hoàn tác.', en: 'LP NFT #{id} is destroyed; this cannot be undone.' },
  'plan.warn.recipientContract': {
    vi: 'Người nhận là một hợp đồng: không thể kiểm chứng trước rằng nó quản lý hoặc trả lại được tài sản.',
    en: 'The recipient is a contract: it cannot be checked in advance that it can manage or return the assets.',
  },
  'plan.warn.foreignRecipient': { vi: 'Tài sản được gửi tới {to}, không phải tới {def}.', en: 'The assets go to {to}, not to {def}.' },
  'plan.warn.unlimitedErc20': { vi: 'Duyệt ERC-20 KHÔNG giới hạn ({reason}).', en: 'UNLIMITED ERC-20 approval ({reason}).' },
  'plan.warn.unlimitedPermit2': { vi: 'Hạn mức Permit2 KHÔNG giới hạn ({reason}).', en: 'UNLIMITED Permit2 allowance ({reason}).' },
  'plan.warn.actingAs': {
    vi: 'Bạn hành động với vai trò {role} của #{id}, vị thế thuộc về {owner}.',
    en: 'You act as {role} of #{id}, a position owned by {owner}.',
  },
  'plan.warn.subscriber': {
    vi: 'Vị thế có subscriber {who}: nếu subscriber revert, thao tác này bị chặn tới khi chủ vị thế hủy đăng ký.',
    en: 'The position has subscriber {who}: if it reverts, this action is blocked until the owner unsubscribes.',
  },
  'plan.warn.slippageZero': {
    vi: 'Slippage 0: giá chỉ cần đổi trước khi giao dịch được đưa vào khối là giao dịch revert.',
    en: 'Slippage 0: any price change before the transaction is mined makes it revert.',
  },
  'plan.warn.quoteZero': { vi: 'Báo giá trả về 0.', en: 'The quote returned 0.' },
  // R2-03: single-token NFT approval (planNftApprove) and setApprovalForAll (planNftOperator)
  'plan.warn.nftApproveControl': {
    vi: '{who} có thể giảm thanh khoản, thu phí và hủy LP NFT #{id}, rồi gửi token tới bất kỳ địa chỉ nào.',
    en: '{who} can decrease, collect and burn LP NFT #{id} and send the tokens to any address.',
  },
  'plan.warn.nftApproveCleared': {
    vi: 'Quyền này tự mất khi NFT được chuyển đi; hãy thu hồi bằng approve(0) sau khi dùng xong.',
    en: 'The grant is cleared when the NFT is transferred; revoke it with approve(0) after use.',
  },
  'plan.warn.operatorAll': {
    vi: '{who} sẽ kiểm soát MỌI LP NFT bạn đang có VÀ sẽ có sau này, kể cả NFT quay lại ví bạn.',
    en: '{who} will control every current AND future LP NFT you own, including NFTs that come back to you later.',
  },
  'plan.warn.operatorSurvives': {
    vi: 'Quyền này vẫn còn sau khi chuyển NFT; hãy tự thu hồi khi dùng xong.',
    en: 'The grant survives transfers; revoke it yourself when done.',
  },
  'plan.warn.operatorReason': { vi: 'Lý do bạn đã nêu: {reason}', en: 'Reason you gave: {reason}' },
} as const;

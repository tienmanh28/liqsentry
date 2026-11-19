import type { RiskFlag, RiskFlagCode } from '../../../../../packages/sdk/src/index.ts';
import type { Lang } from '../../i18n/prefs.ts';

/**
 * Vietnamese condition / action for each SDK risk code (P5 L4), keyed by the code. The SDK text is
 * English and carries data (addresses, ticks, blocks): English keeps the SDK text verbatim, and
 * Vietnamese shows this static meaning next to the verbatim SDK condition (see SignalCard), so no
 * evidence is lost. Same caveats as the SDK: capabilities and data limits, never "an attack
 * happened", never a score. A code that is not in this table shows the SDK text unchanged.
 */
export const RISK_VI: Readonly<Record<RiskFlagCode, { readonly cond: string; readonly action: string }>> = {
  OUT_OF_RANGE: {
    cond: 'Tick hiện tại của pool nằm ngoài khoảng tick của vị thế.',
    action: 'Khi ngoài khoảng, vị thế không nhận phí; bản thân điều này không phải khoản lỗ — có thể cân nhắc đặt lại khoảng giá.',
  },
  BROAD_OPERATOR_APPROVAL: {
    cond: 'Một địa chỉ operator đang được ủy quyền cho toàn bộ LP NFT của chủ sở hữu (isApprovedForAll = true).',
    action: 'Operator đó điều khiển mọi LP NFT của chủ sở hữu, kể cả NFT quay lại sau này; nếu không chủ ý, thu hồi bằng setApprovalForAll(false).',
  },
  TOKEN_APPROVAL_ACTIVE: {
    cond: 'Có một địa chỉ được approve cho LP NFT này (getApproved khác địa chỉ 0).',
    action: 'Địa chỉ đó có thể rút vị thế này về BẤT KỲ người nhận nào; nếu không chủ ý, thu hồi bằng approve(0).',
  },
  POSITION_CONTEXT_STALE: {
    cond: 'Dữ liệu vị thế được đọc ở một block cũ hơn block đầu chuỗi hiện tại.',
    action: 'Đọc lại vị thế trước khi dựng hoặc ký giao dịch.',
  },
  QUOTE_STALE: {
    cond: 'Báo giá swap được lấy từ một block đã cũ.',
    action: 'Lấy báo giá mới trước khi dựng swap; mức tối thiểu/tối đa cũ có thể không còn bảo vệ bạn.',
  },
  RECIPIENT_REQUIRES_CONFIRMATION: {
    cond: 'Tiền hoặc token của giao dịch được gửi tới một người nhận khác chủ ví, hoặc tới một hợp đồng.',
    action: 'Hiện rõ người nhận cho người dùng và yêu cầu xác nhận rõ ràng trước khi ký.',
  },
  UNKNOWN_OPERATOR_HISTORY: {
    cond: 'Danh sách operator chỉ đầy đủ bằng đúng lịch sử sự kiện đã quét (hoặc chưa có chỉ mục): một lần đọc không liệt kê được các ApprovalForAll.',
    action: 'Đồng bộ chỉ mục sự kiện từ block deploy PositionManager; coi “không tìm thấy operator” là chưa biết, không phải là không có.',
  },
  INCOMPLETE_INDEXING: {
    cond: 'Chỉ mục sự kiện chỉ phủ một khoảng block, chưa tính từ block deploy.',
    action: 'Operator được cấp ngoài khoảng đã quét sẽ bị thiếu; hãy mở rộng phạm vi quét.',
  },
  FEE_ESTIMATE_ONLY: {
    cond: 'Phí chưa thu được tính từ fee growth tại block này.',
    action: 'Số phí thực nhận phụ thuộc trạng thái pool lúc giao dịch collect được đưa vào block.',
  },
  SUBSCRIBER_PRESENT: {
    cond: 'Vị thế có một hợp đồng subscriber đang đăng ký.',
    action: 'Subscriber bị revert có thể chặn increase/decrease/collect/burn; chủ sở hữu có thể hủy đăng ký (unsubscribe).',
  },
  NFT_RETURNED_TO_PREVIOUS_OWNER: {
    cond: 'Chủ sở hữu hiện tại từng sở hữu NFT này, đã chuyển đi rồi sở hữu lại.',
    action:
      'Mọi permit CHƯA DÙNG mà chủ sở hữu từng ký có hiệu lực trở lại đến hết deadline, và ApprovalForAll còn hiệu lực cũng áp dụng lại; hãy thu hồi các permit nonce còn lại (revokeNonce) — chữ ký chưa dùng không thể phát hiện trên chuỗi.',
  },
};

/** Codes this table covers (an unknown code from a newer SDK is not in it). */
export const hasRiskVi = (code: string): code is RiskFlagCode => Object.prototype.hasOwnProperty.call(RISK_VI, code);

/**
 * Text for the Expert table. EN, or any code without a translation: the SDK text verbatim.
 * VI + known code: the static Vietnamese meaning (`translated` = true, so the caller also shows the
 * verbatim SDK condition as evidence).
 */
export function riskCondAction(lang: Lang, f: Pick<RiskFlag, 'code' | 'condition' | 'action'>): { cond: string; action: string; translated: boolean } {
  if (lang !== 'vi' || !hasRiskVi(f.code)) return { cond: f.condition, action: f.action, translated: false };
  const v = RISK_VI[f.code];
  return { cond: v.cond, action: v.action, translated: true };
}

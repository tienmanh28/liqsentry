import type { Lang } from './prefs.ts';
import { LIQUIDITY_STRINGS } from './strings-liquidity.ts';
import { RISK_STRINGS } from './strings-risk.ts';
import { RANGE_STRINGS } from './strings-range.ts';
import { SLIPPAGE_STRINGS } from './strings-slippage.ts';
import { FOLD_STRINGS } from './strings-fold.ts';
import { GUARD_STRINGS } from './strings-guard.ts';
import { GUARD_ERROR_STRINGS } from './strings-guard-errors.ts';
import { ACTIVITY_STRINGS } from './strings-activity.ts';
import { LAB_STRINGS } from './strings-lab.ts';
import { PLAN_RISK_STRINGS } from './strings-plan-risk.ts';

/**
 * UI strings. `en` keeps the existing English copy; `vi` must keep the same meaning (no stronger
 * claims: no "an toàn", "chống MEV", "đã audit"). Placeholders: {name}.
 * Keys ending in `.easy` / `.expert` are mode variants of the SAME information; warnings and errors
 * have one key used by both modes (Master Spec §3.M).
 */
export const STRINGS = {
  ...LIQUIDITY_STRINGS,
  ...RISK_STRINGS,
  ...RANGE_STRINGS,
  ...SLIPPAGE_STRINGS,
  ...FOLD_STRINGS,
  ...GUARD_STRINGS,
  ...GUARD_ERROR_STRINGS,
  ...ACTIVITY_STRINGS,
  ...LAB_STRINGS,
  ...PLAN_RISK_STRINGS,

  // ---- copy-to-clipboard (long values: calldata, hashes)
  'copy.btn': { vi: 'Sao chép', en: 'Copy' },
  'copy.aria': { vi: 'Sao chép {what} đầy đủ', en: 'Copy the full {what}' },
  'copy.done': { vi: 'Đã sao chép', en: 'Copied' },
  'copy.failed': { vi: 'Không sao chép được — giá trị đầy đủ hiện bên dưới để bạn tự chọn và sao chép', en: 'Copy failed — the full value is shown below to select and copy by hand' },

  // ---- shell
  'app.title': { vi: 'LiqSentry — local lab', en: 'LiqSentry — local lab' },
  'app.title.sepolia': { vi: 'LiqSentry — bản demo Sepolia (token giả)', en: 'LiqSentry — Sepolia testnet demo (mock tokens)' },
  // P7-6c-2: the link preview (Open Graph / Twitter card) of the hosted build, written into the static index.html at build time (name="description" uses vi; og:/twitter: text uses en, P7-6c-2c)
  'app.description.sepolia': {
    vi: 'DEX Uniswap v4 với hook TradeGuard chặn swap đẩy giá lệch khỏi oracle quá ngưỡng. Demo trên Sepolia testnet, token giả, không có giá trị thật, chưa được audit.',
    en: 'A Uniswap v4 DEX whose TradeGuard hook blocks a swap that would push the price too far from the oracle. Demo on the Sepolia testnet, mock tokens with no real value, no audit yet.',
  },
  'app.ogImageAlt.sepolia': {
    vi: 'LiqSentry: DEX Uniswap v4 với hook TradeGuard. Sepolia testnet, token giả, chưa audit.',
    en: 'LiqSentry: a Uniswap v4 DEX with the TradeGuard hook. Sepolia testnet, mock tokens, no audit yet.',
  },
  'brand.sub': { vi: 'Uniswap v4 · lab local · minh bạch rủi ro', en: 'Uniswap v4 · local lab · risk transparency' },
  'nav.swap': { vi: 'Swap', en: 'Swap' },
  'nav.positions': { vi: 'Thanh khoản (Liquidity)', en: 'Liquidity' },
  'nav.risk': { vi: 'Rủi ro & Hoạt động', en: 'Risk & Activity' },
  'nav.label': { vi: 'Mục', en: 'Sections' },
  disclaimer: { vi: 'Chỉ chạy trên Anvil local · chưa được audit · không dùng cho production', en: 'Local Anvil only · not audited · not production' },
  'brand.sub.sepolia': { vi: 'Uniswap v4 · testnet Sepolia · minh bạch rủi ro', en: 'Uniswap v4 · Sepolia testnet · risk transparency' },
  'disclaimer.sepolia': {
    vi: 'Chỉ chạy trên Sepolia testnet (token giả, không có giá trị) · chưa được audit · không dùng cho production',
    en: 'Sepolia testnet only (mock tokens, no value) · not audited · not production',
  },
  'config.error.sepolia': {
    vi: 'Không tải được cấu hình deployment Sepolia ({error}). Hãy tải lại trang sau ít phút; nếu vẫn lỗi, bản triển khai của trang có thể chưa hoàn tất.',
    en: 'The Sepolia deployment configuration could not be loaded ({error}). Reload the page in a few minutes; if it persists, the site may not be fully deployed.',
  },
  'config.loading': { vi: 'Đang tải cấu hình…', en: 'Loading configuration…' },
  'config.error': {
    vi: 'Không có cấu hình deployment local ({error}). Khởi động stack local bằng npm run devstack trong apps/web, rồi tải lại trang.',
    en: 'No local deployment configuration ({error}). Start the local stack with npm run devstack in apps/web, then reload.',
  },
  // ---- page code loaded on demand (P7-1 gate 2: each page except Swap is its own chunk)
  'chunk.loading': { vi: 'Đang tải trang…', en: 'Loading the page…' },
  'chunk.error': {
    vi: 'Không tải được mã của trang này (mạng lỗi hoặc ứng dụng vừa được cập nhật). Bấm Thử lại; nếu vẫn lỗi, tải lại trang.',
    en: 'The code of this page could not be loaded (network error or the app was just updated). Press Retry; if it still fails, reload the page.',
  },
  'chunk.retry': { vi: 'Thử lại', en: 'Retry' },
  'chunk.reload': { vi: 'Tải lại trang', en: 'Reload page' },
  'deploy.verifying': { vi: 'Đang xác minh deployment…', en: 'Verifying deployment…' },
  'deploy.verified': { vi: 'Đã xác minh deployment · chain {chain} · block {block}', en: 'Deployment verified · chain {chain} · block {block}' },
  'deploy.blocked': {
    vi: 'Giao dịch bị chặn: không xác minh được deployment đã cấu hình trên RPC này ({reason}). Nếu đang chạy local và Anvil vừa khởi động lại, chạy lại devstack rồi tải lại trang; với bản Sepolia, RPC công khai có thể đang lỗi: thử tải lại sau ít phút.',
    en: 'Transactions are blocked: the configured deployment could not be verified on this RPC ({reason}). On a local run, if Anvil was restarted, run the devstack again and reload; on the Sepolia site the public RPC may be failing: reload in a few minutes.',
  },

  // ---- display preferences
  'prefs.modeLabel': { vi: 'Chế độ hiển thị', en: 'Display mode' },
  'prefs.easy': { vi: 'Dễ hiểu', en: 'Easy' },
  'prefs.expert': { vi: 'Chuyên sâu', en: 'Expert' },
  'prefs.switchLang': { vi: 'Switch to English', en: 'Chuyển sang tiếng Việt' },
  'prefs.langButton': { vi: 'EN', en: 'VI' },
  'prefs.modeHint.easy': { vi: 'Có giải thích cho người mới. Chế độ chỉ đổi cách hiển thị, không đổi giao dịch.', en: 'Explanations for newcomers. The mode changes the display only, never the transaction.' },
  'prefs.modeHint.expert': { vi: 'Bố cục gọn, có số liệu thô. Chế độ chỉ đổi cách hiển thị, không đổi giao dịch.', en: 'Compact layout with raw numbers. The mode changes the display only, never the transaction.' },

  // ---- wallet (four states, Master Spec §3.M)
  'wallet.none': { vi: 'Không phát hiện ví trong trình duyệt', en: 'No browser wallet detected' },
  'wallet.none.help': { vi: 'Cài một tiện ích ví (EIP-1193) và thêm mạng của bản này (chain {chain}) để giao dịch.', en: 'Install a wallet extension (EIP-1193) and add the network of this deployment (chain {chain}) to transact.' },
  'wallet.notConnected': { vi: 'Chưa kết nối ví', en: 'Wallet not connected' },
  'wallet.connect': { vi: 'Kết nối ví', en: 'Connect wallet' },
  'wallet.connecting': { vi: 'Đang chờ ví xác nhận…', en: 'Waiting for the wallet…' },
  'wallet.connecting.help': { vi: 'Mở tiện ích ví để chấp nhận yêu cầu kết nối.', en: 'Open your wallet extension to approve the connection request.' },
  'wallet.cancel': { vi: 'Hủy', en: 'Cancel' },
  'wallet.disconnect': { vi: 'Ngắt kết nối', en: 'Disconnect' },
  'wallet.chain': { vi: 'chain {chain}', en: 'chain {chain}' },
  'wallet.wrongChain': {
    vi: 'Ví của bạn đang ở chain {chain}. LiqSentry chỉ gửi giao dịch trên chain {expected}.',
    en: 'Your wallet is on chain {chain}. LiqSentry only sends transactions on chain {expected}.',
  },
  'wallet.switch': { vi: 'Chuyển mạng', en: 'Switch network' },
  'wallet.err.CONNECT_REJECTED': { vi: 'Bạn đã từ chối yêu cầu kết nối trong ví.', en: 'connection request rejected in the wallet' },
  'wallet.err.CONNECT_FAILED': { vi: 'Kết nối ví thất bại.', en: 'wallet connection failed' },
  'wallet.err.CONNECT_PENDING': {
    vi: 'Ví đang có một yêu cầu kết nối chờ xử lý. Mở tiện ích ví để chấp nhận hoặc từ chối, rồi thử lại.',
    en: 'The wallet already has a pending connection request. Open the extension to approve or reject it, then retry.',
  },
  'wallet.err.CONNECT_TIMEOUT': {
    vi: 'Ví không phản hồi sau {seconds} giây (ví có thể đang khóa hoặc chưa có tài khoản). Mở tiện ích ví để kiểm tra rồi thử lại.',
    en: 'The wallet did not respond within {seconds} s (it may be locked or have no account). Check the extension and retry.',
  },
  'wallet.err.SWITCH_REJECTED': { vi: 'Bạn đã từ chối chuyển mạng.', en: 'network switch rejected' },
  'wallet.err.SWITCH_FAILED': { vi: 'Ví không chuyển được mạng; hãy thêm mạng của bản này thủ công (chain hiển thị ở trên).', en: 'the wallet could not switch network; add the network of this deployment manually (the chain shown above)' },

  // ---- swap
  'swap.title': { vi: 'Swap', en: 'Swap' },
  'swap.badge': { vi: 'Uniswap v4 · hợp đồng chính thức', en: 'Uniswap v4 · official contracts' },
  'swap.pool': { vi: 'Pool', en: 'Pool' },
  'swap.sell': { vi: 'Bạn bán', en: 'You sell' },
  'swap.receive': { vi: 'Bạn nhận', en: 'You receive' },
  'swap.balance': { vi: 'số dư {value}', en: 'balance {value}' },
  'swap.balanceHint': { vi: 'Kết nối ví để xem số dư.', en: 'Connect a wallet to see balances.' },
  'swap.flip': { vi: 'Đảo chiều', en: 'Flip direction' },
  'swap.modeGroup': { vi: 'Kiểu nhập số lượng', en: 'Mode' },
  'swap.exactIn.easy': { vi: 'Tôi nhập số lượng muốn BÁN', en: 'I enter the amount to SELL' },
  'swap.exactOut.easy': { vi: 'Tôi nhập số lượng muốn NHẬN', en: 'I enter the amount to RECEIVE' },
  'swap.exactIn.expert': { vi: 'Bán đúng số {symbol} (Exact in)', en: 'Exact {symbol} in' },
  'swap.exactOut.expert': { vi: 'Nhận đúng số {symbol} (Exact out)', en: 'Exact {symbol} out' },
  'swap.amount': { vi: 'Số lượng ({symbol})', en: 'Amount ({symbol})' },
  'swap.slippage': { vi: 'Mức trượt giá tối đa (Slippage), %', en: 'Max slippage (%)' },
  'swap.getQuote': { vi: 'Lấy báo giá', en: 'Get quote' },
  'swap.refreshQuote': { vi: 'Cập nhật báo giá', en: 'Refresh quote' },
  'swap.quoteHint.amount': { vi: 'Nhập số lượng hợp lệ để lấy báo giá (không cần ví).', en: 'Enter a valid amount to get a quote (no wallet needed).' },
  'swap.quoteHint.slippage': { vi: 'Sửa mức slippage để lấy báo giá.', en: 'Fix the slippage to get a quote.' },
  'swap.quotedOut': { vi: 'Số nhận ước tính', en: 'Quoted output' },
  'swap.quotedIn': { vi: 'Số trả ước tính', en: 'Quoted input' },
  'swap.minReceived': { vi: 'Nhận tối thiểu (giới hạn on-chain)', en: 'Minimum received (on-chain limit)' },
  'swap.maxSpent': { vi: 'Trả tối đa (giới hạn on-chain)', en: 'Maximum spent (on-chain limit)' },
  'swap.slippageTol': { vi: 'Mức trượt giá cho phép (Slippage)', en: 'Slippage tolerance' },
  'swap.recipient': { vi: 'Người nhận', en: 'Recipient' },
  'swap.recipient.you': { vi: '{account} (bạn)', en: '{account} (you)' },
  'swap.recipient.connected': { vi: 'tài khoản đang kết nối', en: 'connected account' },
  'swap.quotedAt': { vi: 'Báo giá tại block', en: 'Quoted at block' },
  'swap.stale': { vi: 'Báo giá đã cũ', en: 'Quote is outdated' },
  'swap.fresh': { vi: 'mới', en: 'fresh' },
  'swap.quoteNote': {
    vi: 'Báo giá từ V4Quoter chính thức (eth_call) tại block {block}. Giá có thể đổi trước khi giao dịch được khớp; mức tối thiểu/tối đa ở trên do hợp đồng kiểm tra.',
    en: 'Quote from the official V4Quoter (eth_call) for block {block}. Prices can move before your transaction is mined; the minimum/maximum above is enforced by the contract.',
  },
  'swap.summary.in': {
    vi: 'Bạn bán đúng {amountIn} {tokenIn}, nhận tối thiểu {minOut} {tokenOut}; giao dịch hết hạn sau {minutes} phút kể từ lúc bấm swap.',
    en: 'You sell exactly {amountIn} {tokenIn} and receive at least {minOut} {tokenOut}; the transaction expires {minutes} minutes after you press swap.',
  },
  'swap.summary.out': {
    vi: 'Bạn bán tối đa {maxIn} {tokenIn}, nhận đúng {amountOut} {tokenOut}; giao dịch hết hạn sau {minutes} phút kể từ lúc bấm swap.',
    en: 'You sell at most {maxIn} {tokenIn} and receive exactly {amountOut} {tokenOut}; the transaction expires {minutes} minutes after you press swap.',
  },
  'swap.steps.title': { vi: 'Các bước', en: 'Steps' },
  'swap.step1': { vi: 'Duyệt token (Approval)', en: 'Approve the token (Approval)' },
  'swap.step1.count': { vi: '{count} giao dịch duyệt cần ký', en: '{count} approval transaction(s) to sign' },
  'swap.step1.none': { vi: 'không cần — quyền hiện có đã đủ', en: 'not needed — existing permissions suffice' },
  'swap.step1.unknown': { vi: 'có thể cần 0–2 giao dịch (kết nối ví để biết chính xác)', en: 'may need 0–2 transactions (connect a wallet to know exactly)' },
  'swap.step2': { vi: 'Xác nhận swap', en: 'Confirm the swap' },
  'swap.steps.why': {
    vi: 'Vì sao có 2 bước? Uniswap dùng Permit2: trước tiên bạn cho Permit2 dùng đúng số {token} cần, rồi Permit2 cấp cho router hạn mức đó trong 10 phút. Sau đó bạn mới ký giao dịch swap; nếu quyền đã đủ, bước 1 được bỏ qua.',
    en: 'Why two steps? Uniswap uses Permit2: first you let Permit2 use exactly the {token} needed, then Permit2 grants the router that allowance for 10 minutes. Only then do you sign the swap; if permissions already suffice, step 1 is skipped.',
  },
  'swap.raw.title': { vi: 'Số liệu thô', en: 'Raw details' },
  'swap.raw.specified': { vi: 'Số lượng cố định (specified, base units)', en: 'specified (base units)' },
  'swap.raw.quoted': { vi: 'Số lượng báo giá (quoted, base units)', en: 'quoted (base units)' },
  'swap.raw.limit': { vi: 'Giới hạn (limit, base units)', en: 'limit (base units)' },
  'swap.raw.deadline': { vi: 'Hạn chót (deadline, unix, nếu gửi ở block {block})', en: 'deadline (unix, if sent at block {block})' },
  'swap.raw.spender': { vi: 'spender (qua Permit2)', en: 'spender (via Permit2)' },
  'swap.raw.to': { vi: 'Hợp đồng nhận giao dịch (to)', en: 'to' },
  'swap.raw.calldata': { vi: 'calldata', en: 'calldata' },
  'swap.raw.hash': { vi: 'keccak256(calldata)', en: 'keccak256(calldata)' },
  'swap.raw.approvals': { vi: 'Số approval cần gửi', en: 'approvals to send' },
  'swap.raw.note': {
    vi: 'Bản xem trước dựng bằng đúng hàm dựng giao dịch; khi bấm swap, giao dịch được dựng lại theo block mới nhất (deadline có thể khác nếu đã có block mới).',
    en: 'Preview built with the same transaction builder; on swap the plan is rebuilt at the latest block (the deadline differs if new blocks were mined).',
  },
  'swap.raw.unavailable': { vi: 'Chưa dựng được bản xem trước: {reason}', en: 'Preview unavailable: {reason}' },
  'swap.raw.needWallet': { vi: 'kết nối ví để dựng bản xem trước', en: 'connect a wallet to build the preview' },
  'swap.insufficient': { vi: 'Số dư {symbol} không đủ cho swap này', en: 'Insufficient {symbol} balance for this swap' },
  'swap.btn.noWallet': { vi: 'Kết nối ví để swap', en: 'Connect a wallet to swap' },
  'swap.btn.wrongChain': { vi: 'Chuyển ví sang chain {chain}', en: 'Connect a wallet on chain {chain}' },
  'swap.btn.notVerified': { vi: 'Deployment chưa được xác minh', en: 'Deployment not verified' },
  'swap.btn.busy': { vi: 'Đang có giao dịch…', en: 'Transaction in progress…' },
  'quote.btn.requote': { vi: 'Lấy lại báo giá', en: 'Get a new quote' },
  'swap.btn.needQuote': { vi: 'Lấy báo giá trước khi swap', en: 'Review & swap' },
  'swap.btn.go': { vi: 'Xem lại & swap', en: 'Review & swap' },
  'swap.footer': {
    vi: 'Swap chỉ trả token cho chính bạn (người nhận = tài khoản đang kết nối). Approval chỉ đúng số lượng cần, hạn Permit2 10 phút. Mô phỏng thành công không bảo đảm giao dịch sẽ thành công.',
    en: 'Swaps pay you only (recipient = connected account). Approvals are exact amounts with a 10-minute Permit2 expiry. A passing simulation is not a guarantee of success.',
  },
  'swap.opLabel': { vi: 'Swap {from} → {to}', en: 'Swap {from} → {to}' },

  // ---- side column
  'pool.title': { vi: 'Thông tin pool', en: 'Pool' },
  'pool.pair': { vi: 'Cặp token', en: 'Pair' },
  'pool.fee': { vi: 'Mức phí (Fee tier)', en: 'Fee tier' },
  'pool.dynamicFee': { vi: 'phí động (dynamic fee, hook đặt mỗi swap)', en: 'dynamic fee (set by the hook on each swap)' },
  'pool.tickSpacing': { vi: 'Khoảng cách tick (Tick spacing)', en: 'Tick spacing' },
  'pool.hooks': { vi: 'Hook', en: 'Hook' },
  'pool.noHook': { vi: 'không có hook', en: 'no hook' },
  'pool.easyNote': {
    vi: 'Bạn swap trực tiếp với pool này. Giá trong pool đổi sau mỗi giao dịch, nên báo giá chỉ đúng tại block đã đọc.',
    en: 'You trade directly against this pool. Its price changes with every trade, so a quote is only valid for the block it was read at.',
  },

  // ---- transaction status (TxStatus)
  'tx.IDLE': { vi: 'Sẵn sàng', en: 'Ready' },
  'tx.VALIDATING': { vi: 'Đang kiểm tra ví, mạng và dữ liệu nhập…', en: 'Checking wallet, network and inputs…' },
  'tx.NEEDS_APPROVAL': { vi: 'Cần approval — xác nhận từng giao dịch trong ví', en: 'Approvals needed — confirm each one in your wallet' },
  'tx.SIMULATING': { vi: 'Đang mô phỏng bằng tài khoản của bạn (không phải bảo đảm)…', en: 'Simulating as your account (not a guarantee)…' },
  'tx.AWAITING_WALLET': { vi: 'Xác nhận giao dịch trong ví', en: 'Confirm the transaction in your wallet' },
  'tx.SUBMITTED': { vi: 'Đã gửi — đang chờ được đưa vào block (có hash chưa phải là thành công)', en: 'Submitted — waiting to be mined (a hash is not success)' },
  'tx.CONFIRMING': { vi: 'Đang chờ receipt…', en: 'Waiting for the receipt…' },
  'tx.CONFIRMED': { vi: 'Đã xác nhận: đã vào block với status success', en: 'Confirmed: mined with status success' },
  'tx.FAILED': { vi: 'Thất bại', en: 'Failed' },
  'tx.REJECTED': { vi: 'Đã từ chối trong ví — không có gì được gửi', en: 'Rejected in the wallet — nothing was sent' },
  'tx.UNKNOWN': {
    vi: 'Đã gửi nhưng chưa có receipt — kiểm tra hash trước khi thử lại; đừng gửi lại một cách mù quáng',
    en: 'Sent, but no receipt yet — check the hash before retrying; do not resend blindly',
  },
  'tx.dismiss': { vi: 'Đóng', en: 'Dismiss' },

  // ---- input parse errors (same meaning as src/app/swap.ts)
  'parse.enter an amount': { vi: 'nhập số lượng', en: 'enter an amount' },
  'parse.not a valid number': { vi: 'không phải số hợp lệ', en: 'not a valid number' },
  'parse.amount must be greater than 0': { vi: 'số lượng phải lớn hơn 0', en: 'amount must be greater than 0' },
  'parse.amount too large': { vi: 'số lượng quá lớn', en: 'amount too large' },
} as const satisfies Readonly<Record<string, Readonly<Record<Lang, string>>>>;

export type StringKey = keyof typeof STRINGS;

export type Vars = Readonly<Record<string, string | number | bigint>>;

/** Looks up a string and fills {placeholders}; an unknown placeholder is left visible on purpose. */
export function translate(lang: Lang, key: StringKey, vars?: Vars): string {
  const text: string = STRINGS[key][lang];
  if (vars === undefined) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/**
 * Translates an input-validation message from src/app/swap.ts. Unknown messages (for example
 * "at most 6 decimals") are shown unchanged rather than hidden.
 */
export function translateParseError(lang: Lang, message: string): string {
  const key = `parse.${message}`;
  if (Object.prototype.hasOwnProperty.call(STRINGS, key)) return translate(lang, key as StringKey);
  const m = /^at most (\d+) decimals$/.exec(message);
  if (m !== null && lang === 'vi') return `tối đa ${m[1]} chữ số thập phân`;
  return message;
}

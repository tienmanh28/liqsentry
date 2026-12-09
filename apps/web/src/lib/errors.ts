import { LiqSentryError } from '../../../../packages/sdk/src/index.ts';

const CAUSE_MAX = 120;
const shortLine = (s: string): string => {
  const line = (s.split('\n')[0] ?? '').trim();
  return line.length > CAUSE_MAX ? `${line.slice(0, CAUSE_MAX - 1)}…` : line;
};

/**
 * Short form of an error's cause (P7-6c-1): the first JSON-RPC error in the cause chain as "RPC: <message> (<code>)" (viem's
 * RpcRequestError keeps the node's message in `details`; its own message holds the URL and the request body, never shown);
 * otherwise the first line of an Error cause. One line, capped. Display only.
 */
function causeText(cause: unknown): string | undefined {
  let c: unknown = cause;
  for (let depth = 0; depth < 6 && typeof c === 'object' && c !== null; depth++) {
    const o = c as { code?: unknown; details?: unknown; message?: unknown; cause?: unknown };
    const msg = typeof o.details === 'string' && o.details !== '' ? o.details : o.message;
    if (typeof o.code === 'number' && typeof msg === 'string' && msg !== '') return `RPC: ${shortLine(msg)} (${o.code})`;
    c = o.cause;
  }
  if (!(cause instanceof Error)) return undefined;
  const sm = (cause as { shortMessage?: unknown }).shortMessage; // viem's one-line summary
  const s = shortLine(typeof sm === 'string' && sm !== '' ? sm : cause.message);
  return s === '' ? undefined : s;
}

/** SDK error as "CODE: message (cause)"; the "[CODE] " the SDK puts in front of its message is not repeated. Anything else gets `fallback`. */
export function sdkErrorText(e: unknown, fallback: string): string {
  if (!(e instanceof LiqSentryError)) return fallback;
  const prefix = `[${e.code}] `;
  const message = e.message.startsWith(prefix) ? e.message.slice(prefix.length) : e.message;
  const cause = causeText(e.cause);
  return cause === undefined ? `${e.code}: ${message}` : `${e.code}: ${message} (${cause})`;
}

/** SDK error as sdkErrorText; other Errors show their message; unknown values get `fallback`. */
export function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && !(e instanceof LiqSentryError) ? e.message : sdkErrorText(e, fallback);
}

// ---------------------------------------------------------------------------------------------
// Wallet errors (EIP-1193 / EIP-1474 codes) in plain language. Display only: it never touches the
// transaction plan. Easy mode shows the sentence alone; Expert mode adds the code and the wallet's
// original message.

export type WalletErrorLang = 'vi' | 'en';
export type WalletErrorMode = 'easy' | 'expert';

const WALLET_SENTENCES: Readonly<Record<number, Readonly<Record<WalletErrorLang, string>>>> = {
  [-32002]: {
    vi: 'MetaMask đang có một yêu cầu chờ bạn xử lý. Mở MetaMask (kiểm tra cả cửa sổ popup bị ẩn sau cửa sổ khác), xác nhận hoặc từ chối yêu cầu đó, rồi thử lại.',
    en: 'MetaMask already has a request waiting for you. Open MetaMask (also check for a popup hidden behind another window), approve or reject that request, then try again.',
  },
  4001: { vi: 'Bạn đã từ chối yêu cầu trong ví.', en: 'You rejected the request in your wallet.' },
  4900: { vi: 'Ví đã mất kết nối hoặc đang ở sai mạng. Kết nối lại ví và chọn đúng mạng, rồi thử lại.', en: 'The wallet lost its connection or is on the wrong network. Reconnect it, pick the right network, then try again.' },
  4901: { vi: 'Ví đã mất kết nối hoặc đang ở sai mạng. Kết nối lại ví và chọn đúng mạng, rồi thử lại.', en: 'The wallet lost its connection or is on the wrong network. Reconnect it, pick the right network, then try again.' },
  [-32603]: { vi: 'Lỗi nội bộ của ví hoặc RPC. Thử lại sau ít phút.', en: 'Internal error in the wallet or the RPC. Try again in a few minutes.' },
};
const WALLET_GENERIC: Readonly<Record<WalletErrorLang, string>> = {
  vi: 'Ví trả về một lỗi không nhận ra. Thử lại; nếu vẫn lỗi, xem chi tiết ở chế độ Chuyên sâu.',
  en: 'The wallet returned an error we do not recognise. Try again; if it persists, see the details in Expert mode.',
};

/** Plain-language sentence for a wallet error code; unknown or missing codes get the generic sentence. */
export function walletErrorSentence(code: number | undefined, lang: WalletErrorLang): string {
  return (code === undefined ? undefined : WALLET_SENTENCES[code])?.[lang] ?? WALLET_GENERIC[lang];
}

/** Text shown for a failed wallet request: sentence (Easy) or sentence + code + original message (Expert). */
export function walletErrorText(f: { code?: number | undefined; message: string }, lang: WalletErrorLang, mode: WalletErrorMode): string {
  const sentence = walletErrorSentence(f.code, lang);
  return mode === 'easy' ? sentence : `${sentence} [${lang === 'vi' ? 'mã ví' : 'wallet code'} ${f.code ?? '?'}] ${f.message}`;
}

// ---------------------------------------------------------------------------------------------
// Known SDK / contract errors in plain language (p5fix-06). Matching is on the decoded error name or SDK
// code that already appears in the error text ("EXPIRED_DEADLINE: ...", "DeadlinePassed", ...), never on
// raw hex. Display only. Easy mode shows the sentence alone; Expert mode appends the original text.

interface KnownError {
  readonly test: RegExp;
  readonly sentence: Readonly<Record<WalletErrorLang, string>>;
}

const KNOWN_ERRORS: readonly KnownError[] = [
  {
    test: /\b(?:TransactionDeadlinePassed|DeadlinePassed|EXPIRED_DEADLINE)\b/,
    sentence: {
      vi: 'Báo giá đã hết hạn. Hãy lấy báo giá lại rồi thử lại.',
      en: 'The quote has expired. Get a new quote and try again.',
    },
  },
  {
    test: /\bCLOCK_SKEW\b/,
    sentence: {
      vi: 'Đồng hồ trên máy bạn lệch hơn 1 giờ so với giờ của mạng, nên giao dịch bị chặn (hạn chót sẽ sai). Bật đồng bộ giờ tự động trên máy rồi thử lại.',
      en: 'The clock on your device differs from the network time by more than 1 hour, so the transaction is blocked (its deadline would be wrong). Turn on automatic time sync on your device and try again.',
    },
  },
  {
    test: /\b(?:STALE_DEPLOYMENT|DEPLOYMENT_INVALID)\b/,
    sentence: {
      vi: 'Mạng thử nghiệm hoặc RPC có vẻ đã khởi động lại (Anvil local) hoặc không còn khớp với bản triển khai mà trang này biết, nên chưa gửi gì cả. Nạp lại trang (sau khi triển khai lại nếu chạy local), rồi thử lại.',
      en: 'The test network or the RPC seems to have restarted (local Anvil) or no longer matches the deployment this page knows, so nothing was sent. Reload the page (after redeploying if you run locally), then try again.',
    },
  },
  {
    test: /\bRISK_NOT_CONFIRMED\b/,
    sentence: {
      vi: 'Giao dịch rủi ro CAO chưa được bạn xác nhận, nên chưa gửi gì cả. Đọc cảnh báo, đánh dấu ô xác nhận rồi bấm gửi lại.',
      en: 'This HIGH-risk transaction was not confirmed by you, so nothing was sent. Read the warning, tick the confirmation box, then send again.',
    },
  },
  {
    test: /\bDEPLOYMENT_UNREACHABLE\b/,
    sentence: {
      vi: 'Không kết nối được tới RPC để kiểm tra lại bản triển khai, nên chưa gửi gì cả. Kiểm tra node đang chạy rồi thử lại.',
      en: 'Could not reach the RPC to re-check the deployment, so nothing was sent. Check that the node is running, then try again.',
    },
  },
  {
    test: /\bINVALID_INPUT\b.*\bbudget too small for this range\b/s,
    sentence: {
      vi: 'Giá hiện tại đang nằm trong khoảng bạn chọn nên cần gửi cả hai token. Hãy nhập số lượng cho cả hai ô.',
      en: 'The current price is inside the range you picked, so both tokens are needed. Enter an amount in both fields.',
    },
  },
];

/**
 * Plain-language text for an error string when it is one of the known errors; any other text is returned
 * unchanged. Expert mode keeps the original text after the sentence.
 */
export function explainError(text: string, lang: WalletErrorLang, mode: WalletErrorMode): string {
  const known = KNOWN_ERRORS.find((k) => k.test.test(text));
  if (known === undefined) return text;
  const sentence = known.sentence[lang];
  return mode === 'easy' ? sentence : `${sentence} [${lang === 'vi' ? 'lỗi gốc' : 'original error'}: ${text}]`;
}

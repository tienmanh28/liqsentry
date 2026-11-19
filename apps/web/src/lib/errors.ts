import { LiqSentryError } from '../../../../packages/sdk/src/index.ts';

/** SDK error as "CODE: message"; anything else gets `fallback`. */
export function sdkErrorText(e: unknown, fallback: string): string {
  return e instanceof LiqSentryError ? `${e.code}: ${e.message}` : fallback;
}

/** SDK error as "CODE: message"; other Errors show their message; unknown values get `fallback`. */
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

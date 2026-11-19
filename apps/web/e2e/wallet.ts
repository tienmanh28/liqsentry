/**
 * E2E-ONLY test wallet: a minimal EIP-1193 provider injected into the page with addInitScript.
 * It forwards requests to the local Anvil node, whose dev accounts are node-unlocked, so
 * eth_sendTransaction is signed by Anvil itself: no private key exists in the test or the app
 * bundle. Controls: switch account (emits accountsChanged), report another chain id, reject the
 * next send (EIP-1193 code 4001), like a user pressing "Reject" in a real wallet.
 * p5fix-03: `failNextCode` makes the next send fail with that EIP-1193 code (e.g. -32002); `hold` keeps
 * a send unanswered until `release()` and answers a 2nd concurrent send with -32002, like MetaMask.
 * P5 UX additions: `requests` records the params of EVERY eth_sendTransaction request (also the
 * rejected ones), `rejectTo` rejects every send to one address (e.g. the router, so approvals are
 * mined but the swap is not), and `hangConnect` makes eth_requestAccounts never answer, like a
 * locked or half-installed wallet extension.
 */
export type TestWalletInit = { rpc: string; account: string; chainId: string; hangConnect?: boolean };

export function installTestWallet(init: TestWalletInit): void {
  type Handler = (...a: unknown[]) => void;
  const listeners: Record<string, Handler[]> = {};
  const w = { ...init, failNextCode: 0, hold: false, release: () => {}, rejectNext: false, rejectTo: '' as string, sent: [] as string[], requests: [] as Record<string, unknown>[] };
  (window as unknown as { __wallet: typeof w }).__wallet = w;
  let held = false;
  const provider = {
    isLiqSentryTestWallet: true,
    on(e: string, h: Handler) {
      (listeners[e] ??= []).push(h);
    },
    removeListener(e: string, h: Handler) {
      listeners[e] = (listeners[e] ?? []).filter((x) => x !== h);
    },
    emit(e: string, ...a: unknown[]) {
      for (const h of listeners[e] ?? []) h(...a);
    },
    async request({ method, params }: { method: string; params?: unknown[] }): Promise<unknown> {
      if (method === 'eth_requestAccounts' && w.hangConnect === true) return new Promise<never>(() => {});
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [w.account];
      if (method === 'eth_chainId') return w.chainId;
      if (method === 'wallet_switchEthereumChain') {
        w.chainId = (params?.[0] as { chainId: string }).chainId;
        provider.emit('chainChanged', w.chainId);
        return null;
      }
      if (method === 'eth_sendTransaction') {
        w.requests.push({ ...(params?.[0] as Record<string, unknown>) });
        if (w.failNextCode !== 0) {
          const code = w.failNextCode;
          w.failNextCode = 0;
          throw Object.assign(new Error(code === -32002 ? 'Requested resource not available.' : `wallet error ${code}`), { code });
        }
        if (w.hold) {
          // MetaMask semantics: a second eth_sendTransaction while one is unanswered -> -32002.
          if (held) throw Object.assign(new Error('Requested resource not available.'), { code: -32002 });
          held = true;
          await new Promise<void>((resolve) => (w.release = resolve));
          held = false;
        }
        const to = String((params?.[0] as { to?: string }).to ?? '').toLowerCase();
        if (w.rejectTo !== '' && to === w.rejectTo.toLowerCase()) {
          throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
        }
        if (w.rejectNext) {
          w.rejectNext = false;
          throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
        }
        const tx = params?.[0] as { from: string };
        if (tx.from.toLowerCase() !== w.account.toLowerCase()) throw Object.assign(new Error('from is not the selected account'), { code: 4100 });
      }
      const r = await fetch(w.rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params: params ?? [] }),
      });
      const j = (await r.json()) as { result?: unknown; error?: { code: number; message: string; data?: unknown } };
      if (j.error !== undefined) throw Object.assign(new Error(j.error.message), { code: j.error.code, data: j.error.data });
      if (method === 'eth_sendTransaction') w.sent.push(String(j.result));
      return j.result;
    },
  };
  (window as unknown as { ethereum: typeof provider }).ethereum = provider;
}

/**
 * Plans anchor their deadline on max(latest block time, wall clock) (src/lib/chainTime.ts), so two
 * submissions a second apart carry different deadlines. Specs that compare calldata byte for byte
 * (FE-AC-16 etc.) freeze the page's wall clock at ONE value shared by every page of the run: with no
 * new block between the compared submissions the deadline is then identical, as it was when it was
 * anchored on the latest block alone.
 */
export const FROZEN_WALL_CLOCK_MS = Date.now();
export const freezeWallClock = (page: import('@playwright/test').Page) => page.clock.setFixedTime(FROZEN_WALL_CLOCK_MS);

/** Pure mapping between the page tabs and the URL path (no router in this app). Unknown paths open the swap page. */
export const TABS = ['swap', 'positions', 'risk', 'activity', 'lab'] as const;
export type Tab = (typeof TABS)[number];

const PATH: Readonly<Record<Tab, string>> = { swap: '/', positions: '/positions', risk: '/risk', activity: '/activity', lab: '/lab' };
export const pathOfTab = (t: Tab): string => PATH[t];

export function tabFromPath(path: string): Tab {
  const p = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  return TABS.find((k) => PATH[k] === p) ?? 'swap';
}

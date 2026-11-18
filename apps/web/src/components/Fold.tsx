import type { ReactNode } from 'react';

/**
 * Collapsed secondary section (native <details>: keyboard operable, no script). Used to shorten
 * pages without removing information; mandatory warnings are never put inside a Fold.
 */
export function Fold({ title, testId, children }: { title: string; testId?: string | undefined; children: ReactNode }) {
  return (
    <details className="fold" data-testid={testId}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

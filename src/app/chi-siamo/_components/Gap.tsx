import type { ReactNode } from 'react';

/** A part of the draft only Alessandro or Lorena can write. None may be left when the page is published. */
export function Gap({ children }: { children: ReactNode }) {
  return (
    <mark className="rounded-sm bg-warning-soft px-1 text-warning-strong box-decoration-clone">
      [Manca: {children}]
    </mark>
  );
}

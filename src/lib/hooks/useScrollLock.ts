'use client';

import { useEffect } from 'react';

let locks = 0;

/**
 * Stops the page behind an overlay from scrolling. Overlays can be nested (a
 * confirmation above a form), so the page scrolls again only when the last one
 * has closed.
 */
export function useScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    locks += 1;
    document.body.style.overflow = 'hidden';
    return () => {
      locks -= 1;
      if (locks === 0) document.body.style.overflow = '';
    };
  }, [locked]);
}

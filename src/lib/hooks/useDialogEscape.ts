'use client';

import { useEffect, useId, useRef } from 'react';

/** Open dialogs, the topmost last. */
const openDialogs: string[] = [];

/** True while a dialog is open: page shortcuts should leave the keyboard to it. */
export function isDialogOpen(): boolean {
  return openDialogs.length > 0;
}

/**
 * Closes a dialog on Escape, only while it is the topmost one open: with a
 * "Nuovo cliente" above a fiche, the first Escape closes the small dialog and the
 * fiche stays. For Modal and SidePanel; popovers stop the key themselves
 * (see useAnchoredPopover).
 */
export function useDialogEscape(isOpen: boolean, onClose: () => void) {
  const id = useId();
  // Read through a ref: a new onClose while open must not re-register the
  // dialog, or it would jump above the one opened from it.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    openDialogs.push(id);
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openDialogs.at(-1) === id) onCloseRef.current();
    };
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      openDialogs.splice(openDialogs.indexOf(id), 1);
    };
  }, [isOpen, id]);
}

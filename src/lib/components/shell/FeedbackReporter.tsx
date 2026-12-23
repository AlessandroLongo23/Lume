'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { create } from 'zustand';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Portal } from '@/lib/components/shared/ui/Portal';
import { messagePopup } from '@/lib/components/shared/ui/messagePopup/messagePopup';
import { supabase } from '@/lib/supabase/client';
import { DURATION } from '@/lib/const/motion';

// Mounted on every admin page; the feedback modal (with its rich-text editor,
// about 95KB) and the screenshot library load on the first report.
const loadFeedbackModal = () =>
  import('@/lib/components/feedback/AddFeedbackModal').then((m) => m.AddFeedbackModal);
const AddFeedbackModal = dynamic(loadFeedbackModal, { ssr: false });

const BUCKET = 'feedback-attachments';
const FLASH_DURATION_MS = 220;

/** Wait for a menu or the command palette to finish its exit, so it is not in the screenshot. */
const MENU_EXIT_MS = DURATION.base * 1000 + 60;

interface FeedbackReportState {
  /** Bumped on every request; the reporter reacts to the change. */
  requestId: number;
  delayMs: number;
  request: (opts?: { afterMenuClose?: boolean }) => void;
}

const useFeedbackReportStore = create<FeedbackReportState>((set) => ({
  requestId: 0,
  delayMs: 0,
  request: (opts) =>
    set((s) => ({ requestId: s.requestId + 1, delayMs: opts?.afterMenuClose ? MENU_EXIT_MS : 0 })),
}));

/** Opens the "Segnala un problema" flow: screenshot of the page, then the feedback modal. */
export function requestFeedbackReport(opts?: { afterMenuClose?: boolean }) {
  useFeedbackReportStore.getState().request(opts);
}

/**
 * The screenshot-and-report flow, with no visible trigger of its own. It is
 * opened from the user menu ("Segnala un problema") or with ⇧⌘B / Ctrl+Shift+B.
 */
export function FeedbackReporter() {
  const [isWorking, setIsWorking] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  // Mounted on the first open and kept, so the modal can play its exit.
  const [modalMounted, setModalMounted] = useState(false);
  // One array per report: the modal resets its form whenever this prop changes.
  const [pendingPaths, setPendingPaths] = useState<string[] | undefined>(undefined);
  const [showFlash, setShowFlash] = useState(false);
  const reduceMotion = useReducedMotion();

  const run = async () => {
    if (isWorking || isModalOpen) return;
    setIsWorking(true);
    // Fetch the modal's code while the screenshot is taken and uploaded.
    void loadFeedbackModal();

    let blob: Blob | null = null;
    try {
      const { captureViewport } = await import('@/lib/utils/captureViewport');
      blob = await captureViewport();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Errore sconosciuto';
      messagePopup.getState().error('Impossibile catturare lo screenshot: ' + msg);
    }

    let uploadedPath: string | null = null;
    if (blob) {
      setShowFlash(true);
      window.setTimeout(() => setShowFlash(false), FLASH_DURATION_MS);

      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Non autenticato');
        const path = `feedback/${user.id}/${crypto.randomUUID()}.webp`;
        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(path, blob, { contentType: 'image/webp' });
        if (error) throw new Error(error.message);
        uploadedPath = path;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Errore sconosciuto';
        messagePopup.getState().error('Caricamento screenshot fallito: ' + msg);
      }
    }

    setPendingPaths(uploadedPath ? [uploadedPath] : undefined);
    setIsWorking(false);
    setModalMounted(true);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setPendingPaths(undefined);
  };

  // Keep the listeners stable while still calling the latest handler.
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = useFeedbackReportStore.subscribe((s, prev) => {
      if (s.requestId === prev.requestId) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => runRef.current(), s.delayMs);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || !e.shiftKey) return;
      if (e.key.toLowerCase() !== 'b') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      runRef.current();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <Portal>
        <AnimatePresence>
          {showFlash && !reduceMotion && (
            <motion.div
              key="capture-flash"
              aria-hidden
              initial={{ opacity: 0.65 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: FLASH_DURATION_MS / 1000, ease: 'easeOut' }}
              className="fixed inset-0 z-toast bg-[var(--lume-text-on-accent)] pointer-events-none"
            />
          )}
        </AnimatePresence>
      </Portal>

      {modalMounted && (
        <AddFeedbackModal
          isOpen={isModalOpen}
          onClose={handleClose}
          initialType="bug"
          initialImagePaths={pendingPaths}
        />
      )}
    </>
  );
}

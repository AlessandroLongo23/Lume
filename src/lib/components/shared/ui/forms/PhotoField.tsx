'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { Button } from '../Button';
import { cn } from '@/lib/utils';

export type PhotoShape = 'portrait' | 'square' | 'circle' | 'wide';

/** The crop the photo gets where it is shown (4:5 card, square, round portrait, 3:2 cover). */
const ASPECT: Record<PhotoShape, string> = {
  portrait: 'aspect-[4/5] rounded-xl',
  square: 'aspect-square rounded-xl',
  circle: 'aspect-square rounded-full',
  wide: 'aspect-[3/2] rounded-xl',
};

/** Preview width in the compact size; the large size fills its column. */
const COMPACT_WIDTH: Record<PhotoShape, string> = {
  portrait: 'w-28',
  square: 'w-28',
  circle: 'w-24',
  wide: 'w-full max-w-md',
};

interface PhotoFieldProps {
  url: string | null;
  shape: PhotoShape;
  /**
   * `compact` (default): a small preview beside the buttons, for forms.
   * `large`: the preview fills the column with the buttons under it, for a
   * page where the photo is the main piece. Empty, the preview itself is the
   * upload target.
   */
  size?: 'compact' | 'large';
  /** Upload the picked file; throw an Error with an Italian message to show it. */
  onUpload: (file: File) => Promise<void>;
  onRemove: () => Promise<void>;
  /** Text beside the buttons: what the photo is for and what works best. */
  hint?: React.ReactNode;
  /** Shown in an empty round preview (a person's initials). */
  initials?: string;
  alt?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Pick, replace or remove one photo, with a preview in the photo's crop.
 * The upload starts as soon as a file is picked or dropped: no separate save.
 */
export function PhotoField({
  url,
  shape,
  size = 'compact',
  onUpload,
  onRemove,
  hint,
  initials,
  alt = '',
  disabled = false,
  className,
}: PhotoFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const large = size === 'large';
  const stacked = large || shape === 'wide';
  const locked = disabled || busy !== null;

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Scegli una foto (JPEG, PNG o WebP).');
      return;
    }
    setError(null);
    setBusy('upload');
    try {
      await onUpload(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante il caricamento');
    } finally {
      setBusy(null);
    }
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    void upload(file);
  };

  const onClear = async () => {
    setError(null);
    setBusy('remove');
    try {
      await onRemove();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante la rimozione');
    } finally {
      setBusy(null);
    }
  };

  // Dropping a file on the preview uploads it (large size only).
  const dropProps = large && !locked
    ? {
        onDragOver: (e: React.DragEvent) => {
          e.preventDefault();
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          setDragging(false);
          void upload(e.dataTransfer.files?.[0]);
        },
      }
    : {};

  const previewClass = cn(
    'relative shrink-0 overflow-hidden bg-active edge flex items-center justify-center',
    ASPECT[shape],
    large ? 'w-full' : COMPACT_WIDTH[shape],
    // A file held over the preview: the focus ring says "drop it here".
    dragging && 'shadow-[inset_0_0_0_1px_var(--lume-ring-focus),inset_0_0_0_3px_var(--lume-accent-muted)]',
  );

  const spinner = busy === 'upload' && (
    <div className="absolute inset-0 flex items-center justify-center bg-[var(--lume-surface-raised)]/70">
      <Loader2 className="size-5 animate-spin motion-reduce:animate-none text-[var(--lume-text-secondary)]" aria-hidden />
    </div>
  );

  const preview = url ? (
    <div className={previewClass} {...dropProps}>
      {/* Storage URLs come from any Supabase host (local stack included), so a plain img. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} className="size-full object-cover" />
      {spinner}
    </div>
  ) : large ? (
    // Empty and large: the whole tile opens the file picker.
    <button
      type="button"
      disabled={locked}
      onClick={() => input.current?.click()}
      className={cn(
        previewClass,
        'card-interactive flex-col gap-3 disabled:cursor-default',
      )}
      {...dropProps}
    >
      <ImagePlus className="size-8 text-[var(--lume-text-muted)]" strokeWidth={1.5} aria-hidden />
      <span className="flex flex-col items-center gap-1 px-6 text-center">
        <span className="text-sm font-medium text-[var(--lume-text)]">Carica una foto</span>
        <span className="text-sm text-[var(--lume-text-secondary)]">oppure trascinala qui</span>
      </span>
      {spinner}
    </button>
  ) : (
    <div className={previewClass}>
      {initials ? (
        <span className="text-lg font-medium text-[var(--lume-text-secondary)]">{initials}</span>
      ) : (
        <ImagePlus className="size-6 text-[var(--lume-text-muted)]" strokeWidth={1.5} aria-hidden />
      )}
      {spinner}
    </div>
  );

  return (
    <div className={cn('flex gap-5', stacked ? 'flex-col' : 'items-center', large && 'gap-4', className)}>
      {preview}

      <div className="flex flex-col gap-2 min-w-0">
        {!large && hint && <p className="text-sm text-[var(--lume-text-secondary)]">{hint}</p>}
        {(url || !large) && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              leadingIcon={ImagePlus}
              loading={busy === 'upload'}
              disabled={locked}
              onClick={() => input.current?.click()}
            >
              {url ? 'Sostituisci foto' : 'Carica foto'}
            </Button>
            {url && (
              <Button
                variant="ghost-destructive"
                leadingIcon={Trash2}
                loading={busy === 'remove'}
                disabled={locked}
                onClick={onClear}
              >
                Rimuovi
              </Button>
            )}
          </div>
        )}
        {large && hint && <p className="text-sm text-[var(--lume-text-secondary)]">{hint}</p>}
        {error && (
          <p role="alert" className="text-sm text-danger-strong">
            {error}
          </p>
        )}
        <input ref={input} type="file" accept="image/*" onChange={onPick} className="hidden" />
      </div>
    </div>
  );
}

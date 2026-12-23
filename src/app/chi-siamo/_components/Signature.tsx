import type { SignatureFile } from '@/lib/const/about';
import { Gap } from './Gap';

/**
 * A handwritten signature over the printed name. The SVG is used as a mask, so
 * the ink takes the text colour in both themes.
 */
export function Signature({ name, file }: { name: string; file: SignatureFile | null }) {
  return (
    <div className="mt-10 flex flex-col items-start gap-2">
      {file ? (
        <span
          role="img"
          aria-label={`Firma di ${name}`}
          className="block h-20 bg-[var(--lume-text)]"
          style={{
            aspectRatio: `${file.width} / ${file.height}`,
            mask: `url("${file.src}") left center / contain no-repeat`,
          }}
        />
      ) : (
        <Gap>firma a mano di {name}</Gap>
      )}
      <span className="text-sm text-[var(--lume-text-secondary)]">{name}</span>
    </div>
  );
}

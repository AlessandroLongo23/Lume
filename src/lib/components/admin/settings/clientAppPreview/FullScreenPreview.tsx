'use client';

import type { PreviewData } from './data';
import { PreviewApp, usePreviewNav } from './PreviewApp';
import type { Salon } from './screens';

/**
 * The preview filling a real phone's screen (/anteprima/<token>). On a wider
 * screen (someone opens the link on a computer) it stays phone-sized and
 * centred, so it never stretches into a desktop layout.
 */
export function FullScreenPreview({ salon, data }: { salon: Salon; data: PreviewData }) {
  const navState = usePreviewNav();
  return (
    <div className="fixed inset-0 bg-[var(--lume-bg)] text-[var(--lume-text)] flex justify-center">
      <div className="relative w-full max-w-[430px] h-dvh sm:edge">
        <PreviewApp salon={salon} data={data} mode="full" navState={navState} />
      </div>
    </div>
  );
}

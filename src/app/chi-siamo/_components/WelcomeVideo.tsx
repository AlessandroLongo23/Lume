import { WELCOME_VIDEO } from '@/lib/const/about';
import { Gap } from './Gap';

const FRAME = 'aspect-video w-full overflow-hidden rounded-2xl bg-[var(--lume-surface)]';

/** The welcome video, with the browser's own controls: people talk in it, so volume and subtitles matter. */
export function WelcomeVideo() {
  if (!WELCOME_VIDEO) {
    return (
      <div className={`${FRAME} edge grid place-items-center p-6 text-center`}>
        <p className="max-w-[44ch]">
          <Gap>il video di benvenuto di Alessandro e Lorena, orizzontale, con sottotitoli</Gap>
        </p>
      </div>
    );
  }

  return (
    <video
      controls
      playsInline
      preload="none"
      poster={WELCOME_VIDEO.poster}
      aria-label="Video: Alessandro e Lorena si presentano"
      className={`${FRAME} object-cover`}
    >
      <source src={WELCOME_VIDEO.src} type="video/mp4" />
      <track kind="subtitles" src={WELCOME_VIDEO.captions} srcLang="it" label="Italiano" default />
    </video>
  );
}

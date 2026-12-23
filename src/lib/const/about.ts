/**
 * Everything the "Chi siamo" page is waiting for. The page's text lives in
 * src/app/chi-siamo/page.tsx; the parts still to be written there are marked
 * with <Gap>.
 */

/**
 * False while the page is a draft: production answers 404 and nothing links to
 * it, while localhost and preview deployments show it with its gaps. Set it to
 * true once the video, both signatures and every <Gap> are done.
 */
export const ABOUT_PUBLISHED = false;

interface WelcomeVideoFile {
  /** Full address of the MP4. Self-hosted: a YouTube embed would need cookie consent. */
  src: string;
  /** A still from the video, shown before it plays. */
  poster: string;
  /** Italian subtitles (.vtt) under public/: a track must share the page's origin. */
  captions: string;
}

export const WELCOME_VIDEO: WelcomeVideoFile | null = null;

export interface SignatureFile {
  /** The handwritten signature traced to a single-colour SVG, under public/. */
  src: string;
  width: number;
  height: number;
}

export const SIGNATURES: Record<'alessandro' | 'lorena', SignatureFile | null> = {
  alessandro: null,
  lorena: null,
};

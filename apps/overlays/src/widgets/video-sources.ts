/**
 * Which file a video layer plays first. A see-through video comes as two files: a WebM with
 * alpha (Chrome, OBS's browser, Firefox draw it see-through) and a "Mac copy", an HEVC MP4 with
 * alpha, for Safari and the Mac app's webview (WebKit plays a WebM but drops its see-through
 * part). A browser plays the first `<source>` it can, so the order decides: WebM first where
 * WebM alpha works, the Mac copy first only where it does not. The Mac copy is labelled HEVC so
 * a browser that cannot play HEVC skips it instead of playing a plain MP4 with a solid back.
 */
export const MAC_COPY_TYPE = 'video/mp4; codecs="hvc1"'
const WEBM_TYPE = 'video/webm; codecs="vp9"'

export interface VideoEnv {
  userAgent: string
  canPlayType(type: string): string
}

export interface VideoSource {
  url: string
  type?: string
}

/** WebKit (Safari, iOS browsers, the Mac app's webview) plays WebM but ignores its alpha. */
export function webmAlphaMissing(userAgent: string): boolean {
  return /AppleWebKit/.test(userAgent) && !/Chrom(e|ium)\//.test(userAgent)
}

export function videoSources(
  primary: string | null,
  macCopy: string | null,
  env: VideoEnv,
): VideoSource[] {
  if (primary && !macCopy) return [{ url: primary }]
  // A lone Mac copy may be any MP4, so it is not labelled: every browser may try it.
  if (!primary) return macCopy ? [{ url: macCopy }] : []
  const webm: VideoSource = { url: primary }
  const mac: VideoSource = { url: macCopy as string, type: MAC_COPY_TYPE }
  const macFirst = webmAlphaMissing(env.userAgent) || env.canPlayType(WEBM_TYPE) === ''
  return macFirst ? [mac, webm] : [webm, mac]
}

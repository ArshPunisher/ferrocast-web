/** Kept while the editor is open, so coming back lands on the same recording and moment. */
export const reviewPlace: { recording: string | null; reel: string | null } = {
  recording: null,
  reel: null,
}

/** Sets which recording and moment Review should open on. */
export function rememberPlace(recording: string | null, reel: string | null): void {
  reviewPlace.recording = recording
  reviewPlace.reel = reel
}

/** Clears the remembered recording and moment so Review opens on its default start page. */
export function forgetPlace(): void {
  reviewPlace.recording = null
  reviewPlace.reel = null
}

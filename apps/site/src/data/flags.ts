/**
 * Build-time switches. Read once at build, never from a visitor's browser.
 *
 * `PUBLIC_FC_INTERNATIONAL=1` turns on selling Pro outside India: the US dollar prices, Paddle.com
 * as the reseller in the legal pages, and the /checkout/ page. It stays OFF until Paddle is live
 * (relay set up, domain approved, a real sandbox purchase seen), so the site today shows only the
 * truthful India price through Razorpay.
 */
const raw: string | undefined =
  (import.meta.env?.PUBLIC_FC_INTERNATIONAL as string | undefined) ??
  (typeof process !== 'undefined' ? process.env.PUBLIC_FC_INTERNATIONAL : undefined)

export const INTERNATIONAL: boolean = raw === '1' || raw === 'true'

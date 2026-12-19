/**
 * Build-time switches. Read once at build, never from a visitor's browser. The shipped defaults
 * live here in code, so a deploy never depends on a hosting dashboard setting.
 *
 * `INTERNATIONAL` is ON unless `PUBLIC_FC_INTERNATIONAL` is `0` or `false`. On: the US dollar
 * prices, the 14-day refund wording and the /checkout/ page. Off: the India-only site (rupees through Razorpay), kept as a build the
 * tests check so selling abroad can be switched off again.
 *
 * `INTL_CHECKOUT_OPEN` is OFF unless `PUBLIC_FC_INTL_CHECKOUT` is `1` or `true`. Until Paddle is
 * approved, the relay serves it and a live client token exists, an overseas buyer cannot pay, so
 * every page says paying from outside India is not on yet, no page names a seller abroad, and
 * /checkout/ loads no Paddle.js. On: Paddle.com is named as the Merchant of Record.
 * Turning it on (one line here, or the env var) is the step that opens US$ buying.
 */
function read(name: 'PUBLIC_FC_INTERNATIONAL' | 'PUBLIC_FC_INTL_CHECKOUT'): string | undefined {
  const fromVite = import.meta.env?.[name] as string | undefined
  const fromNode = typeof process !== 'undefined' ? process.env[name] : undefined
  return (fromVite ?? fromNode)?.trim().toLowerCase()
}

const intl = read('PUBLIC_FC_INTERNATIONAL')
const checkout = read('PUBLIC_FC_INTL_CHECKOUT')

export const INTERNATIONAL: boolean = !(intl === '0' || intl === 'false')

export const INTL_CHECKOUT_OPEN: boolean =
  INTERNATIONAL && (checkout === '1' || checkout === 'true')

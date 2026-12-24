// Every company fact the site prints, in one place. Legal pages, the contact page, the
// footer and the JSON-LD read from here.
//
// Confirmed by the owner on 17 October 2026 against the Udyam registration certificate
// (UDYAM-PB-01-0155844). Razorpay checks that the legal name, address and contact details
// on these pages match the KYC documents exactly, so change them only together with KYC.
// A field that ever needs re-checking goes back into UNCONFIRMED; the build lists them.

export const COMPANY = {
  /** Brand name used in copy. */
  name: 'ClearCraft Labs',
  /** Registered legal name exactly as on PAN / GST / bank KYC. */
  legalName: 'ClearCraft Labs',
  /** Type of entity, written as it reads mid-sentence. */
  entityType: 'sole proprietorship',
  /** The proprietor, exactly as on PAN. */
  proprietor: 'Arshdeep Singh',
  /** MSME (Udyam) registration. */
  udyam: 'UDYAM-PB-01-0155844',
  url: 'https://clearcraftlabs.com',
  /** Support inbox. */
  email: 'hello@clearcraftlabs.com',
  /** Inbox for privacy and data requests (the support inbox for now: one address on the whole site). */
  privacyEmail: 'hello@clearcraftlabs.com',
  /** Inbox for billing, refunds and cancellations (the support inbox for now). */
  billingEmail: 'hello@clearcraftlabs.com',
  /** Support phone, as on the Udyam certificate. */
  phone: '+91 70877 95553',
  /** Registered business address (contact, terms, privacy, refunds). */
  address: {
    street: 'Jandiala Guru',
    city: 'Amritsar',
    region: 'Punjab',
    postalCode: '143115',
    country: 'India',
    countryCode: 'IN',
  },
  /** GSTIN, or null when not registered for GST (not registered: below the threshold). */
  gstin: null as string | null,
  /** Grievance officer required by India's IT Rules and DPDP Act. */
  grievanceOfficer: {
    name: 'Arshdeep Singh',
    email: 'hello@clearcraftlabs.com',
    /** E-Commerce Rules 2020: acknowledge within 48 hours, resolve within one month. */
    ackHours: 48,
    resolveDays: 30,
  },
  /** Courts for disputes. */
  jurisdiction: 'the courts at Amritsar, Punjab',
  /** Working days we answer within. */
  responseDays: 3,
  github: 'https://github.com/ArshPunisher/ferrocast',
  githubWeb: 'https://github.com/ArshPunisher/ferrocast-web',
  /** Date the legal pages were last changed. */
  legalUpdated: '20 December 2026',
  legalUpdatedIso: '2026-12-20',
} as const

export type CompanyField = keyof typeof COMPANY

/**
 * Fields still waiting for the owner. Unconfirmed fields never go into JSON-LD; the
 * address, GSTIN and phone are not printed on pages until confirmed.
 */
export const UNCONFIRMED: ReadonlySet<CompanyField> = new Set<CompanyField>([])

export const confirmed = (field: CompanyField): boolean => !UNCONFIRMED.has(field)

export const SITE = {
  url: 'https://ferrocast.clearcraftlabs.com',
  name: 'Ferrocast',
  tagline: 'Free stream tools that run on your PC',
} as const

/**
 * Ferrocast's Microsoft Store page (https://apps.microsoft.com/detail/<Store ID>), or null
 * until the listing is live. When set, the download page offers the Store first on Windows:
 * Microsoft signs Store apps, so Smart App Control and SmartScreen never stop them, and the
 * Store keeps them up to date.
 */
export const MS_STORE_URL: string | null = 'https://apps.microsoft.com/detail/9N0L9FPR0P8B'

/** How tax reads next to an Indian price, from the GSTIN above. */
export const taxNote = (): string =>
  COMPANY.gstin
    ? 'The price includes GST, with no other charges.'
    : 'We are not registered for GST (our turnover is below the limit), so no GST is added: the price shown is the full price, with no other charges.'

/** Rupee amount as people write it in India: ₹3,999. */
export const inr = (n: number): string =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n)

/**
 * Pro pricing. India pays in rupees through Razorpay; everywhere else pays in US dollars
 * plus local tax, once paying from abroad is on (src/data/flags.ts). The owner decided the dollar prices on
 * 28 November 2026. The live relay (`GET /v1/pro/prices`) can show a sale on top of these.
 */
export const PRO = {
  monthlyInr: 399,
  yearlyInr: 3999,
  monthlyUsd: 13,
  yearlyUsd: 129,
} as const

/** US dollar amount as the site writes it: US$13. */
export const usd = (n: number): string => `US$${Number.isInteger(n) ? n : n.toFixed(2)}`

/** What a year saves against twelve monthly payments, in each currency (a plain sum). */
export const SAVES = {
  inr: PRO.monthlyInr * 12 - PRO.yearlyInr,
  usd: PRO.monthlyUsd * 12 - PRO.yearlyUsd,
} as const

/**
 * Dodo Payments: online reseller and Merchant of Record for orders outside India. Named on the
 * site only while INTL_CHECKOUT_OPEN is on: until then nobody sells Pro abroad, so nobody is named.
 */
export const DODO = {
  name: 'Dodo Payments',
  buyerTerms: 'https://dodopayments.com/legal/buyer-terms',
  privacy: 'https://dodopayments.com/legal/privacy-policy',
  /** Dodo Payments' support, for payment and receipt questions (dodopayments.com/contact). */
  supportEmail: 'support@dodopayments.com',
} as const

/**
 * Paddle.com: legacy international reseller kept for the /checkout/ fallback page.
 */
export const PADDLE = {
  name: 'Paddle.com',
  buyerTerms: 'https://www.paddle.com/legal/checkout-buyer-terms',
  privacy: 'https://www.paddle.com/legal/privacy',
  /** Paddle's own buyer support, for payment and invoice questions. */
  support: 'https://paddle.net',
} as const

/** Days from the first Pro payment during which a full refund is given for any reason. */
export const REFUND_DAYS = 14

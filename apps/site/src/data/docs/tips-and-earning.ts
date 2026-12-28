import type { DocArea } from './types'

export const tipsAndEarning: DocArea = {
  slug: 'tips-and-earning',
  page: 'docEarn',
  icon: 'hand-coins',
  blurb: 'Set up your tip page, payment links, goals, Paid Menu, and sponsors.',
  doc: {
    h1: 'Tips and earning',
    lede: 'Create your tip page with Razorpay, Ko-fi, or Stripe. Ferrocast takes no cut. Run Paid Menu items, Creator Page links, and Sponsor cards.',
    sections: [
      {
        id: 'tip-page-setup',
        title: 'Your tip page',
        paras: [
          'Your tip page gives viewers one web address without ads to support you through your own payment services. Open **Tips** in the sidebar to set it up and preview in **Phone** or **Desktop** view.',
        ],
        steps: [
          {
            t: 'Choose your handle, display name, and intro',
            d: 'In **Create your tip page** (or **Profile** once live), pick a unique handle (3 to 30 characters). You can change it up to 3 times a day, and reserved names are blocked. Add a display name (up to 40 characters) and intro (up to 280 characters).',
          },
          {
            t: 'Share the link in chat',
            d: 'Copy your page link from the top bar. Or click **Add !tip command** inside **Tips** to create a `!tip` chatbot command.',
          },
        ],
        note: 'Taking your tip page down removes your goal page and links right away. Your handle stays held for 30 days in case you reopen it.',
      },
      {
        id: 'payment-providers',
        title: 'Ways to pay and payouts',
        paras: [
          'Viewers pay through your own Razorpay, Ko-fi, or Stripe account, never through Ferrocast. Ferrocast never holds or moves the money and takes zero cut, so only your payment provider’s normal fees apply.',
        ],
        bullets: [
          '**Razorpay (`razorpay.me`, `pages.razorpay.com`, `rzp.io`).** Supports UPI, cards, and netbanking for viewers in India. Add **Name** and **Message** fields on your Razorpay page so alerts show who tipped and what they wrote.',
          '**Razorpay webhooks.** Add a webhook with a secret (8 to 200 characters) so Razorpay sends payment updates to Ferrocast. Subscribe to `payment.captured`, `payment_link.paid`, `refund.processed`, and `payment.dispute.created`.',
          '**Stripe (`buy.stripe.com`).** Accepts cards and wallets paid to your bank using a Payment Link set to “Customers choose what to pay”. Add custom text fields named **Name** and **Message**.',
          '**Stripe webhooks.** Point a Stripe webhook (`whsec_...`) at Ferrocast so payment updates arrive. Select `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, and `charge.dispute.created`.',
          '**Ko-fi (`ko-fi.com`).** Supports cards and PayPal with zero Ko-fi tip cut. Paste your webhook link and token in Ko-fi **Settings › More › API › Webhooks**. Use Ko-fi for PayPal, since Ferrocast has no direct PayPal setup.',
        ],
        note: 'Which countries, currencies, and payout methods you can use depends on your Razorpay, Stripe, or Ko-fi account.',
      },
      {
        id: 'tip-alerts',
        title: 'Tip alerts and minimum amounts',
        paras: [
          'Once a payment provider confirms a payment, Ferrocast plays your **Tip** alert and reads the message aloud if enabled. Pending or unconfirmed payments stay out of the queue.',
        ],
        bullets: [
          '**Test payments safely.** Turn on **Test mode** inside a provider panel in **Tips** when trying Ko-fi’s “Send test”, Razorpay test mode, or Stripe test cards. Test payments alert like real tips, so switch **Test mode** off before going live.',
          '**Minimum amounts.** Ferrocast does not set one minimum tip on the tip page, so your payment link controls the checkout minimum. Set **Amount at least** on [alert variations](/docs/alerts-and-overlays/#variations-and-conditions) or **Minimum amount** in **Settings › Voices and TTS** to skip small tips.',
        ],
      },
      {
        id: 'tip-page-look',
        title: 'Colours, avatar, and banner',
        paras: [
          'Change your tip page look with themes, brand colours, a profile avatar, and a header banner under **Tips**. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Theme presets and contrast.** Use the floating **Look** bar to pick **Light**, **Night**, **Violet**, or **Forest**, or set custom **Background**, **Text**, and **Accent** colours. Ferrocast checks contrast (4.5:1 for text and 3:1 for accents) so buttons stay easy to read.',
          '**Avatar and banner cropping.** Click the avatar or banner spot on the preview to upload PNG, JPEG, or WebP images (up to 10 MB each). Crop to 512x512 (square avatar) or 1500x500 (banner) and save (up to 30 image uploads per day).',
        ],
        note: 'If Pro ends, your page returns to its default colours. Your saved branding stays stored for 30 days before removal.',
      },
      {
        id: 'tip-goal-page',
        title: 'Tip page goal and overlay',
        paras: [
          'Show a live goal bar beside your public tip page (`/goal`) and inside OBS or Studio. It updates directly from confirmed payments. This is part of Ferrocast Pro.',
        ],
        steps: [
          {
            t: 'Create the goal',
            d: 'Open **Tips › Goal** and enter a title (up to 60 characters). Pick a target and currency (INR, USD, EUR, GBP, CAD, AUD, or JPY). Add an optional end date (up to 366 days) and click **Start goal**.',
          },
          {
            t: 'Share the goal or OBS link',
            d: 'Only confirmed tips in that currency count toward progress, and refunds or disputes subtract automatically. Click **Copy link** to share the page or **Copy for OBS** to add a browser source.',
          },
        ],
        note: 'For a free on-stream bar covering follows, subs, Bits, and PC tips without Pro, use [Goals](/docs/alerts-and-overlays/#goals) in **Community**.',
      },
      {
        id: 'recent-tips-and-refunds',
        title: 'Recent tips, refunds, and disputes',
        paras: [
          'Show up to the last 5 confirmed tips from the past 30 days on your tip page. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**What appears in Recent tips.** Standard tips and Paid Menu **Sound** items show the tipper’s name (up to 40 characters) and message (up to 140 characters). Private Paid Menu **Ask** notes never appear in Recent tips.',
          '**Refunds and disputes.** All tip refunds and buyer disputes are handled in your Razorpay, Stripe, or Ko-fi account under their terms. When Razorpay or Stripe sends a refund or dispute notice, Ferrocast removes that tip from **Recent tips** and any Tip Goal. It also marks matching Paid Menu orders **Refunded**, **Partly refunded**, or **Disputed**.',
        ],
      },
      {
        id: 'paid-menu',
        title: 'Paid Menu and viewer requests',
        paras: [
          'Offer fixed-price tip items on your tip page. Viewers can pay to send a private **Ask** note or play a **Sound** during their tip alert. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Items and prices.** Under **Tips › Menu**, add up to 20 items with 1 to 60 character titles. Supported currencies are INR, USD, EUR, GBP, CAD, AUD, JPY, SGD, and 3-decimal currencies that end in 0.',
          '**Ask and Sound items.** Pick **Ask** for a private off-stream note (optional prompt up to 80 characters). Pick **Sound** to play a built-in or uploaded sound alert.',
          '**Supported payment links.** Paid Menu works with usable **Stripe** (`buy.stripe.com`) links. It also works with **Razorpay** (`pages.razorpay.com`) pages that have **Item** and **Amount** boxes and no Payment Link ID set. Ko-fi does not support Paid Menu buttons.',
          '**Managing Requests.** Incoming **Ask** orders arrive in **Tips › Requests** on your PC and paired owner phones, even if Pro ends. Click **Done** once fulfilled, with quick **Undo**.',
          '**Refunds and allowed items.** There is no in-app Refuse or Refund button, so issue refunds in Razorpay or Stripe. Never sell raffles, gambling, or items forbidden by your provider or streaming site.',
        ],
      },
      {
        id: 'creator-page',
        title: 'Creator Page sections',
        paras: [
          'Turn your tip page into a public creator profile under **Tips › Creator page**. Add a live badge, stream schedule, sponsor pitch, and links. This is part of Ferrocast Pro.',
        ],
        bullets: [
          '**Live now and Next stream.** Turn on **Live now** to show when you are streaming. Set **Next stream** with a date, time, and title (up to 80 characters, visible for 2 hours past start time).',
          '**Work with me and Links.** Add a **Work with me** pitch (up to 600 characters) and a public **Contact** email or link (up to 200 characters). Turn on **Links** to share up to 6 profiles across Twitch, YouTube, Kick, Instagram, X, Discord, Facebook, and short-video sites.',
        ],
        note: 'Public viewer counts and follower totals are not shown on the Creator Page.',
      },
      {
        id: 'sponsor-desk',
        title: 'Sponsors in the Studio',
        paras: [
          'Show sponsor cards over your Studio stream video on a timer or on cue. Each card includes a fixed ad label and single-file HTML reports. **Sponsors** lives in the **Studio** bar on your PC and is part of the free app.',
        ],
        bullets: [
          '**Cards and disclosure labels.** Add up to 20 sponsors with a name (up to 60 characters). Upload a PNG, JPEG, or WebP picture (up to 10 MB) and pick a non-removable label (**Ad**, **Sponsored**, or **Paid partnership**). It comes in 7 languages: English, Deutsch, Français, Español, Português, Italiano, or हिन्दी.',
          '**Size and placement.** Pick **Small**, **Medium**, or **Large**, click the 3x3 placement grid, or drag corners on the preview (up to 60% frame width).',
          '**Schedule and hold rules.** Set **When** to **Manual** or **Automatic** (**Every** 5 to 180 minutes, **For** 5 to 120 seconds). Sponsor cards wait whenever an alert plays (**Waiting for an alert**), **Oops** is open, or **Be right back** is active.',
          '**HTML reports and recordings.** Switch to **Reports** to download HTML reports with planned vs shown counts and total time shown. If Studio recording quality is **Same as stream**, recordings include sponsor cards, while separate recording settings capture their own sources.',
        ],
      },
      {
        id: 'paid-promotion-rules',
        title: 'Disclosing paid promotions',
        paras: [
          'Ferrocast puts a fixed disclosure word directly inside each Sponsor card so viewers can see it on screen. Following ad laws and platform rules stays your responsibility.',
        ],
        bullets: [
          '**In-app reminder.** Studio reminds streamers directly: “Sponsor reminder: say this sponsorship aloud on stream and turn on each platform’s paid promotion toggle.”',
          '**Legal rules and permissions.** As stated in Ferrocast’s Terms, the card label alone may not satisfy ad rules where you and your viewers live. You must turn on each platform’s paid promotion setting yourself and hold permission for sponsor logos and names.',
          '**Review your reports.** Review downloaded Sponsor HTML reports before sharing them. Ferrocast does not verify local counts or platform viewer counts.',
        ],
      },
    ],
    faq: [
      {
        q: 'Does Ferrocast take a percentage fee on tips or sponsorships?',
        a: 'No. Ferrocast takes zero cut of tips, Paid Menu orders, or sponsorships. Viewers pay straight into your Razorpay, Ko-fi, or Stripe account under that provider’s own fees and terms.',
      },
      {
        q: 'How can viewers tip me with PayPal?',
        a: 'Ferrocast does not connect directly to PayPal. Connect Ko-fi under Tips › Ways to pay instead. Ko-fi accepts PayPal and card tips with zero Ko-fi tip fee.',
      },
      {
        q: 'Where do I set a minimum tip amount?',
        a: 'Set your checkout minimum inside your Razorpay or Stripe payment link. Inside Ferrocast, use Amount at least on alert variations or Minimum amount under Settings › Voices and TTS to ignore tiny tips.',
      },
      {
        q: 'Are Paid Menu “Ask” notes shown on stream alerts or Recent tips?',
        a: 'No. Notes sent through Paid Menu Ask items go only to your Tips › Requests inbox so private requests stay off stream. Paid Menu Sound items show normally in alerts and Recent tips.',
      },
      {
        q: 'How do I refuse or refund a Paid Menu request?',
        a: 'Issue refunds directly in your Razorpay or Stripe dashboard rather than inside Ferrocast. Once your provider sends the refund notice, Ferrocast marks the row Refunded or Partly refunded in Requests. It also removes it from Tip Goals and Recent tips.',
      },
      {
        q: 'Do sponsor cards appear in my Studio recordings?',
        a: 'Yes, if your Studio recording uses Same as stream. Check Reports in Studio › Sponsors after your stream for exact counts.',
      },
    ],
    related: [
      {
        href: '/docs/alerts-and-overlays/',
        label: 'Alerts and overlays',
        text: 'Set up Tip alerts, minimum amount variations, sounds, and stream goals.',
      },
      {
        href: '/docs/chat-and-bot/',
        label: 'Chat and bot',
        text: 'Share your !tip command in chat and read alerts or tips aloud with TTS.',
      },
      {
        href: '/docs/studio/',
        label: 'Studio',
        text: 'Set up scenes, recordings, Same as stream quality, and Studio tools.',
      },
      {
        href: '/docs/pro-and-account/',
        label: 'Pro and Ferrocast account',
        text: 'See what happens during the 30-day data window if Pro ends.',
      },
    ],
    cta: {
      title: 'Get tips. We take nothing.',
      text: 'Link Razorpay, Ko-fi, or Stripe in Tips to send every tip straight to your own account with live stream alerts.',
      secondary: { href: '/pricing/', label: 'Compare Free and Pro' },
    },
  },
}

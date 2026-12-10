import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'astro/config'
import sitemap from '@astrojs/sitemap'
import { UNCONFIRMED } from './src/data/company.ts'

// Lists every company fact the owner still has to confirm, at the end of each build.
const unconfirmedWarning = {
  name: 'ferrocast:unconfirmed-company-facts',
  hooks: {
    'astro:build:done': ({ logger }) => {
      if (UNCONFIRMED.size === 0) return
      logger.warn(
        `${UNCONFIRMED.size} company facts are not confirmed yet (src/data/company.ts): ` +
          `${[...UNCONFIRMED].join(', ')}. They stay out of JSON-LD; confirm them before launch.`,
      )
    },
  },
}

// lastmod for the sitemap: the last commit that touched the page's own file or the data it
// renders (titles and descriptions, structured data, feature and FAQ copy, legal facts), so
// search engines see a page change only when it really changed. The build time when git
// can't say (no history, or one of those files has uncommitted changes).
const buildTime = new Date().toISOString()
const root = fileURLToPath(new URL('.', import.meta.url))
const DATA = {
  '': ['src/data/schema.ts', 'src/data/flags.ts'],
  '/features': ['src/data/features.ts'],
  '/overlays': ['src/data/overlay-packs.json', 'src/data/overlay-copy.ts', 'src/lib/overlays.ts'],
  '/faq': ['src/data/faq.ts', 'src/data/flags.ts'],
  '/compare': ['src/data/compare.ts', 'src/data/flags.ts'],
  '/use-cases': ['src/data/usecases.ts'],
  '/vs-streamlabs': ['src/data/vs-streamlabs.ts'],
  '/vs-obs': ['src/data/vs-obs.ts', 'src/lib/doc.ts', 'src/components/Doc.astro'],
  '/vs-restream': [
    'src/data/vs-restream.ts',
    'src/data/flags.ts',
    'src/lib/doc.ts',
    'src/components/Doc.astro',
  ],
  '/guides': ['src/data/guides.ts', 'src/lib/doc.ts', 'src/components/Doc.astro'],
  '/linux-streaming-software': ['src/data/linux.ts', 'src/lib/doc.ts', 'src/components/Doc.astro'],
  '/pricing': ['src/data/company.ts', 'src/data/flags.ts'],
  '/terms': ['src/data/company.ts', 'src/data/flags.ts'],
  '/privacy': ['src/data/company.ts', 'src/data/flags.ts'],
  '/refunds': ['src/data/company.ts', 'src/data/flags.ts'],
  '/contact': ['src/data/company.ts'],
}
function lastmod(url) {
  const path = new URL(url).pathname.replace(/\/$/, '')
  const parent = path.slice(0, path.lastIndexOf('/'))
  const page = [
    `src/pages${path}/index.astro`,
    `src/pages${path}.astro`,
    // a template page that renders several URLs, like use-cases/[slug].astro
    `src/pages${parent}/[slug].astro`,
  ].find((f) => existsSync(root + f))
  if (!page) return buildTime
  const section = Object.keys(DATA).find((k) => k && path.startsWith(k)) ?? (path ? null : '')
  const files = [page, 'src/data/pages.ts', ...(section !== null ? DATA[section] : [])].filter(
    (f) => existsSync(root + f),
  )
  try {
    const git = (...args) =>
      execFileSync('git', args, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
    const date = git('log', '-1', '--format=%cI', '--', ...files)
    if (date && !git('status', '--porcelain', '--', ...files)) return new Date(date).toISOString()
  } catch {
    // No git here: fall through.
  }
  return buildTime
}

// Static site for ferrocast.clearcraftlabs.com. Directory-style URLs with trailing slashes
// so every canonical URL ends in "/".
export default defineConfig({
  site: 'https://ferrocast.clearcraftlabs.com',
  trailingSlash: 'always',
  // The tests also build the site with selling outside India switched on, into its own folder.
  outDir: process.env.FC_OUT_DIR ?? './dist',
  build: { format: 'directory', inlineStylesheets: 'always' },
  compressHTML: true,
  integrations: [
    unconfirmedWarning,
    sitemap({
      // Thank-you, sign-in and checkout pages are steps, not pages to find.
      filter: (page) =>
        !page.includes('/og/') &&
        !page.endsWith('/404/') &&
        !page.includes('/download/thanks/') &&
        !page.includes('/login/') &&
        !page.includes('/checkout/'),
      serialize: (item) => ({ ...item, lastmod: lastmod(item.url) }),
    }),
  ],
  server: { port: 5300 },
  preview: { port: 5301 },
  vite: { build: { assetsInlineLimit: 2048 } },
})

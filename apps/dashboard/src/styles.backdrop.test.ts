import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../../..')

function collectCssFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectCssFiles(full))
    else if (entry.isFile() && entry.name.endsWith('.css')) out.push(full)
  }
  return out
}

describe('dialog backdrop consistency', () => {
  it('defines --fc-backdrop on :root and uses it without --fc-bg or blur across all ::backdrop rules', () => {
    const tokensCss = fs.readFileSync(path.join(root, 'packages/ui/src/styles/tokens.css'), 'utf8')
    expect(tokensCss).toMatch(/:root\s*\{[\s\S]*--fc-backdrop:\s*rgb\(4 5 8 \/ 0\.62\);/)

    const baseCss = fs.readFileSync(path.join(root, 'packages/ui/src/styles/base.css'), 'utf8')
    expect(baseCss).toMatch(/\.fc-dialog::backdrop\s*\{[^}]*var\(--fc-backdrop/)

    const overlaysTsx = fs.readFileSync(
      path.join(root, 'packages/ui/src/components/overlays.tsx'),
      'utf8',
    )
    expect(overlaysTsx).toContain('backdrop:bg-[var(--fc-backdrop,rgb(4_5_8/0.62))]')

    const dashboardCss = fs.readFileSync(path.join(root, 'apps/dashboard/src/styles.css'), 'utf8')
    expect(dashboardCss).toMatch(
      /\.fc-unlock::backdrop\s*\{[^}]*background:\s*var\(--fc-backdrop\);/,
    )
    expect(dashboardCss).toMatch(
      /\.fc-golive-modal::backdrop\s*\{[^}]*background:\s*var\(--fc-backdrop\);/,
    )

    // Every ::backdrop rule in the workspace dims without mixing --fc-bg or blurring.
    const cssFiles = [
      ...collectCssFiles(path.join(root, 'apps')),
      ...collectCssFiles(path.join(root, 'packages')),
    ]
    for (const file of cssFiles) {
      const content = fs.readFileSync(file, 'utf8')
      const matches = content.matchAll(/[^{}]*::backdrop\s*\{[^}]*\}/g)
      for (const m of matches) {
        expect(m[0], `${file}: ::backdrop must not mix --fc-bg`).not.toContain('--fc-bg')
        expect(m[0], `${file}: ::backdrop must not use backdrop-filter`).not.toContain(
          'backdrop-filter',
        )
      }
    }
  })

  it('uses solid surfaces without backdrop-blur or backdrop-filter in Alerts, Shell, and UI overlays, and scopes lg:p-0 to legacy alerts', () => {
    const checkedFiles = [
      'apps/dashboard/src/screens/AlertsStage.tsx',
      'apps/dashboard/src/screens/Alerts.tsx',
      'apps/dashboard/src/components/Shell.tsx',
      'apps/dashboard/src/components/alerts/WhenBuilder.tsx',
      'packages/ui/src/components/overlays.tsx',
      'packages/ui/src/components/infotip.tsx',
      'apps/dashboard/src/styles.css',
      'packages/ui/src/styles/base.css',
    ]
    for (const rel of checkedFiles) {
      const content = fs.readFileSync(path.join(root, rel), 'utf8')
      expect(content, `${rel} must not use backdrop-blur`).not.toMatch(/\bbackdrop-blur\b/)
      expect(content, `${rel} must not use backdrop-filter`).not.toContain('backdrop-filter')
    }

    const shellTsx = fs.readFileSync(
      path.join(root, 'apps/dashboard/src/components/Shell.tsx'),
      'utf8',
    )
    expect(shellTsx).toContain(
      "const legacyAlerts = route.name === 'alerts' && Boolean(route.rule)",
    )
    expect(shellTsx).toMatch(/legacyAlerts\s*\?\s*'max-w-none lg:p-0'/)
  })
})

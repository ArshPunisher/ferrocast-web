import type { KeyboardEvent } from 'react'

export const MENU_ITEM_SELECTOR = '[role^="menuitem"]:not(:disabled)'

/**
 * Shared ARIA Menu Button keyboard navigation (ArrowDown, ArrowUp, Home, End).
 * When no menu item currently holds focus (`idx === -1`), ArrowDown targets the
 * first item and ArrowUp targets the last item.
 */
export function handleMenuListKeyDown(
  e: KeyboardEvent<HTMLElement>,
  menuEl: HTMLElement | null,
): void {
  const items = Array.from(menuEl?.querySelectorAll<HTMLButtonElement>(MENU_ITEM_SELECTOR) ?? [])
  if (items.length === 0) return
  const idx = items.indexOf(document.activeElement as HTMLButtonElement)
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    const next = idx === -1 ? 0 : (idx + 1) % items.length
    items[next]?.focus({ preventScroll: true })
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    const prev = idx === -1 ? items.length - 1 : (idx - 1 + items.length) % items.length
    items[prev]?.focus({ preventScroll: true })
  } else if (e.key === 'Home') {
    e.preventDefault()
    items[0]?.focus({ preventScroll: true })
  } else if (e.key === 'End') {
    e.preventDefault()
    items[items.length - 1]?.focus({ preventScroll: true })
  }
}

/**
 * Focus the checked `menuitemradio` (or `focusEdge` / first enabled item) when a menu opens.
 */
export function focusInitialMenuItem(
  menuEl: HTMLElement | null,
  focusTarget: 'checked' | 'first' | 'last' = 'checked',
): void {
  if (!menuEl) return
  const items = Array.from(menuEl.querySelectorAll<HTMLButtonElement>(MENU_ITEM_SELECTOR))
  if (items.length === 0) return
  if (focusTarget === 'last') {
    items[items.length - 1]?.focus({ preventScroll: true })
    return
  }
  if (focusTarget === 'checked') {
    const checked = items.find(
      (el) =>
        el.getAttribute('role') === 'menuitemradio' && el.getAttribute('aria-checked') === 'true',
    )
    if (checked) {
      checked.focus({ preventScroll: true })
      return
    }
  }
  items[0]?.focus({ preventScroll: true })
}

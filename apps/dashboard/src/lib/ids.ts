/** An id for a look made in the editor: the event, then 12 random letters and digits (a valid
 * design id of at most 64 characters). `crypto.randomUUID` is missing on a plain-http LAN address,
 * so random bytes are used there. */
export function newLookId(event: string): string {
  const raw =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
          b.toString(16).padStart(2, '0'),
        ).join('')
  return `${event}-${raw.slice(0, 12)}`
}

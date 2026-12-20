export type CopyResult = { readonly ok: true } | { readonly ok: false; readonly message: string }

/**
 * Copies the complete identifier. Success is reported only when the clipboard write succeeded;
 * a missing API or a rejected write is a failure, never a silent "copied".
 */
export async function copyIdentifier(id: string, kind: 'trade' | 'cancellation' = 'trade'): Promise<CopyResult> {
  const label = kind === 'cancellation' ? 'cancellation record ID' : 'Trade ID'
  const clipboard = (globalThis as { navigator?: { clipboard?: { writeText?: (value: string) => Promise<void> } } }).navigator?.clipboard
  if (typeof clipboard?.writeText !== 'function') {
    return { ok: false, message: `The ${label} could not be copied: this browser does not allow clipboard access.` }
  }
  try {
    await clipboard.writeText(id)
    return { ok: true }
  } catch {
    return { ok: false, message: `The ${label} could not be copied.` }
  }
}

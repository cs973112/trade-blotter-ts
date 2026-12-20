import { ref } from 'vue'

/** Which Copy Trade ID control last succeeded. At most one copied icon is active. */
export const copiedKey = ref<string>()

/** How long the copied mark stays on the control that succeeded. */
export const COPIED_MS = 2_000

let copiedTimer: ReturnType<typeof setTimeout> | undefined

export function copyControlKey(kind: 'trade' | 'cancellation', id: string): string {
  return `${kind}:${id}`
}

/** Marks this control as copied, then clears that mark after COPIED_MS. */
export function markCopied(key: string): void {
  copiedKey.value = key
  if (copiedTimer !== undefined) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    if (copiedKey.value === key) copiedKey.value = undefined
    copiedTimer = undefined
  }, COPIED_MS)
}

import type { Position } from '../api/contracts.ts'

export type SymbolMatchMode = 'contains' | 'exact'

/** Normalised like a booked symbol: trimmed, NFC, upper case. Empty matches every symbol. */
export function normaliseSearch(text: string): string {
  return text.trim().normalize('NFC').toUpperCase()
}

/** Whether a symbol matches the search: anywhere in it, or the whole symbol when exact. */
export function symbolMatches(symbol: string, search: string, mode: SymbolMatchMode): boolean {
  const needle = normaliseSearch(search)
  if (needle === '') return true
  const haystack = symbol.normalize('NFC').toUpperCase()
  return mode === 'exact' ? haystack === needle : haystack.includes(needle)
}

export function filterPositions(positions: readonly Position[], search: string, mode: SymbolMatchMode): Position[] {
  return positions.filter((position) => symbolMatches(position.symbol, search, mode))
}

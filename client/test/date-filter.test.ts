import { describe, expect, it } from 'vitest'

import { dateEntryFinished, dateFieldStillEditing, dateRangeFinished } from '../src/lib/date-filter.ts'

describe('date filter: finished entry', () => {
  it('treats an empty date and a complete calendar date as finished, unless the control is partly typed', () => {
    expect(dateEntryFinished('', false)).toBe(true)
    expect(dateEntryFinished('2026-03-08', false)).toBe(true)
    expect(dateEntryFinished('2026-03-08', true)).toBe(false)
    expect(dateEntryFinished('2026', false)).toBe(false)
    expect(dateEntryFinished('2026-03', false)).toBe(false)
    expect(dateEntryFinished('', true)).toBe(false)
  })

  it('requires both From and To to be finished', () => {
    expect(dateRangeFinished('2026-01-01', '2026-01-31', false, false)).toBe(true)
    expect(dateRangeFinished('2026-01-01', '', false, true)).toBe(false)
    expect(dateRangeFinished('', '2026-01-31', true, false)).toBe(false)
  })

  it('treats a focused date field that has received a key as still being edited', () => {
    expect(dateFieldStillEditing(true, true)).toBe(true)
    expect(dateFieldStillEditing(true, false)).toBe(false)
    expect(dateFieldStillEditing(false, true)).toBe(false)
  })
})

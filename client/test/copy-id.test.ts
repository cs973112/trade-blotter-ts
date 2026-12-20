import { afterEach, describe, expect, it, vi } from 'vitest'

import { copyIdentifier } from '../src/lib/copy-id.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('copy identifier', () => {
  it('copies the complete id and reports success only when the clipboard write succeeded', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    await expect(copyIdentifier('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).resolves.toEqual({ ok: true })
    expect(writeText).toHaveBeenCalledWith('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
  })

  it('reports a failure when the clipboard is missing or the write is rejected', async () => {
    vi.stubGlobal('navigator', {})
    await expect(copyIdentifier('id')).resolves.toMatchObject({ ok: false, message: 'The Trade ID could not be copied: this browser does not allow clipboard access.' })

    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) } })
    await expect(copyIdentifier('id')).resolves.toEqual({ ok: false, message: 'The Trade ID could not be copied.' })
  })

  it('names a cancellation record in a copy failure', async () => {
    vi.stubGlobal('navigator', {})
    await expect(copyIdentifier('id', 'cancellation')).resolves.toMatchObject({
      ok: false, message: 'The cancellation record ID could not be copied: this browser does not allow clipboard access.',
    })
  })
})

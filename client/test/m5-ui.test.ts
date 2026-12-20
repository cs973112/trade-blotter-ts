import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '../src/App.vue'
import { copiedKey } from '../src/lib/copy-state.ts'
import { fakeApi, json, pageJson, tradeJson, type FakeResponse } from './support/fake-api.ts'

/**
 * M5 page behaviour against a scripted API: independent symbol searches, Exact symbol, automatic
 * Trade History filters, confirmation before Execute or Cancel, Copy Trade ID, and clearing a
 * selection whose position the current search no longer shows.
 */

let wrapper: VueWrapper | undefined

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  copiedKey.value = undefined
})

const POSITIONS = JSON.stringify([
  { symbol: 'IBM', netQuantity: 4, averageCost: 10, executedNetQuantity: 4, pendingNetQuantity: 0, projectedNetQuantity: 4 },
  { symbol: 'MS', netQuantity: 1, averageCost: 2, executedNetQuantity: 1, pendingNetQuantity: 0, projectedNetQuantity: 1 },
  { symbol: 'MSFT', netQuantity: -3, averageCost: 300, executedNetQuantity: -3, pendingNetQuantity: 0, projectedNetQuantity: -3 },
  { symbol: 'MSTR', netQuantity: 2, averageCost: 5, executedNetQuantity: 2, pendingNetQuantity: 0, projectedNetQuantity: 2 },
])

const PENDING = tradeJson({
  id: 'p1', bookingSequence: 1, symbol: 'MSFT', side: 'Sell', quantity: '4', price: '300.12', notional: '1200.48',
  executedAt: '2026-03-01T15:00:00.000Z', status: 'Pending',
})

async function openPage() {
  const server = fakeApi({
    'GET /trades/page': (_body, url) => {
      const parameters = new URL(url, 'http://localhost').searchParams
      const symbol = parameters.get('symbol')
      const exact = parameters.get('symbolMatch') === 'exact'
      const items = [PENDING].filter((text) => {
        const trade = JSON.parse(text) as { symbol: string }
        return symbol === null || (exact ? trade.symbol === symbol.toUpperCase() : trade.symbol.includes(symbol.toUpperCase()))
      })
      return pageJson(items, { page: 1, pageSize: Number(parameters.get('pageSize') ?? '50'), totalCount: items.length })
    },
    'GET /positions': json(POSITIONS),
    'GET /trades/:id/audit': json('{"tradeId":"p1","scope":"logical","tradeIds":["p1"],"items":[],"page":1,"pageSize":25,"totalCount":0,"totalPages":0}'),
  })
  wrapper = mount(App, { global: { plugins: [createPinia()] }, attachTo: document.body })
  await flushPromises()
  return { server, page: wrapper }
}

const tradingSearch = (page: VueWrapper) => page.find('#positions-symbol-search')
const masterSearch = (page: VueWrapper) => page.find('#master-symbol-search')
const tradingSymbols = (page: VueWrapper) => page.find('#panel-trading').findAll('tbody th').map((cell) => cell.text())
const masterSymbols = (page: VueWrapper) => page.find('#panel-details').findAll('section[aria-labelledby="master-heading"] tbody th').map((cell) => cell.text())

describe('M5: independent symbol searches', () => {
  it('keeps Trading and Positions & Trade Details searches, including Exact symbol, apart across tabs', async () => {
    const { page } = await openPage()
    await tradingSearch(page).setValue('MSFT')
    await page.find('#tab-details').trigger('click')
    await masterSearch(page).setValue('IBM')
    await page.find('#master-exact-symbol').setValue(true)
    await page.find('#tab-trading').trigger('click')

    expect((tradingSearch(page).element as HTMLInputElement).value).toBe('MSFT')
    expect((page.find('#positions-exact-symbol').element as HTMLInputElement).checked).toBe(false)
    expect(tradingSymbols(page)).toEqual(['MSFT'])

    await page.find('#tab-details').trigger('click')
    expect((masterSearch(page).element as HTMLInputElement).value).toBe('IBM')
    expect((page.find('#master-exact-symbol').element as HTMLInputElement).checked).toBe(true)
    expect(masterSymbols(page)).toEqual(['IBM'])
  })

  it('with Exact symbol, MS lists MS and not MSFT or MSTR; without it, MS lists all three', async () => {
    const { page } = await openPage()
    await tradingSearch(page).setValue('MS')
    expect(tradingSymbols(page)).toEqual(['MS', 'MSFT', 'MSTR'])
    await page.find('#positions-exact-symbol').setValue(true)
    expect(tradingSymbols(page)).toEqual(['MS'])
  })
})

describe('M5: stale position selection', () => {
  it('clears the chosen position and its trades when a search hides that position', async () => {
    const { page } = await openPage()
    await page.find('#tab-details').trigger('click')
    const row = page.find('#panel-details').findAll('tbody tr').find((candidate) => candidate.find('th').text() === 'MSFT')
    await row?.trigger('click')
    await flushPromises()
    expect(page.find('#details-heading').text()).toBe('Trade Details: MSFT')

    await masterSearch(page).setValue('IBM')
    await flushPromises()
    expect(page.find('#details-heading').text()).toBe('Trade Details')
    expect(page.find('#panel-details').text()).toContain('Choose a position to see the trades that make it up.')
  })

  it('Clear All Filters in Positions & Trade Details also clears the chosen position', async () => {
    const { page } = await openPage()
    await page.find('#tab-details').trigger('click')
    const row = page.find('#panel-details').findAll('tbody tr').find((candidate) => candidate.find('th').text() === 'MSFT')
    await row?.trigger('click')
    await flushPromises()
    await masterSearch(page).setValue('MSFT')
    await page.find('#panel-details button.clear-position-filters').trigger('click')
    await flushPromises()
    expect((masterSearch(page).element as HTMLInputElement).value).toBe('')
    expect(page.find('#details-heading').text()).toBe('Trade Details')
  })
})

describe('M5: Execute and Cancel confirmation', () => {
  it('asks for confirmation before executing, and dismissing it sends nothing', async () => {
    const { server, page } = await openPage()
    await page.find('#tab-history').trigger('click')
    await page.find('button.trade-details').trigger('click')
    await flushPromises()
    await page.find('button.confirm-execution').trigger('click')
    await flushPromises()
    expect(page.find('button.confirm-execution-yes').exists()).toBe(true)
    expect(document.activeElement?.classList.contains('confirm-dismiss')).toBe(true)
    expect(server.calls.filter((call) => call.method === 'POST')).toHaveLength(0)

    await page.find('button.confirm-dismiss').trigger('click')
    await flushPromises()
    expect(page.find('button.confirm-execution').exists()).toBe(true)
    expect(document.activeElement?.classList.contains('confirm-execution')).toBe(true)
    expect(server.calls.filter((call) => call.method === 'POST')).toHaveLength(0)
  })

  it('asks for confirmation before cancelling, and dismissing it sends nothing', async () => {
    const { server, page } = await openPage()
    await page.find('#tab-history').trigger('click')
    await page.find('button.trade-details').trigger('click')
    await flushPromises()
    await page.find('#trade-reason').setValue('Withdrawn')
    await page.find('[role="dialog"] form').trigger('submit')
    await flushPromises()
    expect(page.find('button.confirm-cancellation-yes').exists()).toBe(true)
    expect(document.activeElement?.classList.contains('confirm-dismiss')).toBe(true)
    expect(server.calls.filter((call) => call.method === 'POST')).toHaveLength(0)

    await page.find('button.confirm-dismiss').trigger('click')
    await flushPromises()
    expect(page.find('button.confirm-cancellation').exists()).toBe(true)
    expect(document.activeElement?.classList.contains('confirm-cancellation')).toBe(true)
    expect(server.calls.filter((call) => call.method === 'POST')).toHaveLength(0)
  })
})

describe('M5: Copy Trade ID', () => {
  it('copies the complete id from the grid and reports success; a failed write is not reported as copied', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { page } = await openPage()
    await page.find('#tab-history').trigger('click')
    await page.find('button.copy-trade-id').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('p1')
    expect(page.find('button.copy-trade-id').classes()).toContain('is-copied')
    expect(page.find('.copy-id-status').exists()).toBe(false)

    writeText.mockRejectedValueOnce(new Error('denied'))
    await page.find('button.copy-trade-id').trigger('click')
    await flushPromises()
    expect(page.find('button.copy-trade-id').classes()).not.toContain('is-copied')
    expect(page.find('.copy-id-status').text()).toBe('The Trade ID could not be copied.')
    expect(page.find('.copy-id-status').classes()).toContain('copy-id-failed')
  })

  it('keeps at most one copied icon active', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { page } = await openPage()
    await page.find('#tab-history').trigger('click')
    await page.find('#panel-history button.copy-trade-id').trigger('click')
    await flushPromises()
    expect(page.findAll('button.copy-trade-id.is-copied')).toHaveLength(1)
    await page.find('#panel-history button.trade-details').trigger('click')
    await flushPromises()
    await page.find('[role="dialog"] button.copy-trade-id').trigger('click')
    await flushPromises()
    expect(page.findAll('button.copy-trade-id.is-copied')).toHaveLength(1)
    expect(page.find('#panel-history button.copy-trade-id').classes()).not.toContain('is-copied')
    expect(page.find('[role="dialog"] button.copy-trade-id').classes()).toContain('is-copied')
  })

  it('copies the complete id from the Trade Details popup as well', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { page } = await openPage()
    await page.find('#tab-history').trigger('click')
    await page.find('button.trade-details').trigger('click')
    await flushPromises()
    await page.find('[role="dialog"] button.copy-trade-id').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('p1')
    expect(page.find('[role="dialog"] button.copy-trade-id').classes()).toContain('is-copied')
    expect(page.find('[role="dialog"] .copy-id-status').exists()).toBe(false)
  })

  it('clears the copied mark after two seconds', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { page } = await openPage()
    await page.find('#tab-history').trigger('click')
    await page.find('button.copy-trade-id').trigger('click')
    await flushPromises()
    expect(page.find('button.copy-trade-id').classes()).toContain('is-copied')
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
    expect(page.find('button.copy-trade-id').classes()).not.toContain('is-copied')
    vi.useRealTimers()
  })
})

describe('M5: a selected position that disappears', () => {
  it('clears the chosen position and its trades when a refresh no longer lists it', async () => {
    const { server, page } = await openPage()
    await page.find('#tab-details').trigger('click')
    const row = page.find('#panel-details').findAll('tbody tr').find((candidate) => candidate.find('th').text() === 'MSFT')
    await row?.trigger('click')
    await flushPromises()
    expect(page.find('#details-heading').text()).toBe('Trade Details: MSFT')

    server.set('GET /positions', json(JSON.stringify([
      { symbol: 'IBM', netQuantity: 4, averageCost: 10, executedNetQuantity: 4, pendingNetQuantity: 0, projectedNetQuantity: 4 },
      { symbol: 'MS', netQuantity: 1, averageCost: 2, executedNetQuantity: 1, pendingNetQuantity: 0, projectedNetQuantity: 1 },
    ])))
    await page.find('#panel-details button.refresh-positions').trigger('click')
    await flushPromises()
    expect(page.find('#details-heading').text()).toBe('Trade Details')
    expect(page.find('#panel-details').text()).toContain('Choose a position to see the trades that make it up.')
  })
})

describe('M5: filters and sort kept after Execute', () => {
  it('reloads Trade History with the same filters and sort after executing a Pending trade', async () => {
    const executed = tradeJson({
      id: 'p1', bookingSequence: 1, symbol: 'MSFT', side: 'Sell', quantity: '4', price: '300.12', notional: '1200.48',
      executedAt: '2026-03-04T12:00:00.000Z', status: 'Executed',
    })
    const { server, page } = await openPage()
    server.set('POST /trades/:id/execution', { status: 200, body: executed } satisfies FakeResponse)
    server.set('GET /trades/:id/audit', json('{"tradeId":"p1","scope":"logical","tradeIds":["p1"],"items":[],"page":1,"pageSize":25,"totalCount":0,"totalPages":0}'))
    await page.find('#tab-history').trigger('click')
    await page.find('#filter-side').setValue('Sell')
    await new Promise((resolve) => { setTimeout(resolve, 50) })
    await flushPromises()
    await page.findAll('thead th button.sort-button').find((button) => button.text().startsWith('Price'))?.trigger('click')
    await flushPromises()
    await page.find('button.trade-details').trigger('click')
    await flushPromises()
    await page.find('button.confirm-execution').trigger('click')
    await flushPromises()
    await page.find('button.confirm-execution-yes').trigger('click')
    await flushPromises()

    const last = [...server.calls].reverse().find((call) => call.method === 'GET' && call.url.startsWith('/trades/page?'))
    expect(last?.url).toContain('side=Sell')
    expect(last?.url).toContain('sortBy=price')
    expect(last?.url).toContain('sortDirection=asc')
  })
})

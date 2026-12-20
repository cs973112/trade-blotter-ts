import { afterEach, describe, expect, it, vi } from 'vitest'

import { api, ApiError } from '../src/api/client.ts'
import type { CreateTradeRequest } from '../src/api/contracts.ts'
import { fakeApi, json, pageJson, problem, tradeJson } from './support/fake-api.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** A booking as the API answers it: Pending, with no execution time. */
const TRADE = tradeJson({
  id: 't1', bookingSequence: 7, symbol: 'MSFT', side: 'Buy',
  quantity: '123456789012345.1234567891', price: '0.0000000001', notional: '12345.67890123451234567891',
  executedAt: '2026-01-02T14:30:00.123Z', status: 'Pending',
})
/** The same trade executed. */
const EXECUTED = tradeJson({
  id: 't1', bookingSequence: 7, symbol: 'MSFT', side: 'Buy',
  quantity: '123456789012345.1234567891', price: '0.0000000001', notional: '12345.67890123451234567891',
  executedAt: '2026-03-01T13:00:00.000Z', updatedAt: '2026-03-01T13:00:00.000Z',
})

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof ApiError) return error
    throw error
  }
  throw new Error('Expected an ApiError.')
}

describe('API client: POST /trades', () => {
  it('sends only the request fields, with decimals as the exact text typed: never an execution time or a server field', async () => {
    const server = fakeApi({ 'POST /trades': json(TRADE, 201) })
    const request = {
      symbol: 'MSFT', side: 'Buy', quantity: '123456789012345.1234567891', price: '10.50', executedAt: '2026-01-02T09:30:00-05:00',
      id: 'mine', bookingSequence: 1, createdAt: '2000-01-01T00:00:00Z', updatedAt: '2000-01-01T00:00:00Z', updatedBy: 'Admin',
    } as CreateTradeRequest

    await api.createTrade(request)

    expect(server.calls).toHaveLength(1)
    expect(server.calls[0]).toMatchObject({ method: 'POST', url: '/trades', headers: { 'content-type': 'application/json' } })
    expect(server.calls[0]?.body).toBe('{"symbol":"MSFT","side":"Buy","quantity":"123456789012345.1234567891","price":"10.50"}')
  })

  it('sends status Pending only when asked to, and never anything else for it', async () => {
    const server = fakeApi({ 'POST /trades': json(TRADE, 201) })

    await api.createTrade({ symbol: 'A', side: 'Sell', quantity: '1', price: '2' })
    await api.createTrade({ symbol: 'A', side: 'Sell', quantity: '1', price: '2', status: 'Pending' })

    expect(server.calls.map((call) => call.body)).toEqual([
      '{"symbol":"A","side":"Sell","quantity":"1","price":"2"}', '{"symbol":"A","side":"Sell","quantity":"1","price":"2","status":"Pending"}',
    ])
  })

  it('refuses an answer that is not a Pending trade with no execution time', async () => {
    fakeApi({ 'POST /trades': json(EXECUTED, 201) })

    expect((await failure(api.createTrade({ symbol: 'MSFT', side: 'Buy', quantity: '1', price: '1' }))).kind).toBe('server')
  })

  it('returns the stored trade with every digit of its decimals', async () => {
    fakeApi({ 'POST /trades': json(TRADE, 201) })

    expect(await api.createTrade({ symbol: 'MSFT', side: 'Buy', quantity: '1', price: '1' })).toEqual({
      id: 't1', bookingSequence: 7, symbol: 'MSFT', side: 'Buy',
      quantity: '123456789012345.1234567891', price: '0.0000000001', notional: '12345.67890123451234567891',
      status: 'Pending', executedAt: null, createdAt: '2026-03-01T12:00:00.000Z', updatedAt: '2026-03-01T12:00:00.000Z',
      createdBy: 'User', updatedBy: 'User', originalTradeId: null, cancellationReason: null, cancellationTradeId: null,
    })
  })

  it('turns an invalid-trade problem into field errors, keeping only known fields', async () => {
    fakeApi({
      'POST /trades': problem(400, {
        type: 'urn:trade-blotter:problem:invalid-trade',
        detail: 'Symbol is required.',
        errors: { symbol: ['Symbol is required.'], price: ['Price must be greater than zero.'], internal: ['x'], side: 'not a list' },
      }),
    })

    const error = await failure(api.createTrade({ symbol: '', side: 'Buy', quantity: '1', price: '0' }))

    expect(error.kind).toBe('invalid-trade')
    expect(error.fieldErrors).toEqual({ symbol: ['Symbol is required.'], price: ['Price must be greater than zero.'] })
  })

  it('reports a position limit rejection with its explanation', async () => {
    fakeApi({
      'POST /trades': problem(400, {
        type: 'urn:trade-blotter:problem:position-limit',
        detail: 'The net quantity of BIG reached the position limit of 1e30.',
        symbol: 'BIG',
      }),
    })

    const error = await failure(api.createTrade({ symbol: 'BIG', side: 'Buy', quantity: '1', price: '1' }))

    expect(error.kind).toBe('rejected')
    expect(error.message).toBe('The trade was not booked. The net quantity of BIG reached the position limit of 1e30.')
  })

  it('does not pass on the text of any other rejection', async () => {
    fakeApi({ 'POST /trades': problem(415, { detail: 'internal: content type parser x' }) })

    const error = await failure(api.createTrade({ symbol: 'A', side: 'Buy', quantity: '1', price: '1' }))

    expect(error.kind).toBe('rejected')
    expect(error.message).toBe('The request was not accepted (HTTP 415). Reload the page and try again.')
  })
})

describe('API client: POST /trades/{id}/execution', () => {
  it('sends nothing but the id: no body and no content type', async () => {
    const server = fakeApi({ 'POST /trades/:id/execution': json(EXECUTED) })

    expect(await api.executeTrade('t1')).toMatchObject({ id: 't1', status: 'Executed', executedAt: '2026-03-01T13:00:00.000Z' })
    expect(server.calls).toHaveLength(1)
    expect(server.calls[0]).toMatchObject({ method: 'POST', url: '/trades/t1/execution', body: undefined })
    expect(server.calls[0]?.headers['content-type']).toBeUndefined()
  })

  it('escapes the id in the path', async () => {
    const server = fakeApi({ 'POST /trades/:id/execution': json(EXECUTED) })

    await failure(api.executeTrade('a/b c'))

    expect(server.calls[0]?.url).toBe('/trades/a%2Fb%20c/execution')
  })

  it('refuses an answer that is not this trade, Executed with an execution time', async () => {
    for (const answer of [TRADE, tradeJson({ id: 'other', bookingSequence: 1, symbol: 'A', side: 'Buy', quantity: '1', price: '1', notional: '1', executedAt: '2026-03-01T13:00:00.000Z' })]) {
      fakeApi({ 'POST /trades/:id/execution': json(answer) })
      expect((await failure(api.executeTrade('t1'))).kind).toBe('server')
      vi.unstubAllGlobals()
    }
  })

  it('turns a 409 invalid transition into a conflict with the server\'s explanation, and a 404 into not-found', async () => {
    fakeApi({ 'POST /trades/:id/execution': problem(409, { type: 'urn:trade-blotter:problem:invalid-transition', detail: 'Trade t1 is already executed.' }) })
    expect(await failure(api.executeTrade('t1'))).toMatchObject({ kind: 'conflict', message: 'Trade t1 is already executed.', problem: 'invalid-transition' })
    vi.unstubAllGlobals()

    fakeApi({ 'POST /trades/:id/execution': problem(404, { type: 'urn:trade-blotter:problem:trade-not-found', detail: 'No trade has the id t1.' }) })
    expect(await failure(api.executeTrade('t1'))).toMatchObject({ kind: 'not-found', problem: 'trade-not-found' })
  })

  it('turns a 409 position limit into a conflict that says the trade was not executed, and a 400 into a rejection', async () => {
    const detail = 'Trade t1 was not executed: The net quantity of BIG reached the position limit of 1e30. It stays Pending.'
    fakeApi({ 'POST /trades/:id/execution': problem(409, { type: 'urn:trade-blotter:problem:position-limit', detail, symbol: 'BIG' }) })
    expect(await failure(api.executeTrade('t1'))).toMatchObject({ kind: 'conflict', message: detail, problem: 'position-limit' })
    vi.unstubAllGlobals()

    fakeApi({ 'POST /trades/:id/execution': problem(400, { type: 'urn:trade-blotter:problem:invalid-execution', detail: 'Unexpected member x' }) })
    expect(await failure(api.executeTrade('t1'))).toMatchObject({ kind: 'rejected', problem: 'invalid-execution' })
  })
})

describe('API client: failures', () => {
  it.each([
    ['a 500 problem', problem(500, { detail: 'SQLITE_BUSY at C:/data/trades.db' })],
    ['a bare 500', { status: 500, body: '', contentType: 'text/plain' }],
    ['a 501', { status: 501, body: 'Not Implemented', contentType: 'text/plain' }],
  ])('reports %s as a server failure without its details', async (_name, response) => {
    fakeApi({ 'GET /trades': response })

    const error = await failure(api.listTrades())

    expect(error.kind).toBe('server')
    expect(error.message).toBe('The server could not complete the request. Try again in a moment.')
    expect(error.message).not.toContain('SQLITE')
  })

  it.each([
    // What the development and preview servers answer when the API is not running.
    ['a bare 502 from the frontend server', { status: 502, body: '', contentType: 'text/plain' }],
    ['a 502 page from another proxy', { status: 502, body: '<html>Bad gateway at 10.0.0.7</html>', contentType: 'text/html' }],
    ['a 503 while the API shuts down', { status: 503, body: '{"statusCode":503,"error":"Service Unavailable"}' }],
    ['a 504 gateway timeout', { status: 504, body: '', contentType: 'text/plain' }],
  ])('reports %s as the API being unavailable, without its details', async (_name, response) => {
    fakeApi({ 'POST /trades': response })

    const error = await failure(api.createTrade({ symbol: 'A', side: 'Buy', quantity: '1', price: '1' }))

    expect(error.kind).toBe('unavailable')
    expect(error.message).toBe('The API is not available. Check that it is running, and try again in a moment.')
  })

  it('reports an unreachable server as a network failure', async () => {
    fakeApi({ 'GET /positions': new TypeError('Failed to fetch') })

    const error = await failure(api.listPositions())

    expect(error.kind).toBe('network')
    expect(error.message).toContain('could not be reached')
  })

  it.each([
    ['not JSON', '<html>'],
    ['not a list', '{"trades":[]}'],
    ['a trade missing a field', '[{"id":"t1"}]'],
    ['a trade with a non-decimal quantity', TRADE.replace('"quantity":123456789012345.1234567891', '"quantity":"many"').replace(/^/, '[') + ']'],
    ['a trade with an unknown side', `[${TRADE.replace('"Buy"', '"Hold"')}]`],
  ])('refuses a response that is %s', async (_name, body) => {
    fakeApi({ 'GET /trades': json(body) })

    const error = await failure(api.listTrades())

    expect(error.kind).toBe('server')
    expect(error.message).toContain('does not understand')
  })
})

describe('API client: lists', () => {
  it('keeps the order the API sends', async () => {
    const newer = tradeJson({ id: 'b', bookingSequence: 2, symbol: 'B', side: 'Sell', quantity: '1', price: '1', notional: '1',
      executedAt: '2026-01-02T00:00:00.000Z' })
    const older = tradeJson({ id: 'a', bookingSequence: 1, symbol: 'A', side: 'Buy', quantity: '1', price: '1', notional: '1',
      executedAt: '2026-01-01T00:00:00.000Z' })
    fakeApi({ 'GET /trades': json(`[${newer},${older}]`) })

    expect((await api.listTrades()).map((trade) => trade.id)).toEqual(['b', 'a'])
  })

  it('reads positions with exact decimals', async () => {
    fakeApi({
      'GET /positions': json('[{"symbol":"AAPL","netQuantity":-0.1,"averageCost":3,"executedNetQuantity":-0.1,"pendingNetQuantity":0,"projectedNetQuantity":-0.1},' +
        '{"symbol":"MSFT","netQuantity":3,"averageCost":1.6666666666666666666666666666666666666666666666667,"executedNetQuantity":3,"pendingNetQuantity":0,"projectedNetQuantity":3}]'),
    })

    expect(await api.listPositions()).toEqual([
      { symbol: 'AAPL', netQuantity: '-0.1', averageCost: '3', executedNetQuantity: '-0.1', pendingNetQuantity: '0', projectedNetQuantity: '-0.1' },
      { symbol: 'MSFT', netQuantity: '3', averageCost: '1.6666666666666666666666666666666666666666666666667', executedNetQuantity: '3', pendingNetQuantity: '0', projectedNetQuantity: '3' },
    ])
  })
})

describe('API client: GET /trades query parameters', () => {
  it('requests plain /trades with no query, an empty one, or only empty values', async () => {
    const server = fakeApi({ 'GET /trades': json('[]') })

    await api.listTrades()
    await api.listTrades({})
    await api.listTrades({ symbol: '' })

    expect(server.calls.map((call) => call.url)).toEqual(['/trades', '/trades', '/trades'])
  })

  it('sends each parameter by its API name, in a fixed order, whatever order the query lists them', async () => {
    const server = fakeApi({ 'GET /trades': json('[]') })

    await api.listTrades({
      sortDirection: 'asc', sortBy: 'price', executedTo: '2026-03-09T03:59:59.999Z', executedFrom: '2026-03-08T05:00:00.000Z',
      side: 'Sell', symbol: 'ms',
    })

    const url = new URL(server.calls[0]?.url ?? '', 'http://localhost')
    expect(url.pathname).toBe('/trades')
    expect([...url.searchParams.entries()]).toEqual([
      ['symbol', 'ms'], ['side', 'Sell'], ['executedFrom', '2026-03-08T05:00:00.000Z'], ['executedTo', '2026-03-09T03:59:59.999Z'],
      ['sortBy', 'price'], ['sortDirection', 'asc'],
    ])
  })

  it('encodes values, so a symbol search cannot add or change parameters', async () => {
    const server = fakeApi({ 'GET /trades': json('[]') })

    await api.listTrades({ symbol: 'BRK B&side=Buy+%' })

    expect(server.calls[0]?.url).toBe('/trades?symbol=BRK+B%26side%3DBuy%2B%25')
    expect(new URL(server.calls[0]?.url ?? '', 'http://localhost').searchParams.get('symbol')).toBe('BRK B&side=Buy+%')
  })

  it('turns an invalid-query problem into a message for the trade list, with every reason in parameter order', async () => {
    fakeApi({
      'GET /trades': problem(400, {
        type: 'urn:trade-blotter:problem:invalid-query', title: 'Invalid query', detail: 'symbol must be at most 64 characters.',
        errors: { sortBy: ['sortBy must be one of executedAt, symbol, quantity, price, side, status, notional, createdAt, updatedAt, bookingSequence, id.'], symbol: ['symbol must be at most 64 characters.'] },
      }),
    })

    const error = await failure(api.listTrades({ symbol: 'A'.repeat(65) }))

    expect(error.kind).toBe('invalid-query')
    expect(error.message).toBe(
      'The filters were not accepted. symbol must be at most 64 characters. sortBy must be one of executedAt, symbol, quantity, price, side, status, notional, createdAt, updatedAt, bookingSequence, id.',
    )
  })

  it('reads a query rejection without an errors map as a plain rejection message', async () => {
    fakeApi({ 'GET /trades': problem(400, { type: 'urn:trade-blotter:problem:invalid-query', title: 'Invalid query' }) })

    expect(await failure(api.listTrades({ side: 'Buy' }))).toMatchObject({ kind: 'invalid-query', message: 'The filters were not accepted.' })
  })
})

describe('API client: GET /trades/page', () => {
  const trade = (id: string) => tradeJson({ id, bookingSequence: 1, symbol: 'A', side: 'Buy', quantity: '1', price: '1', notional: '1',
    executedAt: '2026-01-01T00:00:00.000Z' })

  it('always sends page and pageSize, after the filters and sort, which are sent as for GET /trades', async () => {
    const server = fakeApi({ 'GET /trades/page': pageJson([], { page: 3, pageSize: 25, totalCount: 0 }) })

    await api.listTradePage({ page: 3, pageSize: 25 })
    await api.listTradePage({ symbol: 'ms', side: 'Sell', sortBy: 'price', sortDirection: 'asc', page: 3, pageSize: 25 })
    await api.listTradePage({ symbol: 'MS', symbolMatch: 'exact', page: 3, pageSize: 25 })

    expect(server.calls.map((call) => call.url)).toEqual([
      '/trades/page?page=3&pageSize=25',
      '/trades/page?symbol=ms&side=Sell&sortBy=price&sortDirection=asc&page=3&pageSize=25',
      // symbolMatch right after symbol, in the API's own parameter order.
      '/trades/page?symbol=MS&symbolMatch=exact&page=3&pageSize=25',
    ])
  })

  it('reads the page, its numbers and its trades with exact decimals, in the order the API sends', async () => {
    fakeApi({ 'GET /trades/page': pageJson([TRADE, trade('b')], { page: 2, pageSize: 2, totalCount: 5 }) })

    const page = await api.listTradePage({ page: 2, pageSize: 2 })

    expect({ ...page, items: page.items.map((item) => item.id) }).toEqual({ items: ['t1', 'b'], page: 2, pageSize: 2, totalCount: 5, totalPages: 3 })
    expect(page.items[0]).toMatchObject({ quantity: '123456789012345.1234567891', price: '0.0000000001', notional: '12345.67890123451234567891' })
  })

  it('reads an empty result, and a page past the last, as pages without trades', async () => {
    const server = fakeApi({ 'GET /trades/page': pageJson([], { page: 1, pageSize: 50, totalCount: 0 }) })
    expect(await api.listTradePage({ page: 1, pageSize: 50 })).toEqual({ items: [], page: 1, pageSize: 50, totalCount: 0, totalPages: 0 })

    server.set('GET /trades/page', pageJson([], { page: 9, pageSize: 50, totalCount: 120 }))
    expect(await api.listTradePage({ page: 9, pageSize: 50 })).toEqual({ items: [], page: 9, pageSize: 50, totalCount: 120, totalPages: 3 })
  })

  it.each([
    ['not an object', '[]'],
    ['without items', '{"page":1,"pageSize":50,"totalCount":0,"totalPages":0}'],
    ['another page than asked for', '{"items":[],"page":2,"pageSize":50,"totalCount":0,"totalPages":0}'],
    ['another page size than asked for', '{"items":[],"page":1,"pageSize":25,"totalCount":0,"totalPages":0}'],
    ['a total of pages that does not fit the count', '{"items":[],"page":1,"pageSize":50,"totalCount":51,"totalPages":1}'],
    ['fewer trades than the page should hold', `{"items":[${trade('a')}],"page":1,"pageSize":50,"totalCount":2,"totalPages":1}`],
    ['more trades than the page should hold', `{"items":[${trade('a')},${trade('b')}],"page":1,"pageSize":50,"totalCount":1,"totalPages":1}`],
    ['trades past the last page', `{"items":[${trade('a')}],"page":1,"pageSize":50,"totalCount":0,"totalPages":0}`],
    ['a count that is not a whole number', '{"items":[],"page":1,"pageSize":50,"totalCount":1.5,"totalPages":1}'],
    ['a negative count', '{"items":[],"page":1,"pageSize":50,"totalCount":-1,"totalPages":0}'],
    ['a count no JavaScript number holds exactly', '{"items":[],"page":1,"pageSize":50,"totalCount":9007199254740993,"totalPages":180143985094820}'],
    ['a trade that is not a trade', '{"items":[{"id":"a"}],"page":1,"pageSize":50,"totalCount":1,"totalPages":1}'],
  ])('refuses a page that is %s', async (_name, body) => {
    fakeApi({ 'GET /trades/page': json(body) })

    const error = await failure(api.listTradePage({ page: 1, pageSize: 50 }))

    expect(error.kind).toBe('server')
    expect(error.message).toContain('does not understand')
  })

  it('reports invalid page parameters with the filters\' messages, page last', async () => {
    fakeApi({
      'GET /trades/page': problem(400, {
        type: 'urn:trade-blotter:problem:invalid-query', title: 'Invalid query',
        errors: { pageSize: ['pageSize must be a whole number from 1 to 100.'], side: ['side must be Buy or Sell.'] },
      }),
    })

    const error = await failure(api.listTradePage({ page: 1, pageSize: 500 }))

    expect(error).toMatchObject({ kind: 'invalid-query', message: 'The filters were not accepted. side must be Buy or Sell. pageSize must be a whole number from 1 to 100.' })
  })

  it('keeps GET /trades for every match, unchanged', async () => {
    const server = fakeApi({ 'GET /trades': json(`[${TRADE}]`) })

    expect((await api.listTrades({ side: 'Buy' })).map((item) => item.id)).toEqual(['t1'])
    expect(server.calls.map((call) => call.url)).toEqual(['/trades?side=Buy'])
  })

  it('refuses a Pending or Cancelled trade that carries an execution time, and an Executed trade without one', async () => {
    const row = (status: string, executedAt: string) =>
      `{"id":"t1","bookingSequence":1,"symbol":"A","side":"Buy","quantity":1,"price":1,"notional":1,"status":"${status}",` +
      `"executedAt":${executedAt},"createdAt":"2026-03-01T12:00:00.000Z","updatedAt":"2026-03-01T12:00:00.000Z",` +
      `"createdBy":"User","updatedBy":"User","originalTradeId":null,"cancellationReason":null,"cancellationTradeId":null}`

    fakeApi({ 'GET /trades': json(`[${row('Pending', '"2026-01-02T14:30:00.123Z"')}]`) })
    expect((await failure(api.listTrades())).kind).toBe('server')
    vi.unstubAllGlobals()

    fakeApi({ 'GET /trades': json(`[${row('Cancelled', '"2026-01-02T14:30:00.123Z"')}]`) })
    expect((await failure(api.listTrades())).kind).toBe('server')
    vi.unstubAllGlobals()

    fakeApi({ 'GET /trades': json(`[${row('Executed', 'null')}]`) })
    expect((await failure(api.listTrades())).kind).toBe('server')
  })
})

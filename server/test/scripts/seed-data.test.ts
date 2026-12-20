import { describe, expect, it } from 'vitest'

import { BENCHMARK_COUNT, BENCHMARK_SEED } from '../../scripts/review-context.ts'
import { createRandom, DATASET_VERSION, datasetFingerprint, DEFAULT_SEED, executedSeedTrades, generateLogicalTrades, generateTrades, PREVIOUS_DATASETS, seedRowText } from '../../scripts/seed-data.ts'
import { summariseTrades } from '../../scripts/trade-data.ts'
import { Dec } from '../../src/domain/decimal.ts'
import { calculatePositions } from '../../src/domain/position.ts'
import { calculateStatusPositions } from '../../src/domain/position-summary.ts'
import { compareTradeOrder, type Trade } from '../../src/domain/trade.ts'
import type { NewLifecycleTrade } from '../../src/domain/trade-status.ts'

/** The deterministic sample trades: every one valid, the same for the same seed, and varied enough to test with. */

const DECIMAL = /^(?:0|[1-9][0-9]*)(?:[.][0-9]*[1-9])?$/
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const booked = (trades: readonly { readonly symbol: string; readonly side: 'Buy' | 'Sell'; readonly quantity: Dec; readonly price: Dec; readonly executedAt: string; readonly bookingSequence: number }[]): Trade[] =>
  trades.map((trade) => ({
    id: `seed-${String(trade.bookingSequence)}`, bookingSequence: trade.bookingSequence, symbol: trade.symbol, side: trade.side,
    quantity: trade.quantity, price: trade.price, executedAt: trade.executedAt as Trade['executedAt'], createdAt: trade.executedAt as Trade['createdAt'], updatedAt: trade.executedAt as Trade['updatedAt'],
  }))

describe('scripts: generated sample trades', () => {
  it('are the same for the same count and seed, and differ for another seed', () => {
    const first = generateTrades(500, 'repeatable').map(seedRowText)

    expect(generateTrades(500, 'repeatable').map(seedRowText)).toEqual(first)
    expect(generateTrades(500, 'other').map(seedRowText)).not.toEqual(first)
    expect(generateTrades(500).map(seedRowText)).toEqual(generateTrades(500, DEFAULT_SEED).map(seedRowText))
  })

  const generated = new Map<number, NewLifecycleTrade[]>()
  const trades = (count: number): NewLifecycleTrade[] => {
    const cached = generated.get(count) ?? generateTrades(count)
    generated.set(count, cached)
    return cached
  }

  it.each([100, 1_000, 10_000, 25_000])('gives %i logical trades, booked Pending and then executed or cancelled where they are final', (count) => {
    const logical = generateLogicalTrades(count)
    const rows = trades(count).map(seedRowText)
    const problems = rows.flatMap((row) => [
      UUID_V4.test(row.id) ? [] : [`id ${row.id}`],
      DECIMAL.test(row.quantity) && DECIMAL.test(row.price) ? [] : [`decimals ${row.quantity} ${row.price}`],
      [row.createdAt, row.updatedAt].every((time) => TIMESTAMP.test(time)) ? [] : [`times of ${row.id}`],
      row.executedAt === '' || TIMESTAMP.test(row.executedAt) ? [] : [`execution of ${row.id}`],
    ].flat())

    expect(logical).toHaveLength(count)
    expect(logical.every((trade) => trade.booked.status === 'Pending' && trade.booked.executedAt === null)).toBe(true)
    expect(logical.filter((trade) => trade.status === 'Executed').every((trade) => trade.finished.executedAt !== null && trade.finished.createdAt < trade.finished.executedAt)).toBe(true)
    expect(logical.filter((trade) => trade.status === 'Cancelled').every((trade) => trade.cancellation !== undefined && trade.finished.status === 'Cancelled')).toBe(true)
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length)
    expect(problems).toEqual([])
    if (count >= 3) {
      expect(logical.some((trade) => trade.status === 'Pending')).toBe(true)
      expect(logical.some((trade) => trade.status === 'Cancelled')).toBe(true)
      expect(logical.some((trade) => trade.status === 'Executed')).toBe(true)
    }
    if (count >= 100) {
      const ms = calculatePositions(executedSeedTrades(count)).find((position) => position.symbol === 'MS')
      expect(ms).toBeDefined()
      expect(ms?.netQuantity.isZero()).toBe(false)
    }
  }, 60_000)

  it.each([100, 1_000, 10_000, 25_000])('open, increase, reduce, close and cross positions, with repeated values for sorting (%i trades)', (count) => {
    const executed = executedSeedTrades(count)
    const summary = summariseTrades(booked(executed))

    expect(Object.values(summary.changes).every((times) => times > 0)).toBe(true)
    expect(summary.distinctQuantities).toBeLessThan(count)
    expect(summary.distinctPrices).toBeLessThan(count)
    expect(summary.buys).toBeGreaterThan(executed.length / 4)
    expect(summary.sells).toBeGreaterThan(executed.length / 4)
    if (count >= 1_000) expect(summary.symbols).toBeGreaterThanOrEqual(20)
  }, 60_000)

  it('covers many symbols, small prices with ten decimal places, and quantities shared by many trades', () => {
    const sample = generateLogicalTrades(10_000)
    const quantities = new Map<string, number>()
    for (const trade of sample) quantities.set(trade.finished.quantity.toFixed(), (quantities.get(trade.finished.quantity.toFixed()) ?? 0) + 1)

    expect(new Set(sample.map((trade) => trade.finished.symbol)).size).toBeGreaterThan(150)
    expect(sample.some((trade) => trade.finished.price.decimalPlaces() === 10)).toBe(true)
    expect(sample.some((trade) => trade.finished.quantity.decimalPlaces() > 0)).toBe(true)
    expect(Math.max(...quantities.values())).toBeGreaterThan(200)
    expect(sample.filter((trade) => trade.finished.price.toFixed() === '100').length).toBeGreaterThan(10)
  })

  it('refuses a count that is not a positive integer', () => {
    for (const count of [0, -1, 1.5, Number.NaN]) expect(() => generateTrades(count)).toThrow(RangeError)
  })

  it('draws the same numbers on every run from the same seed', () => {
    const random = createRandom('fixed')
    const again = createRandom('fixed')

    expect(Array.from({ length: 5 }, () => random.next())).toEqual(Array.from({ length: 5 }, () => again.next()))
    expect(createRandom('fixed').uuid()).toMatch(UUID_V4)
  })
})

describe('scripts: the reviewer\'s benchmark dataset (version 3)', () => {
  const benchmark = generateTrades(BENCHMARK_COUNT, BENCHMARK_SEED)
  const executed = executedSeedTrades(BENCHMARK_COUNT, BENCHMARK_SEED)
  const positions = calculatePositions(executed)
  const perSymbol = new Map<string, number>()
  for (const trade of generateLogicalTrades(BENCHMARK_COUNT, BENCHMARK_SEED)) perSymbol.set(trade.finished.symbol, (perSymbol.get(trade.finished.symbol) ?? 0) + 1)

  it('is exactly 25,000 logical trades, the same on every run, with a pinned identity', () => {
    expect(generateLogicalTrades(BENCHMARK_COUNT, BENCHMARK_SEED)).toHaveLength(25_000)
    expect(DATASET_VERSION).toBe(3)
    const fingerprint = datasetFingerprint(benchmark.map(seedRowText))
    expect(datasetFingerprint(generateTrades(BENCHMARK_COUNT, BENCHMARK_SEED).map(seedRowText))).toBe(fingerprint)
    expect(fingerprint).toBe('aea7d3cc3895a341de598ff72520a0cd562396a016595c5e91a415d02b7dc3e0')
    expect(PREVIOUS_DATASETS.map((known) => known.version)).toEqual([1, 1, 2, 2])
    expect(PREVIOUS_DATASETS.some((known) => known.fingerprint === fingerprint)).toBe(false)
  }, 60_000)

  it('leaves 162 open Executed positions and lists 179 symbols, 17 of them with only Pending trades', () => {
    expect(positions).toHaveLength(162)
    const listed = calculateStatusPositions(generateLogicalTrades(BENCHMARK_COUNT, BENCHMARK_SEED).flatMap((trade) =>
      trade.cancellation === undefined ? [trade.finished] : [trade.finished, trade.cancellation]).map((trade, index) => ({ ...trade, bookingSequence: index + 1 })))
    expect(listed).toHaveLength(179)
    expect(listed.filter((position) => position.executedNet.isZero()).length).toBe(17)
  })

  it('leaves at least 120 open positions, long and short, calculated from the Executed trades', () => {
    expect(positions.length).toBeGreaterThanOrEqual(120)
    const long = positions.filter((position) => position.netQuantity.isPositive()).length
    const short = positions.filter((position) => position.netQuantity.isNegative()).length
    expect(long + short).toBe(positions.length)
    expect(Math.min(long, short)).toBeGreaterThan(positions.length / 4)
    expect(perSymbol.size).toBeGreaterThan(positions.length)
    const ms = positions.find((position) => position.symbol === 'MS')
    expect(ms?.netQuantity.isZero()).toBe(false)
  })

  it('has quantities and average costs that differ, fractional ones among them, which need exact decimals', () => {
    expect(new Set(positions.map((position) => position.netQuantity.toFixed())).size).toBeGreaterThan(100)
    expect(new Set(positions.map((position) => position.averageCost.toFixed())).size).toBeGreaterThan(positions.length - 5)
    expect(positions.filter((position) => position.netQuantity.decimalPlaces() > 0).length).toBeGreaterThan(20)
    expect(positions.filter((position) => position.averageCost.decimalPlaces() > 10).length).toBeGreaterThan(20)
    expect(positions.some((position) => position.averageCost.toFixed().replace(/[-.]/g, '').replace(/^0+/, '').length > 17)).toBe(true)
  })

  it('has positions whose net quantity and average cost agree with a calculation made here, trade by trade', () => {
    const ordered = [...booked(executed)].sort(compareTradeOrder)
    const expected = new Map<string, { net: Dec; cost: Dec }>()
    for (const trade of ordered) {
      const now = expected.get(trade.symbol) ?? { net: new Dec(0), cost: new Dec(0) }
      const signed = trade.side === 'Buy' ? trade.quantity : trade.quantity.negated()
      const net = now.net.plus(signed)
      let cost: Dec
      if (net.isZero()) cost = new Dec(0)
      else if (now.net.isZero() || now.net.isPositive() !== net.isPositive()) cost = trade.price
      else if (now.net.isPositive() === signed.isPositive()) cost = now.net.abs().times(now.cost).plus(trade.quantity.times(trade.price)).dividedBy(net.abs())
      else cost = now.cost
      expected.set(trade.symbol, { net, cost })
    }
    const open = [...expected].filter(([, value]) => !value.net.isZero())
    expect(positions.map((position) => position.symbol)).toEqual(open.map(([symbol]) => symbol).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
    for (const position of positions) {
      const want = expected.get(position.symbol)
      expect(position.netQuantity.toFixed(), position.symbol).toBe(want?.net.toFixed())
      expect(position.averageCost.toFixed(), position.symbol).toBe(want?.cost.toFixed())
    }
  })

  it('gives symbols very different numbers of trades: many over 100, for several pages, and a few that fit on one', () => {
    const counts = [...perSymbol.values()]
    expect(counts.filter((count) => count > 100).length).toBeGreaterThanOrEqual(50)
    expect(counts.filter((count) => count > 1_000).length).toBeGreaterThan(0)
    expect(counts.filter((count) => count <= 25).length).toBeGreaterThanOrEqual(5)
    for (const symbol of ['MS', 'MSFT', 'MSTR']) expect(perSymbol.get(symbol)).toBeGreaterThan(100)
    expect(positions.filter((position) => position.symbol.includes('MS')).length).toBeGreaterThanOrEqual(2)
  })
})

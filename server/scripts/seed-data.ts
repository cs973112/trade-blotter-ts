import { createHash } from 'node:crypto'

import { Dec, decimalText, type Dec as Decimal } from '../src/domain/decimal.ts'
import { DEFAULT_SYMBOL_MAX_LENGTH } from '../src/domain/symbol.ts'
import { toUtcTimestamp, type UtcTimestamp } from '../src/domain/timestamp.ts'
import { validateTradeRequest, type TradeSide } from '../src/domain/trade.ts'
import {
  bookTrade, cancelTrade, executeTrade, type NewLifecycleTrade, type TradeStatus,
} from '../src/domain/trade-status.ts'

/**
 * Deterministic sample trades for trying the application with realistic volumes. The same count
 * and seed always give the same trades: ids, timestamps and every digit.
 *
 * `--count` is the number of logical trades. Each is booked Pending through the domain's own
 * rules, then left Pending, executed, or cancelled, so Executed and Cancelled trades have the
 * Pending booking that produced them. The generator tracks only each symbol's Executed net, to
 * choose quantities that open, increase, reduce, close or cross a position; average costs and
 * the position limit are left to the domain (see summariseTrades in trade-data.ts, which checks
 * them). When the count is at least 100, MS is present and its Executed net is not zero.
 */

export const DEFAULT_SEED = 'trade-blotter'

/**
 * The version of the dataset this generator makes. It changes whenever the same count and seed
 * would give other trades, so a database seeded by an earlier version is recognised as such (see
 * DATASET_FINGERPRINTS and review-data.ts) rather than trusted for its count.
 *
 *   1: 24 symbols (18 open positions in the 25,000-trade benchmark).
 *   2: 181 symbols, some traded thousands of times and some a handful (167 open positions in the
 *      25,000-trade benchmark, long and short).
 *   3: the same symbols, with Pending and Cancelled trades as well as Executed ones. Each Executed
 *      or Cancelled trade is booked Pending first. MS keeps a non-zero Executed net when the
 *      count is at least 100. The 25,000-trade benchmark leaves 162 open Executed positions
 *      (88 long and 74 short) and lists 179 symbols, 17 of them with only Pending trades.
 */
export const DATASET_VERSION = 3

/** The execution window: two years spanning several daylight-saving changes. */
const FIRST_EXECUTION = Date.parse('2025-01-02T14:30:00.000Z')
const LAST_EXECUTION = Date.parse('2026-10-30T20:00:00.000Z')

/**
 * Symbols with a typical price and the decimal places their prices use, the most traded first.
 * MS, MSFT and MSTR share letters, for partial searches; BRK.B and BF.B have punctuation; SOFI,
 * PNNY and TINY have small prices with many decimal places.
 */
const SYMBOLS: readonly (readonly [symbol: string, price: string, places: number])[] = [
  ['AAPL', '189.5', 2], ['MSFT', '415.25', 2], ['AMZN', '178.75', 2], ['GOOGL', '152.1', 2], ['META', '480', 2],
  ['NVDA', '875.4', 2], ['TSLA', '182.6', 2], ['BRK.B', '408.3', 2], ['JPM', '195.2', 2], ['V', '276.9', 2],
  ['MA', '462.15', 2], ['MS', '93.4', 2], ['MSTR', '1510', 2], ['XOM', '113.4', 2], ['JNJ', '156.7', 2],
  ['WMT', '60.35', 2], ['KO', '60.1', 2], ['PEP', '170.25', 2], ['DIS', '111.6', 2], ['NFLX', '612.9', 2],
  ['ORCL', '125.5', 2], ['SOFI', '7.8525', 4], ['PNNY', '0.012345', 6], ['TINY', '0.0000004321', 10],
  ['AMD', '178.6', 2], ['AVGO', '1320.4', 2], ['ADBE', '492.3', 2], ['CRM', '298.75', 2], ['CSCO', '49.8', 2],
  ['INTC', '43.15', 2], ['QCOM', '168.9', 2], ['TXN', '172.4', 2], ['IBM', '187.6', 2], ['NOW', '762.1', 2],
  ['INTU', '650.2', 2], ['AMAT', '205.7', 2], ['MU', '112.35', 2], ['LRCX', '940.5', 2], ['KLAC', '690.25', 2],
  ['ADI', '197.8', 2], ['PANW', '305.6', 2], ['SNPS', '575.9', 2], ['CDNS', '303.2', 2], ['ANET', '290.45', 2],
  ['UBER', '76.2', 2], ['ABNB', '160.35', 2], ['SHOP', '76.9', 2], ['SQ', '79.4', 2], ['PYPL', '64.8', 2],
  ['BAC', '37.6', 2], ['WFC', '57.9', 2], ['C', '62.45', 2], ['GS', '455.3', 2], ['SCHW', '73.1', 2],
  ['BLK', '815.6', 2], ['AXP', '228.4', 2], ['USB', '43.2', 2], ['PNC', '155.8', 2], ['TFC', '38.9', 2],
  ['COF', '139.25', 2], ['SPGI', '425.7', 2], ['ICE', '137.4', 2], ['CME', '210.6', 2], ['MMC', '204.15', 2],
  ['CB', '257.8', 2], ['PGR', '209.3', 2], ['AIG', '75.1', 2], ['MET', '72.6', 2], ['PRU', '115.9', 2],
  ['UNH', '492.5', 2], ['LLY', '772.3', 2], ['PFE', '27.85', 2], ['MRK', '129.6', 2], ['ABBV', '162.4', 2],
  ['TMO', '578.2', 2], ['ABT', '113.7', 2], ['DHR', '249.9', 2], ['BMY', '50.65', 2], ['AMGN', '275.3', 2],
  ['GILD', '73.25', 2], ['CVS', '73.8', 2], ['CI', '336.4', 2], ['ELV', '515.2', 2], ['ISRG', '388.6', 2],
  ['VRTX', '418.9', 2], ['REGN', '962.5', 2], ['ZTS', '168.3', 2], ['MDT', '82.4', 2], ['SYK', '338.75', 2],
  ['CVX', '157.3', 2], ['COP', '126.4', 2], ['SLB', '52.6', 2], ['EOG', '127.85', 2], ['OXY', '62.3', 2],
  ['PSX', '160.2', 2], ['MPC', '182.4', 2], ['VLO', '165.7', 2], ['KMI', '18.45', 2], ['WMB', '38.9', 2],
  ['HD', '348.6', 2], ['LOW', '232.4', 2], ['COST', '725.3', 2], ['TGT', '168.9', 2], ['NKE', '93.6', 2],
  ['SBUX', '87.2', 2], ['MCD', '279.4', 2], ['CMG', '2915.5', 2], ['BKNG', '3510.25', 2], ['MAR', '245.6', 2],
  ['HLT', '209.4', 2], ['F', '12.15', 2], ['GM', '44.3', 2], ['TM', '235.8', 2], ['HMC', '33.6', 2],
  ['PG', '160.9', 2], ['CL', '89.4', 2], ['KMB', '128.3', 2], ['MDLZ', '70.15', 2], ['GIS', '67.9', 2],
  ['K', '57.3', 2], ['HSY', '193.4', 2], ['STZ', '264.2', 2], ['BF.B', '52.75', 2], ['PM', '91.6', 2],
  ['MO', '42.35', 2], ['CAT', '338.2', 2], ['DE', '392.6', 2], ['HON', '197.4', 2], ['GE', '157.3', 2],
  ['BA', '183.9', 2], ['LMT', '458.7', 2], ['RTX', '101.25', 2], ['NOC', '462.8', 2], ['GD', '286.4', 2],
  ['UPS', '146.8', 2], ['FDX', '262.3', 2], ['UNP', '238.9', 2], ['CSX', '35.6', 2], ['NSC', '242.15', 2],
  ['MMM', '93.2', 2], ['EMR', '107.6', 2], ['ETN', '308.4', 2], ['ITW', '258.3', 2], ['PH', '548.9', 2],
  ['NEE', '64.2', 2], ['DUK', '96.8', 2], ['SO', '70.45', 2], ['D', '48.6', 2], ['AEP', '84.3', 2],
  ['T', '17.2', 2], ['VZ', '40.15', 2], ['TMUS', '163.4', 2], ['CMCSA', '41.3', 2], ['CHTR', '275.6', 2],
  ['AMT', '192.3', 2], ['PLD', '118.6', 2], ['CCI', '98.4', 2], ['EQIX', '780.2', 2], ['SPG', '148.9', 2],
  ['LIN', '459.3', 2], ['SHW', '305.8', 2], ['APD', '238.4', 2], ['ECL', '228.6', 2], ['NEM', '35.85', 2],
  ['FCX', '47.3', 2], ['NUE', '186.2', 2], ['DOW', '57.4', 2], ['DD', '76.9', 2], ['PPG', '141.2', 2],
]

/**
 * Thinly traded symbols, each about a dozen times in 25,000 trades: lists that fit on one page,
 * beside the many that need several. Penny prices with up to six decimal places.
 */
const THIN_SYMBOLS: readonly (readonly [symbol: string, price: string, places: number])[] = [
  ['ACME', '3.2175', 4], ['BOLT', '0.4825', 4], ['CRAB', '12.375', 3], ['DUNE', '0.091234', 6], ['EMBR', '1.0625', 4],
  ['FJORD', '27.5', 2], ['GLYPH', '0.5', 2], ['HALO', '8.125', 3], ['IRIS', '0.003125', 6], ['JADE', '45.875', 3],
  ['KELP', '2.25', 2], ['LUMEN', '0.0625', 4],
]

/** The share of trades in the thinly traded symbols, all together. */
const THIN_SHARE = 0.006

/** Quantities that recur, so sorting by quantity meets many ties; and a few fractional ones. */
const LOTS = ['1', '5', '10', '25', '50', '100', '200', '250', '500', '1000'] as const
const FRACTIONS = ['0.5', '2.75', '12.125', '0.001'] as const

/** The share of trades executed at the same time as the trade before. */
const REPEAT_TIME = 0.12

/** A price several symbols can share, for ties across symbols when sorting by price. */
const SHARED_PRICE = '100'

/**
 * A small seeded generator (xmur3 to hash the seed, sfc32 to generate): fast, and the same on
 * every platform and Node.js version, unlike Math.random.
 */
export function createRandom(seed: string) {
  let h = 1779033703 ^ seed.length
  for (let index = 0; index < seed.length; index++) {
    h = Math.imul(h ^ seed.charCodeAt(index), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  const nextSeed = (): number => {
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return (h ^= h >>> 16) >>> 0
  }
  let a = nextSeed(), b = nextSeed(), c = nextSeed(), d = nextSeed()
  const next = (): number => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0
    let t = (a + b) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (c << 21) | (c >>> 11)
    d = (d + 1) | 0
    t = (t + d) | 0
    c = (c + t) | 0
    return (t >>> 0) / 4294967296
  }
  const integer = (below: number): number => Math.floor(next() * below)
  return {
    /** In [0, 1). */
    next,
    /** An integer in [0, below). */
    integer,
    chance: (probability: number): boolean => next() < probability,
    pick: <T>(items: readonly T[]): T => {
      const item = items[integer(items.length)]
      if (item === undefined) throw new Error('cannot pick from an empty list')
      return item
    },
    /** A version 4 UUID, from this generator's bytes. */
    uuid: (): string => {
      const bytes = Array.from({ length: 16 }, () => integer(256))
      bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
      bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
      const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    },
  }
}

type Random = ReturnType<typeof createRandom>

interface SymbolState {
  readonly symbol: string
  readonly places: number
  /** The price drifts from here, a small step at a time. */
  price: Decimal
  lastPrice: string | undefined
  /** Signed: positive long, negative short. */
  net: Decimal
}

const ZERO = new Dec(0)

const ALL_SYMBOLS = [...SYMBOLS, ...THIN_SYMBOLS]

function nextPrice(state: SymbolState, random: Random): string {
  if (state.lastPrice !== undefined && random.chance(0.2)) return state.lastPrice
  if (random.chance(0.03)) return SHARED_PRICE
  // A random walk of up to 2% a trade, kept within half and twice the starting level.
  const step = new Dec(random.integer(401) - 200).dividedBy(10_000)
  const moved = state.price.times(step.plus(1))
  const start = new Dec(ALL_SYMBOLS.find(([symbol]) => symbol === state.symbol)?.[1] ?? '1')
  state.price = Dec.max(start.dividedBy(2), Dec.min(start.times(2), moved))
  const rounded = state.price.toDecimalPlaces(state.places, Dec.ROUND_HALF_EVEN)
  const price = rounded.isZero() ? new Dec(1).dividedBy(new Dec(10).pow(state.places)) : rounded
  return decimalText(price)
}

function lot(random: Random): Decimal {
  return new Dec(random.chance(0.1) ? random.pick(FRACTIONS) : random.pick(LOTS))
}

/** The side and quantity of the next trade for a symbol, by what it should do to the position. */
function nextOrder(state: SymbolState, random: Random): { side: TradeSide; quantity: Decimal } {
  const held = state.net.abs()
  if (held.isZero()) return { side: random.chance(0.5) ? 'Buy' : 'Sell', quantity: lot(random) }
  const same: TradeSide = state.net.isPositive() ? 'Buy' : 'Sell'
  const opposite: TradeSide = same === 'Buy' ? 'Sell' : 'Buy'
  // Large positions are wound down more often than they are grown.
  const roll = random.next() + (held.gt(20_000) ? 0.3 : 0)
  if (roll < 0.3) return { side: same, quantity: lot(random) } // increase
  if (roll < 0.6) {
    const smaller = [...LOTS, ...FRACTIONS].map((text) => new Dec(text)).filter((quantity) => quantity.lt(held))
    if (smaller.length > 0) return { side: opposite, quantity: random.pick(smaller) } // reduce
  }
  if (roll < 0.7) return { side: opposite, quantity: held } // close
  return { side: opposite, quantity: held.plus(lot(random)) } // cross
}

/** One logical sample trade, already taken through the booking workflow. */
export interface SeedLogicalTrade {
  readonly booked: NewLifecycleTrade
  readonly status: TradeStatus
  readonly finished: NewLifecycleTrade
  readonly cancellation: NewLifecycleTrade | undefined
}

function stamp(ms: number): ReturnType<typeof toUtcTimestamp> {
  return toUtcTimestamp(new Date(ms))
}

function statusFor(index: number, count: number, random: Random): TradeStatus {
  if (count < 3) return index === 0 ? 'Executed' : 'Pending'
  if (index === 0) return 'Pending'
  if (index === 1) return 'Cancelled'
  const roll = random.next()
  if (roll < 0.04) return 'Pending'
  if (roll < 0.08) return 'Cancelled'
  return 'Executed'
}

function withoutSequence(trade: NewLifecycleTrade & { readonly bookingSequence: number }): NewLifecycleTrade {
  return {
    id: trade.id, symbol: trade.symbol, side: trade.side, quantity: trade.quantity, price: trade.price, status: trade.status,
    executedAt: trade.executedAt, createdAt: trade.createdAt, updatedAt: trade.updatedAt, createdBy: trade.createdBy, updatedBy: trade.updatedBy,
    originalTradeId: trade.originalTradeId, cancellationReason: trade.cancellationReason,
  }
}

function finishTrade(booked: NewLifecycleTrade, status: TradeStatus, at: number, random: Random): SeedLogicalTrade {
  const stored = { ...booked, bookingSequence: 0 }
  if (status === 'Pending') return { booked, status, finished: booked, cancellation: undefined }
  if (status === 'Executed') {
    const executed = executeTrade(stored, { now: stamp(at) })
    if (!executed.ok) throw new Error(`Generated an unexecutable trade (${executed.message}); this is a bug in the seeder.`)
    return { booked, status, finished: withoutSequence(executed.trade), cancellation: undefined }
  }
  const cancelled = cancelTrade(stored, { reason: 'Sample cancellation' }, { id: random.uuid(), now: stamp(at) })
  if (!cancelled.ok) throw new Error(`Generated an uncancellable trade (${cancelled.message}); this is a bug in the seeder.`)
  return { booked, status, finished: withoutSequence(cancelled.original), cancellation: cancelled.cancellation }
}

function bookSample(state: SymbolState, side: TradeSide, quantity: Decimal, price: string, bookedAt: number, random: Random): NewLifecycleTrade {
  const result = validateTradeRequest(
    { symbol: state.symbol, side, quantity: decimalText(quantity), price },
    { symbolMaxLength: DEFAULT_SYMBOL_MAX_LENGTH },
  )
  if (!result.ok) throw new Error(`Generated an invalid trade (${JSON.stringify(result.errors)}); this is a bug in the seeder.`)
  return bookTrade(result.value, { id: random.uuid(), now: stamp(bookedAt) })
}

function msNet(trades: readonly SeedLogicalTrade[]): Decimal {
  return trades.reduce((net, trade) => {
    if (trade.status !== 'Executed' || trade.finished.symbol !== 'MS') return net
    return net.plus(trade.finished.side === 'Buy' ? trade.finished.quantity : trade.finished.quantity.negated())
  }, ZERO)
}

/**
 * `count` logical trades, booked between 2025-01-02 and 2026-10-30. About one in eight shares
 * its booking time with the trade before it. Each Executed trade is executed a minute after it
 * was booked; each Cancelled trade is cancelled two minutes after it was booked.
 */
export function generateLogicalTrades(count: number, seed: string = DEFAULT_SEED): SeedLogicalTrade[] {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`The count must be a positive integer, got ${String(count)}.`)
  const random = createRandom(`${seed}:v${String(DATASET_VERSION)}:${String(count)}`)
  const toState = ([symbol, price, places]: readonly [string, string, number]): SymbolState => ({ symbol, places, price: new Dec(price), lastPrice: undefined, net: ZERO })
  const states = SYMBOLS.map(toState)
  const thin = THIN_SYMBOLS.map(toState)
  const averageStep = (LAST_EXECUTION - FIRST_EXECUTION) / count / (1 - REPEAT_TIME)
  const trades: SeedLogicalTrade[] = []
  let bookedAt = FIRST_EXECUTION

  for (let index = 0; index < count; index++) {
    if (index > 0 && !random.chance(REPEAT_TIME)) {
      bookedAt = Math.min(LAST_EXECUTION - 120_000, bookedAt + Math.round(random.next() * 2 * averageStep / 1000) * 1000 + (random.chance(0.1) ? random.integer(1000) : 0))
    }
    const status = statusFor(index, count, random)
    const state = random.chance(THIN_SHARE) ? random.pick(thin) : states[Math.floor(states.length * random.next() ** 2.2)] ?? states[0]
    if (state === undefined) throw new Error('no symbols')
    const { side, quantity } = status === 'Executed' ? nextOrder(state, random) : { side: random.chance(0.5) ? 'Buy' as const : 'Sell' as const, quantity: lot(random) }
    const price = nextPrice(state, random)
    const booked = bookSample(state, side, quantity, price, bookedAt, random)
    const finishedAt = bookedAt + (status === 'Cancelled' ? 120_000 : 60_000)
    trades.push(finishTrade(booked, status, finishedAt, random))
    state.lastPrice = price
    if (status === 'Executed') state.net = state.net.plus(side === 'Buy' ? quantity : quantity.negated())
  }

  if (count >= 100 && msNet(trades).isZero()) {
    const ms = states.find((state) => state.symbol === 'MS')
    const lastExecuted = [...trades].reverse().find((trade) => trade.status === 'Executed')
    if (ms !== undefined && lastExecuted !== undefined) {
      const booked = bookSample(ms, 'Buy', new Dec('10'), nextPrice(ms, random), Date.parse(lastExecuted.booked.createdAt), random)
      const replacement = finishTrade(booked, 'Executed', Date.parse(booked.createdAt) + 60_000, random)
      const at = trades.lastIndexOf(lastExecuted)
      trades[at] = replacement
    }
  }
  return trades
}

/** Physical rows in booking order: each logical trade, then its cancellation row when it has one. */
export function generateTrades(count: number, seed: string = DEFAULT_SEED): NewLifecycleTrade[] {
  return generateLogicalTrades(count, seed).flatMap((trade) => trade.cancellation === undefined ? [trade.finished] : [trade.finished, trade.cancellation])
}

/** Executed logical trades, with booking sequences in insertion order, for position calculations. */
export function executedSeedTrades(count: number, seed: string = DEFAULT_SEED): { readonly symbol: string; readonly side: TradeSide; readonly quantity: Decimal; readonly price: Decimal; readonly executedAt: UtcTimestamp; readonly bookingSequence: number }[] {
  return generateTrades(count, seed).flatMap((trade, index) => trade.status === 'Executed' && trade.executedAt !== null
    ? [{ symbol: trade.symbol, side: trade.side, quantity: trade.quantity, price: trade.price, executedAt: trade.executedAt, bookingSequence: index + 1 }]
    : [])
}

/**
 * A dataset's identity: SHA-256 of its physical rows in booking order, one line each with its
 * position in that order and every stored field. readSnapshot fingerprints the same rows in the
 * same order, using each row's booking sequence rather than its position in the list.
 */
export function datasetFingerprint(trades: readonly StoredTradeText[]): string {
  const hash = createHash('sha256')
  trades.forEach((t, index) => {
    hash.update(`${String(index + 1)}|${t.id}|${t.symbol}|${t.side}|${t.quantity}|${t.price}|${t.executedAt}|${t.createdAt}|${t.updatedAt}|${t.status ?? ''}|${t.originalTradeId ?? ''}\n`)
  })
  return hash.digest('hex')
}

/** Dataset version 2's fingerprint: the fields that version stored, without lifecycle. */
export function legacyDatasetFingerprint(trades: readonly StoredTradeText[]): string {
  const hash = createHash('sha256')
  trades.forEach((t, index) => {
    hash.update(`${String(index + 1)}|${t.id}|${t.symbol}|${t.side}|${t.quantity}|${t.price}|${t.executedAt}|${t.createdAt}|${t.updatedAt}\n`)
  })
  return hash.digest('hex')
}

/** A trade's fields as stored, all text: what a generated trade stores, and what a database holds. */
export interface StoredTradeText {
  readonly id: string
  readonly symbol: string
  readonly side: string
  readonly quantity: string
  readonly price: string
  readonly executedAt: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly status?: string
  readonly originalTradeId?: string | null
}

/**
 * Datasets earlier versions of this generator made for the reviewer workflow, by fingerprint, so
 * a database holding one is named for what it is. Recorded from version 1 before it was replaced.
 */
export const PREVIOUS_DATASETS: readonly { readonly version: number; readonly seed: string; readonly count: number; readonly fingerprint: string }[] = [
  { version: 1, seed: 'trade-blotter', count: 25_000, fingerprint: '6c9f755de89dce237b070de1ef3249e2ccfdaebce4390ac136fd33e8d467ec38' },
  { version: 1, seed: 'trade-blotter-scratch', count: 120, fingerprint: 'f44f32e2e5f1172cf407bed5660f590475cf208b5a046a9a7f08d6be85b418ac' },
  { version: 2, seed: 'trade-blotter', count: 25_000, fingerprint: '34f76ee8bb722c7f5e8af1645025b0cb28839b6d59269709aee5d349c6548885' },
  { version: 2, seed: 'trade-blotter-scratch', count: 120, fingerprint: 'e2e2d238e8623ec899e44282c42a6f21aef083abdbea7cf1bda7c4f476048b0e' },
]

/** The stored text of one generated physical row, for fingerprints and comparisons. */
export function seedRowText(trade: NewLifecycleTrade): StoredTradeText {
  return {
    id: trade.id, symbol: trade.symbol, side: trade.side, quantity: decimalText(trade.quantity), price: decimalText(trade.price),
    executedAt: trade.executedAt ?? '', createdAt: trade.createdAt, updatedAt: trade.updatedAt, status: trade.status, originalTradeId: trade.originalTradeId,
  }
}

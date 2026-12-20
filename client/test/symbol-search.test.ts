import { describe, expect, it } from 'vitest'

import type { Position } from '../src/api/contracts.ts'
import { filterPositions, symbolMatches } from '../src/lib/symbol-search.ts'

const position = (symbol: string): Position => ({
  symbol, netQuantity: '1', averageCost: '1', executedNetQuantity: '1', pendingNetQuantity: '0', projectedNetQuantity: '1',
})

describe('symbol search', () => {
  it('matches any part of a symbol, any case, unless Exact symbol is on', () => {
    expect(symbolMatches('MSFT', 'ms', 'contains')).toBe(true)
    expect(symbolMatches('MSTR', 'ms', 'contains')).toBe(true)
    expect(symbolMatches('MS', 'ms', 'contains')).toBe(true)
    expect(symbolMatches('AAPL', 'ms', 'contains')).toBe(false)
    expect(symbolMatches('MSFT', 'MS', 'exact')).toBe(false)
    expect(symbolMatches('MSTR', 'MS', 'exact')).toBe(false)
    expect(symbolMatches('MS', 'ms', 'exact')).toBe(true)
    expect(symbolMatches('MSFT', '  ', 'exact')).toBe(true)
  })

  it('filters positions independently of other grids: MS never lists MSFT or MSTR when exact', () => {
    const positions = [position('MS'), position('MSFT'), position('MSTR'), position('AMS')]
    expect(filterPositions(positions, 'MS', 'contains').map((item) => item.symbol)).toEqual(['MS', 'MSFT', 'MSTR', 'AMS'])
    expect(filterPositions(positions, 'MS', 'exact').map((item) => item.symbol)).toEqual(['MS'])
    expect(filterPositions(positions, 'msf', 'contains').map((item) => item.symbol)).toEqual(['MSFT'])
  })
})

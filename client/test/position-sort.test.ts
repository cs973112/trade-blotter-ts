import { describe, expect, it } from 'vitest'

import type { Position } from '../src/api/contracts.ts'
import { compareDecimalText } from '../src/lib/decimal-compare.ts'
import { DEFAULT_POSITION_SORT, nextPositionSort, sortPositions } from '../src/lib/position-sort.ts'

const position = (symbol: string, net: string, cost: string): Position => ({
  symbol, netQuantity: net, averageCost: cost, executedNetQuantity: net, pendingNetQuantity: '0', projectedNetQuantity: net,
})

describe('position sort', () => {
  it('compares decimal text by exact value, never as displayed text or a JavaScript number', () => {
    expect(compareDecimalText('9', '10')).toBeLessThan(0)
    expect(compareDecimalText('10.00', '10')).toBe(0)
    expect(compareDecimalText('-2', '1')).toBeLessThan(0)
    expect(compareDecimalText('0.0000000001', '0.0000000002')).toBeLessThan(0)
  })

  it('sorts every data column in both directions, including Direction, Executed net and average cost', () => {
    const positions = [position('MSFT', '-9', '301.25'), position('AAPL', '10', '100'), position('IBM', '0', '0')]
    expect(sortPositions(positions, DEFAULT_POSITION_SORT).map((item) => item.symbol)).toEqual(['AAPL', 'IBM', 'MSFT'])
    expect(sortPositions(positions, { field: 'symbol', direction: 'desc' }).map((item) => item.symbol)).toEqual(['MSFT', 'IBM', 'AAPL'])
    expect(sortPositions(positions, { field: 'direction', direction: 'asc' }).map((item) => item.symbol)).toEqual(['IBM', 'AAPL', 'MSFT'])
    expect(sortPositions(positions, { field: 'netQuantity', direction: 'asc' }).map((item) => item.symbol)).toEqual(['MSFT', 'IBM', 'AAPL'])
    expect(sortPositions(positions, { field: 'averageCost', direction: 'desc' }).map((item) => item.symbol)).toEqual(['MSFT', 'AAPL', 'IBM'])
    expect(nextPositionSort(DEFAULT_POSITION_SORT, 'symbol')).toEqual({ field: 'symbol', direction: 'desc' })
    expect(nextPositionSort(DEFAULT_POSITION_SORT, 'direction')).toEqual({ field: 'direction', direction: 'asc' })
  })

  it('keeps A-to-Z symbol order for ties in both directions', () => {
    const tied = [position('MSFT', '10', '100'), position('AAPL', '10', '100'), position('IBM', '0', '0')]
    expect(sortPositions(tied, { field: 'netQuantity', direction: 'asc' }).map((item) => item.symbol)).toEqual(['IBM', 'AAPL', 'MSFT'])
    expect(sortPositions(tied, { field: 'netQuantity', direction: 'desc' }).map((item) => item.symbol)).toEqual(['AAPL', 'MSFT', 'IBM'])
    expect(sortPositions(tied, { field: 'averageCost', direction: 'desc' }).map((item) => item.symbol)).toEqual(['AAPL', 'MSFT', 'IBM'])
    expect(sortPositions(tied, { field: 'direction', direction: 'desc' }).map((item) => item.symbol)).toEqual(['AAPL', 'MSFT', 'IBM'])
  })
})

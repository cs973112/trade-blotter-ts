import type { Position } from '../api/contracts.ts'
import { compareDecimalText } from './decimal-compare.ts'
import { positionDirection } from './positions.ts'

export type PositionSortField = 'symbol' | 'direction' | 'netQuantity' | 'averageCost'
export type PositionSortDirection = 'asc' | 'desc'

export interface PositionSort {
  readonly field: PositionSortField
  readonly direction: PositionSortDirection
}

export const DEFAULT_POSITION_SORT: PositionSort = Object.freeze({ field: 'symbol', direction: 'asc' })

export function nextPositionSort(current: PositionSort, field: PositionSortField): PositionSort {
  if (current.field === field) return { field, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  return { field, direction: 'asc' }
}

function compareField(field: PositionSortField, a: Position, b: Position): number {
  switch (field) {
    case 'symbol':
      return a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0
    case 'direction': {
      const left = positionDirection(a)
      const right = positionDirection(b)
      return left < right ? -1 : left > right ? 1 : 0
    }
    case 'netQuantity':
      return compareDecimalText(a.executedNetQuantity, b.executedNetQuantity)
    case 'averageCost':
      return compareDecimalText(a.averageCost, b.averageCost)
  }
}

/** Positions in the chosen order; ties keep A-to-Z symbol order in both directions. */
export function sortPositions(positions: readonly Position[], sort: PositionSort): Position[] {
  const sign = sort.direction === 'asc' ? 1 : -1
  return [...positions].sort((a, b) => sign * compareField(sort.field, a, b) || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0))
}

import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { Protection, PositionChange, DataSummary, SeedReport, ClearReport } from './trade-data-impl.ts'

/**
 * Runtime gate for `node scripts/trade-data.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('trade-data')
}

const impl = await import('./trade-data-impl.ts')

export const insertLogicalSeed = impl.insertLogicalSeed
export const MAX_COUNT = impl.MAX_COUNT
export const TargetError = impl.TargetError
export const DEFAULT_PROTECTION = impl.DEFAULT_PROTECTION
export const refuseProtectedDatabase = impl.refuseProtectedDatabase
export const checkTarget = impl.checkTarget
export const summariseTrades = impl.summariseTrades
export const seedDatabase = impl.seedDatabase
export const clearDatabase = impl.clearDatabase
export const main = impl.main

if (invokedAsMain(import.meta.url)) {
  try {
    const code = await impl.main()
    if (typeof code === 'number') process.exitCode = code
  } catch (error) {
    console.error(error)
    process.exitCode = 1
  }
}

export type { Protection, PositionChange, DataSummary, SeedReport, ClearReport }

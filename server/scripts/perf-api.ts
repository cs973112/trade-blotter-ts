import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { ManagedApi, Snapshot, PagePosition, Scenario, PageNumbers, Expected, Stats, ScenarioResult, BenchmarkResult, BenchmarkOptions } from './perf-api-impl.ts'

/**
 * Runtime gate for `node scripts/perf-api.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('perf:api')
}

const impl = await import('./perf-api-impl.ts')

export const DEFAULT_WARMUP = impl.DEFAULT_WARMUP
export const DEFAULT_ITERATIONS = impl.DEFAULT_ITERATIONS
export const BenchmarkError = impl.BenchmarkError
export const managedUrl = impl.managedUrl
export const findManagedApi = impl.findManagedApi
export const readSnapshot = impl.readSnapshot
export const pageNumber = impl.pageNumber
export const SCENARIOS = impl.SCENARIOS
export const endpointOf = impl.endpointOf
export const scenarioPath = impl.scenarioPath
export const expectedResponse = impl.expectedResponse
export const expectedPage = impl.expectedPage
export const expectedDifference = impl.expectedDifference
export const responseDifference = impl.responseDifference
export const statistics = impl.statistics
export const METHOD = impl.METHOD
export const runBenchmark = impl.runBenchmark
export const grouped = impl.grouped
export const ms = impl.ms
export const mib = impl.mib
export const table = impl.table
export const formatResult = impl.formatResult
export const writeJson = impl.writeJson
export const count = impl.count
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

export type { ManagedApi, Snapshot, PagePosition, Scenario, PageNumbers, Expected, Stats, ScenarioResult, BenchmarkResult, BenchmarkOptions }

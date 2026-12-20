import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { UiScenario, View, ExpectedPage, UiSample, UiScenarioResult, PageMemory, UiBenchmarkResult, ManagedApplication, UiCheckpoint, UiOptions } from './perf-ui-impl.ts'

/**
 * Runtime gate for `node scripts/perf-ui.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('perf:ui')
}

const impl = await import('./perf-ui-impl.ts')

export const DEFAULT_UI_WARMUP = impl.DEFAULT_UI_WARMUP
export const DEFAULT_UI_ITERATIONS = impl.DEFAULT_UI_ITERATIONS
export const findChrome = impl.findChrome
export const Browser = impl.Browser
export const Page = impl.Page
export const DEFAULT_VIEW = impl.DEFAULT_VIEW
export const sortAfterClick = impl.sortAfterClick
export const UI_SCENARIOS = impl.UI_SCENARIOS
export const selectScenarios = impl.selectScenarios
export const expectedPage = impl.expectedPage
export const UI_METHOD = impl.UI_METHOD
export const findManagedApplication = impl.findManagedApplication
export const frontendParserSource = impl.frontendParserSource
export const runUiBenchmark = impl.runUiBenchmark
export const formatUiResult = impl.formatUiResult
export const UI_OPTIONS = impl.UI_OPTIONS
export const uiOptions = impl.uiOptions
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

export type { UiScenario, View, ExpectedPage, UiSample, UiScenarioResult, PageMemory, UiBenchmarkResult, ManagedApplication, UiCheckpoint, UiOptions }

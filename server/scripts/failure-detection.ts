import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { FailureCheck, VitestAssertion, VitestFile, VitestResults, RunOutcome, Detection, CheckResult, CommandRun, FailureDetectionOptions } from './failure-detection-impl.ts'

/**
 * Runtime gate for `node scripts/failure-detection.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('check:failures')
}

const impl = await import('./failure-detection-impl.ts')

export const FAILURE_CHECKS = impl.FAILURE_CHECKS
export const readVitestResults = impl.readVitestResults
export const isAssertionFailure = impl.isAssertionFailure
export const judgeControl = impl.judgeControl
export const judgeChange = impl.judgeChange
export const applyChange = impl.applyChange
export const runNodeBounded = impl.runNodeBounded
export const FAILURE_COMMAND_TIMEOUT_MS = impl.FAILURE_COMMAND_TIMEOUT_MS
export const runFailureDetection = impl.runFailureDetection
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

export type { FailureCheck, VitestAssertion, VitestFile, VitestResults, RunOutcome, Detection, CheckResult, CommandRun, FailureDetectionOptions }

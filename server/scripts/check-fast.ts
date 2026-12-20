import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { FastCheck, FastGroup, FastResult, FastSummary, FastOptions } from './check-fast-impl.ts'

/**
 * Runtime gate for `node scripts/check-fast.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('check:fast')
}

const impl = await import('./check-fast-impl.ts')

export const FAST_TOOLING_TESTS = impl.FAST_TOOLING_TESTS
export const CHECK_ALL_ONLY_TESTS = impl.CHECK_ALL_ONLY_TESTS
export const FAST_GROUPS = impl.FAST_GROUPS
export const FAST_CHECK_TIMEOUT_MS = impl.FAST_CHECK_TIMEOUT_MS
export const npmCli = impl.npmCli
export const checkFast = impl.checkFast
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

export type { FastCheck, FastGroup, FastResult, FastSummary, FastOptions }

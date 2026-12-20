import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { UiCheckResult, UiCheckRun, FrontendServerOptions, DetailControl, LifecycleControl } from './ui-check-impl.ts'

/**
 * Runtime gate for `node scripts/ui-check.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('check:ui')
}

const impl = await import('./ui-check-impl.ts')

export const UI_CHECK_WIDTHS = impl.UI_CHECK_WIDTHS
export const frontendServer = impl.frontendServer
export const runUiChecks = impl.runUiChecks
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

export type { UiCheckResult, UiCheckRun, FrontendServerOptions, DetailControl, LifecycleControl }

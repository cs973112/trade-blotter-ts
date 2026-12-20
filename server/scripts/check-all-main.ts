import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { LaunchDependencies } from './check-all-main-impl.ts'

/**
 * Runtime gate for `node scripts/check-all-main.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('check:all')
}

const impl = await import('./check-all-main-impl.ts')

export const launchCheckAll = impl.launchCheckAll
export const runCheckAllCommand = impl.runCheckAllCommand

if (invokedAsMain(import.meta.url)) {
  void impl.runCheckAllCommand(process.argv.slice(2))
}

export type { LaunchDependencies }

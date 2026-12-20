import { invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { WorkerConfig, WorkerPhase, WorkerState, WorkerFatal, WorkerOutcome } from './check-all-worker-impl.ts'

/**
 * Runtime gate for `node scripts/check-all-worker.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) refuseIfUnsupported()

const impl = await import('./check-all-worker-impl.ts')

export const WORKER_FILES = impl.WORKER_FILES
export const sha256 = impl.sha256
export const runWorker = impl.runWorker
export const configArgument = impl.configArgument
export const main = impl.main

if (invokedAsMain(import.meta.url)) {
  try {
    await impl.main()
  } catch (error) {
    console.error(error)
    process.exitCode = 1
  }
}

export type { WorkerConfig, WorkerPhase, WorkerState, WorkerFatal, WorkerOutcome }

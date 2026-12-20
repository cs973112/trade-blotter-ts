import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { refuseUnsupportedRuntime } from '../src/platform.ts'

/**
 * Runtime gate for a project tool started as `node scripts/<tool>.ts`. Call this before any
 * dynamic import of a module that loads `node:sqlite`. Importing the tool as a library does
 * not run the gate.
 */
export function invokedAsMain(metaUrl: string): boolean {
  const filename = metaUrl.startsWith('file:') ? fileURLToPath(metaUrl) : metaUrl
  return process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(filename)
}

export function refuseIfUnsupported(): void {
  refuseUnsupportedRuntime()
}

/**
 * Individual commands (`review:06`, `perf:ui` and the others) have no check:all worker. An
 * unhandled rejection still ends with a FAILED line and exit code 1, instead of Node.js ending
 * the process with no result. check:all's worker keeps its own handler.
 */
export function guardCliErrors(command: string): void {
  process.on('unhandledRejection', (error: unknown) => {
    console.error(`${command} stopped by an unexpected error`)
    console.error(error)
    console.error('RESULT: FAILED (exit code 1)')
    process.exitCode = 1
  })
}

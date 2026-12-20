import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { Settings } from './app-impl.ts'

/**
 * Runtime gate for `node scripts/app.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('app')
}

const impl = await import('./app-impl.ts')

export const DEFAULT_WEB_PORT = impl.DEFAULT_WEB_PORT
export const API_ARGS = impl.API_ARGS
export const SettingsError = impl.SettingsError
export const urlHost = impl.urlHost
export const resolveSettings = impl.resolveSettings
export const launches = impl.launches
export const sameSettings = impl.sameSettings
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

export type { Settings }

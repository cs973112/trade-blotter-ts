import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { refuseUnsupportedRuntime } from '../src/platform.ts'

/**
 * Shared runtime gate. npm scripts start this first: as the command itself (lint, typecheck,
 * tests, Vite, drizzle-kit) or with `--import` before a project tool. ES modules load every
 * static import of the tool before the tool's own check, and several tools import `node:sqlite`,
 * so the gate must run before the tool is loaded. An unsupported Node.js then stops with the
 * startup message, never with a module error from `node:sqlite`.
 *
 * Importing this module as a library does not exit: only running it, or loading it with
 * `--import`, applies the check.
 */

function thisFile(): string {
  return resolve(import.meta.filename)
}

function specifierPath(spec: string): string | undefined {
  if (spec.startsWith('data:')) return undefined
  try {
    if (spec.startsWith('file:')) return resolve(fileURLToPath(spec))
  } catch {
    return undefined
  }
  return resolve(spec)
}

function importedAsPreload(): boolean {
  const self = thisFile()
  const args = process.execArgv
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? ''
    let spec: string | undefined
    if (arg === '--import') spec = args[i + 1]
    else if (arg.startsWith('--import=')) spec = arg.slice('--import='.length)
    if (spec !== undefined && specifierPath(spec) === self) return true
  }
  return false
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === thisFile()
if (isMain || importedAsPreload()) refuseUnsupportedRuntime()

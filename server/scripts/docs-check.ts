import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { DocStatus, DocCheck, DocsOptions } from './docs-check-impl.ts'

/**
 * Runtime gate for `node scripts/docs-check.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('check:docs')
}

const impl = await import('./docs-check-impl.ts')

export const DOCUMENTS = impl.DOCUMENTS
export const UI_LABELS = impl.UI_LABELS
export const documentationChecks = impl.documentationChecks
export const section = impl.section
export const interfaceMembers = impl.interfaceMembers
export const RULES = impl.RULES
export const ruleChecks = impl.ruleChecks
export const testCountStatements = impl.testCountStatements
export const testCountChecks = impl.testCountChecks
export const applicationFingerprint = impl.applicationFingerprint
export const BENCHMARK_PROVENANCE = impl.BENCHMARK_PROVENANCE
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

export type { DocStatus, DocCheck, DocsOptions }

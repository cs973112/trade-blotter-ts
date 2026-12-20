import { invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'
import type { ProcessEvents, ProgressEvent, UnexpectedError, Mode, Category, CommandRecord, CheckAllSummary, CheckAllOptions } from './check-all-impl.ts'

/**
 * Runtime gate for `node scripts/check-all.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) refuseIfUnsupported()

const impl = await import('./check-all-impl.ts')

export const CHECK_ALL_PORTS = impl.CHECK_ALL_PORTS
export const STEP_DEADLINES_MS = impl.STEP_DEADLINES_MS
export const PHASE_LIMITS_MS = impl.PHASE_LIMITS_MS
export const messageOf = impl.messageOf
export const stackOf = impl.stackOf
export const writeFileAtomic = impl.writeFileAtomic
export const ownedStillRunning = impl.ownedStillRunning
export const parseArguments = impl.parseArguments
export const scaleMs = impl.scaleMs
export const scaledStepDeadlines = impl.scaledStepDeadlines
export const scaledPhaseLimits = impl.scaledPhaseLimits
export const environmentFacts = impl.environmentFacts
export const checkAll = impl.checkAll
export const formatSummary = impl.formatSummary

export type { ProcessEvents, ProgressEvent, UnexpectedError, Mode, Category, CommandRecord, CheckAllSummary, CheckAllOptions }

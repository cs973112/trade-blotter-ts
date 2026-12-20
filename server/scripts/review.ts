import { guardCliErrors, invokedAsMain, refuseIfUnsupported } from './cli-gate.ts'

/**
 * Runtime gate for `node scripts/review.ts`. The tool itself is loaded only after an unsupported
 * runtime is refused, so `node:sqlite` is never imported first. Tests import this module as a
 * library; the gate then stays off.
 */
if (invokedAsMain(import.meta.url)) {
  refuseIfUnsupported()
  guardCliErrors('review')
}

const impl = await import('./review-impl.ts')

export const STEPS = impl.STEPS
export const StepDeadlineError = impl.StepDeadlineError
export const runReviewStep = impl.runReviewStep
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

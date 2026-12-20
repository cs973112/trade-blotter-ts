import { defineStore } from 'pinia'
import { ref } from 'vue'

import { ApiError } from '../api/client.ts'
import type { Trade } from '../api/contracts.ts'
import { describeTrade } from '../lib/cancellation.ts'
import { messageFor } from './list-state.ts'

/** Where the execution was started, and so where its outcome is reported. */
export type ExecutionContext = 'history' | 'details'

export interface ExecutionOutcome {
  readonly context: ExecutionContext
  readonly message: string
  /** The trade as the API returned it, now Executed. */
  readonly trade: Trade
}

/** What went wrong with the last attempt. */
export interface ExecutionProblem {
  readonly message: string
  /** The trade cannot be executed as things stand (409 or 404): only closing is offered. */
  readonly final: boolean
}

/** What an execution that succeeded reports. */
export function executedMessage(trade: Trade): string {
  return `Executed: ${describeTrade(trade)}, recorded by ${trade.updatedBy}. It now counts in the Executed net and average cost.`
}

/** What a refused execution of a trade of `symbol` reports, and whether only closing is left. */
export function executionProblem(error: unknown, symbol: string): ExecutionProblem {
  const kind = error instanceof ApiError ? error.kind : undefined
  if (error instanceof ApiError && error.problem === 'position-limit') {
    // Its message already says the trade was not executed and stays Pending.
    return { message: `${error.message} Executing other trades of ${symbol} first may make room for it. The lists have been refreshed.`, final: true }
  }
  if (kind === 'conflict' || kind === 'not-found') {
    return { message: `The trade was not executed. ${messageFor(error)} The lists have been refreshed.`, final: true }
  }
  return { message: `The trade was not executed. ${messageFor(error)}`, final: false }
}

/**
 * The last successful execution, reported where it was started (Trade History or Trade Details).
 * The Trade Details dialog sends the execution; this store only holds the outcome message.
 *
 * Nothing is sent but the trade's id. The server sets the execution time and the actor (User); the
 * page never supplies or overrides them.
 */
export const useExecutionStore = defineStore('execution', () => {
  /** The last execution that succeeded, reported where it was started. */
  const outcome = ref<ExecutionOutcome>()

  /** Forgets the outcome shown, such as when its message is dismissed. */
  function dismissOutcome(): void {
    outcome.value = undefined
  }

  return { outcome, dismissOutcome }
})

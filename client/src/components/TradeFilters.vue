<script setup lang="ts">
import { onUnmounted, reactive, ref, useTemplateRef, watch } from 'vue'

import { dateFieldStillEditing, dateRangeFinished } from '../lib/date-filter.ts'
import { browserTimeZone } from '../lib/timestamps.ts'
import {
  DEFAULT_TRADE_FILTERS,
  INCOMPLETE_DATE_MESSAGES,
  toTradeQuery,
  type DateFilterErrors,
  type TradeFilterQuery,
  type TradeFilters,
} from '../lib/trade-filters.ts'
import { useBlotterStore } from '../stores/blotter.ts'

const store = useBlotterStore()

/** What the controls show. Filters apply automatically; incomplete dates wait until they are finished. */
const draft = reactive<TradeFilters>({ ...DEFAULT_TRADE_FILTERS })
const errors = ref<DateFilterErrors>({})
const timeZone = browserTimeZone()

const fieldIds: Record<keyof DateFilterErrors, string> = { fromDate: 'filter-from-date', toDate: 'filter-to-date' }
const formElement = useTemplateRef<HTMLFormElement>('formElement')

const SYMBOL_DELAY_MS = 300
let symbolTimer: ReturnType<typeof setTimeout> | undefined
let lastSent = '{}'
/** Which apply is the newest. A superseded apply must not write lastSent after a later one. */
let applyGeneration = 0
/** Dates last applied, kept while a date is still being typed. */
let appliedDates = { fromDate: '', toDate: '' }
/** Set by a key in a date field; cleared on blur. Calendar picks leave it false. */
const dateKeyboardEditing = reactive({ fromDate: false, toDate: false })

function dateInput(field: keyof DateFilterErrors): HTMLInputElement | undefined {
  return formElement.value?.querySelector<HTMLInputElement>(`#${fieldIds[field]}`) ?? undefined
}

function partlyTyped(field: keyof DateFilterErrors): boolean {
  return dateInput(field)?.validity.badInput === true
}

function dateStillEditing(field: keyof DateFilterErrors): boolean {
  const input = dateInput(field)
  return dateFieldStillEditing(input !== undefined && document.activeElement === input, dateKeyboardEditing[field])
}

function queryKey(query: TradeFilterQuery): string {
  return JSON.stringify(query)
}

async function applyIfReady(options: { readonly showDateErrors?: boolean; readonly finishDates?: boolean; readonly focusDateErrors?: boolean } = {}): Promise<void> {
  if (options.finishDates === true) {
    dateKeyboardEditing.fromDate = false
    dateKeyboardEditing.toDate = false
  }
  const datesBusy = options.finishDates !== true && (dateStillEditing('fromDate') || dateStillEditing('toDate'))
  const fromPartly = partlyTyped('fromDate')
  const toPartly = partlyTyped('toDate')
  const datesReady = !datesBusy && dateRangeFinished(draft.fromDate, draft.toDate, fromPartly, toPartly)
  if (!datesReady) {
    if (options.showDateErrors === true) {
      const found: DateFilterErrors = {}
      if (fromPartly || (draft.fromDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(draft.fromDate))) found.fromDate = INCOMPLETE_DATE_MESSAGES.fromDate
      if (toPartly || (draft.toDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(draft.toDate))) found.toDate = INCOMPLETE_DATE_MESSAGES.toDate
      errors.value = found
      // Leaving a half-typed date shows the error and lets Tab move on. Submit still focuses it.
      if (options.focusDateErrors !== false) {
        const first = found.fromDate !== undefined ? 'fromDate' : found.toDate !== undefined ? 'toDate' : undefined
        if (first !== undefined) dateInput(first)?.focus()
      }
    }
  }
  const filters = datesReady ? { ...draft } : { ...draft, fromDate: appliedDates.fromDate, toDate: appliedDates.toDate }
  const result = toTradeQuery(filters)
  if (!result.ok) {
    errors.value = result.errors
    const first = result.errors.fromDate !== undefined ? 'fromDate' : 'toDate'
    dateInput(first)?.focus()
    return
  }
  if (datesReady) errors.value = {}
  const key = queryKey(result.query)
  if (key === lastSent) return
  const generation = ++applyGeneration
  await store.applyFilters(result.query)
  if (generation !== applyGeneration) return
  if (store.trades.error === undefined) {
    lastSent = key
    if (datesReady) appliedDates = { fromDate: draft.fromDate, toDate: draft.toDate }
  }
}

function scheduleSymbol(): void {
  if (symbolTimer !== undefined) clearTimeout(symbolTimer)
  symbolTimer = setTimeout(() => { void applyIfReady() }, SYMBOL_DELAY_MS)
}

watch(() => draft.symbol, () => { scheduleSymbol() })
watch(() => [draft.exactSymbol, draft.side], () => { void applyIfReady() })
watch(() => [draft.fromDate, draft.toDate], () => {
  errors.value = {}
  void applyIfReady()
})

function onDateKey(field: keyof DateFilterErrors, event: KeyboardEvent): void {
  if (event.key === 'Tab' || event.key === 'Escape') return
  dateKeyboardEditing[field] = true
}

function onDateChange(field: keyof DateFilterErrors): void {
  // A calendar pick (or a completed date) while the field is not being typed applies at once.
  if (!dateKeyboardEditing[field]) void applyIfReady()
}

async function onDateBlur(field: keyof DateFilterErrors): Promise<void> {
  dateKeyboardEditing[field] = false
  await applyIfReady({ showDateErrors: true, focusDateErrors: false })
}

async function clear(): Promise<void> {
  if (symbolTimer !== undefined) clearTimeout(symbolTimer)
  Object.assign(draft, DEFAULT_TRADE_FILTERS)
  for (const id of Object.values(fieldIds)) {
    const input = formElement.value?.querySelector<HTMLInputElement>(`#${id}`)
    if (input) input.value = ''
  }
  errors.value = {}
  applyGeneration += 1
  lastSent = queryKey({})
  appliedDates = { fromDate: '', toDate: '' }
  await store.clearFilters()
}

onUnmounted(() => { if (symbolTimer !== undefined) clearTimeout(symbolTimer) })

const describedBy = (field: keyof DateFilterErrors): string =>
  ['filter-dates-hint', errors.value[field] === undefined ? undefined : `${fieldIds[field]}-error`].filter(Boolean).join(' ')
</script>

<template>
  <form ref="formElement" class="trade-filters" role="search" aria-label="Search and filter trades" novalidate @submit.prevent="applyIfReady({ showDateErrors: true, finishDates: true })">
    <div class="filter-grid">
      <div class="field">
        <label for="filter-symbol">Symbol</label>
        <input
          id="filter-symbol"
          v-model="draft.symbol"
          type="search"
          name="symbol"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          aria-describedby="filter-symbol-hint"
        >
        <label class="exact-symbol-option" for="filter-exact-symbol">
          <input id="filter-exact-symbol" v-model="draft.exactSymbol" type="checkbox" name="exactSymbol">
          Exact symbol
        </label>
        <p id="filter-symbol-hint" class="hint">All or part of a symbol, any case. Exact symbol matches the whole symbol only.</p>
      </div>

      <div class="field">
        <label for="filter-side">Side</label>
        <select id="filter-side" v-model="draft.side" name="side">
          <option value="">All</option>
          <option value="Buy">Buy</option>
          <option value="Sell">Sell</option>
        </select>
      </div>

      <div class="field">
        <label for="filter-from-date">From</label>
        <input
          id="filter-from-date"
          v-model="draft.fromDate"
          type="date"
          name="fromDate"
          min="0001-01-01"
          max="9999-12-31"
          :aria-invalid="errors.fromDate !== undefined"
          :aria-describedby="describedBy('fromDate')"
          @keydown="onDateKey('fromDate', $event)"
          @change="onDateChange('fromDate')"
          @blur="onDateBlur('fromDate')"
        >
        <p v-if="errors.fromDate" id="filter-from-date-error" class="field-error">{{ errors.fromDate }}</p>
      </div>

      <div class="field">
        <label for="filter-to-date">To</label>
        <input
          id="filter-to-date"
          v-model="draft.toDate"
          type="date"
          name="toDate"
          min="0001-01-01"
          max="9999-12-31"
          :aria-invalid="errors.toDate !== undefined"
          :aria-describedby="describedBy('toDate')"
          @keydown="onDateKey('toDate', $event)"
          @change="onDateChange('toDate')"
          @blur="onDateBlur('toDate')"
        >
        <p v-if="errors.toDate" id="filter-to-date-error" class="field-error">{{ errors.toDate }}</p>
      </div>
    </div>
    <p id="filter-dates-hint" class="hint">
      From and To are calendar dates in your time zone ({{ timeZone }}), and both are included.
      A date applies once it is complete: after you finish typing it (leaving the field), or as soon as you choose it from the calendar.
      Typing the year, month or day one digit at a time does not filter until the date is finished.
    </p>

    <div class="filter-actions">
      <button type="button" class="button-secondary" @click="clear">Clear All Filters</button>
    </div>
  </form>
</template>

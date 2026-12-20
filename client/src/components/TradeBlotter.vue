<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, nextTick, ref, watch } from 'vue'

import type { SortField, Trade } from '../api/contracts.ts'
import { describeTrade } from '../lib/cancellation.ts'
import { useResizableGrid, type ResizableColumn } from '../lib/column-widths.ts'
import { ariaSortFor, DEFAULT_TRADE_SORT, directionLabel, narrowsList, SORT_FIELDS, type TradeSort } from '../lib/trade-filters.ts'
import { useBlotterStore } from '../stores/blotter.ts'
import { useCancellationStore } from '../stores/cancellation.ts'
import { useExecutionStore } from '../stores/execution.ts'
import { useTradeDialogStore } from '../stores/trade-dialog.ts'
import ColumnResizer from './ColumnResizer.vue'
import CopyTradeId from './CopyTradeId.vue'
import DecimalValue from './DecimalValue.vue'
import ExactValuesToggle from './ExactValuesToggle.vue'
import LocalTimestamp from './LocalTimestamp.vue'
import MoneyValue from './MoneyValue.vue'
import SortButton from './SortButton.vue'
import StatusBadge from './StatusBadge.vue'
import TradeFilters from './TradeFilters.vue'
import TradePager from './TradePager.vue'

const store = useBlotterStore()
const { trades, sort, page, pageSize, shownTradeQuery, shownPage } = storeToRefs(store)
const cancellation = useCancellationStore()
const { outcome } = storeToRefs(cancellation)
const execution = useExecutionStore()
const { outcome: executed } = storeToRefs(execution)
const tradeDialog = useTradeDialogStore()

/** Opens the trade dialog for any trade, with focus to come back to this button. */
function openDetails(trade: Trade, event: Event): void {
  tradeDialog.openFor(trade, event.currentTarget instanceof HTMLElement ? event.currentTarget : null)
}


/** The columns, in order. Every data column sorts the list when its header is chosen; the API does the sorting. */
const COLUMNS: readonly (ResizableColumn & { readonly field?: SortField; readonly numeric?: boolean })[] = [
  // First, so every trade's details button is always in view.
  { key: 'actions', label: 'Actions', minWidth: 120, maxWidth: 640 },
  { key: 'symbol', label: 'Symbol', field: 'symbol', minWidth: 104, maxWidth: 480 },
  { key: 'side', label: 'Side', field: 'side', minWidth: 76, maxWidth: 240 },
  { key: 'status', label: 'Status', field: 'status', minWidth: 112, maxWidth: 240 },
  { key: 'quantity', label: 'Quantity', field: 'quantity', numeric: true, minWidth: 120, maxWidth: 800 },
  { key: 'price', label: 'Price', field: 'price', numeric: true, minWidth: 100, maxWidth: 800 },
  { key: 'notional', label: 'Notional', field: 'notional', numeric: true, minWidth: 116, maxWidth: 800 },
  { key: 'executedAt', label: 'Executed at', field: 'executedAt', minWidth: 150, maxWidth: 480 },
  { key: 'createdAt', label: 'Created at', field: 'createdAt', minWidth: 136, maxWidth: 480 },
  { key: 'updatedAt', label: 'Updated at', field: 'updatedAt', minWidth: 136, maxWidth: 480 },
]

const table = ref<HTMLTableElement | null>(null)
const scroller = ref<HTMLElement | null>(null)
const grid = useResizableGrid(COLUMNS, table, scroller)
const { resized, tableStyle, columnStyle, dragging, reset } = grid

const MONEY_COLUMNS = ['quantity', 'price', 'notional'] as const

/** Whether the trades shown are a subset: then "no trades" means "none match". */
const filtered = computed(() => narrowsList(shownTradeQuery.value))

/** The order of the trades on screen, which headers and the caption describe. */
const shownSort = computed<TradeSort>(() => ({
  sortBy: shownTradeQuery.value.sortBy ?? DEFAULT_TRADE_SORT.sortBy,
  sortDirection: shownTradeQuery.value.sortDirection ?? DEFAULT_TRADE_SORT.sortDirection,
}))

const caption = computed(() => {
  const { sortBy: field, sortDirection: direction } = shownSort.value
  const fieldLabel = SORT_FIELDS.find((option) => option.value === field)?.label ?? field
  const order = field === DEFAULT_TRADE_SORT.sortBy && direction === DEFAULT_TRADE_SORT.sortDirection
    ? 'newest execution first'
    : `sorted by ${fieldLabel.toLowerCase()}, ${directionLabel(field, direction).toLowerCase()}`
  const subject = filtered.value ? 'Trades matching the filters' : 'Every trade'
  return `${subject}, ${order}. Each trade is listed once, with its status. Times are in your time zone, with the UTC offset shown; a Pending trade has no execution time. Quantities, prices and notionals are rounded to 2 decimal places.`
})

/** Exact values on: rounded quantities, prices and notionals show their exact values too. */
const showExact = ref(false)
watch(showExact, async () => {
  if (!grid.resized.value) return
  await nextTick()
  for (const key of MONEY_COLUMNS) grid.fitToContents(key)
})

/** A failed copy adds a sentence beside the button. A column of fixed width grows to fit it. */
async function fitCopyFailure(): Promise<void> {
  if (!grid.resized.value) return
  await nextTick()
  grid.fitToContents('actions')
}

/** The pagers' state and actions: this list's page, from the store. */
const pager = computed(() => ({
  shown: shownPage.value, page: page.value, pageSize: pageSize.value, filtered: narrowsList(shownTradeQuery.value),
  goToPage: store.goToPage, setPageSize: store.setPageSize,
}))

const hasTrades = computed(() => trades.value.items.length > 0 && shownPage.value !== undefined)

/** Announced when a page has loaded, since the visible counts are in two places. */
const summary = computed(() => {
  const shown = shownPage.value
  if (shown === undefined || shown.totalCount === 0) return ''
  const first = (shown.page - 1) * shown.pageSize + 1
  const last = Math.min(shown.page * shown.pageSize, shown.totalCount)
  const noun = `${filtered.value ? 'matching ' : ''}${shown.totalCount === 1 ? 'trade' : 'trades'}`
  const grouped = (value: number): string => value.toLocaleString('en-US')
  return `Showing ${grouped(first)}–${grouped(last)} of ${grouped(shown.totalCount)} ${noun}, page ${grouped(shown.page)} of ${grouped(shown.totalPages)}.`
})
</script>

<template>
  <section class="panel" aria-labelledby="blotter-heading">
    <div class="panel-heading">
      <h2 id="blotter-heading" tabindex="-1">Trades</h2>
      <div class="panel-actions">
        <button v-if="resized" type="button" class="button-secondary" @click="reset()">
          Reset column widths
        </button>
        <ExactValuesToggle v-model="showExact" grid-label="trade list" />
        <button type="button" class="button-secondary refresh-trades" :disabled="trades.loading" @click="store.loadTrades()">
          Refresh
        </button>
      </div>
    </div>

    <TradeFilters />

    <p
      v-if="outcome?.context === 'history'"
      id="history-cancellation-outcome"
      class="alert alert-success cancellation-outcome"
      role="status"
      tabindex="-1"
    >
      {{ outcome.message }}
    </p>
    <p
      v-if="executed?.context === 'history'"
      id="history-execution-outcome"
      class="alert alert-success execution-outcome"
      role="status"
      tabindex="-1"
    >
      {{ executed.message }}
    </p>

    <p v-if="trades.error" class="alert alert-error" role="alert">
      Trades could not be loaded. {{ trades.error }}
    </p>
    <!-- Always one line high, so "Updating trades…" never moves the pager under the pointer. -->
    <div class="list-status">
      <p v-if="trades.loading && !trades.loaded" class="state" role="status">Loading trades…</p>
      <p v-else-if="trades.loading" class="state" role="status">Updating trades…</p>
      <template v-else-if="trades.loaded">
        <p v-if="filtered && trades.items.length === 0" class="state" role="status">
          No trades match these filters. Change them, or choose Clear All Filters to see every trade.
        </p>
        <p v-else-if="trades.items.length === 0" class="state">No trades yet. Book one to see it here.</p>
        <p v-else class="visually-hidden" role="status">{{ summary }}</p>
      </template>
    </div>

    <template v-if="hasTrades">
      <TradePager placement="top" v-bind="pager" />
      <div ref="scroller" class="table-scroll" tabindex="0" aria-labelledby="blotter-heading" :aria-busy="trades.loading">
        <table ref="table" class="data-table grid-table history-table" :class="{ 'is-resizing': dragging !== undefined, 'is-fixed': resized }" :style="tableStyle">
          <caption class="visually-hidden">{{ caption }}</caption>
          <thead>
            <tr>
              <th
                v-for="column in COLUMNS"
                :key="column.key"
                scope="col"
                :class="[`column-${column.key}`, { numeric: column.numeric, sortable: column.field !== undefined }]"
                :style="columnStyle(column)"
                :aria-sort="ariaSortFor(shownSort, column.field)"
              >
                <SortButton
                  v-if="column.field"
                  :field="column.field"
                  :label="column.label"
                  :shown="shownSort"
                  :current="sort"
                  @sort="(field: SortField) => store.sortBy(field)"
                />
                <span v-else class="column-label">{{ column.label }}</span>
                <ColumnResizer :column="column" :grid="grid" help-id="history-resize-help" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="trade in trades.items" :key="trade.id" :data-trade-id="trade.id">
              <td class="actions">
                <button
                  type="button"
                  class="icon-button trade-details"
                  :aria-label="`Trade details: ${describeTrade(trade)}, ${trade.status}`"
                  title="Trade details"
                  @click="openDetails(trade, $event)"
                >
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                    <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.5" />
                    <path d="M8 7.2v4.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
                    <circle cx="8" cy="4.8" r="1" fill="currentColor" />
                  </svg>
                </button>
                <CopyTradeId :id="trade.id" kind="trade" @failed="fitCopyFailure" />
              </td>
              <th scope="row" class="symbol">{{ trade.symbol }}</th>
              <td><span class="side-badge" :class="trade.side === 'Buy' ? 'side-badge-buy' : 'side-badge-sell'">{{ trade.side }}</span></td>
              <td class="status"><StatusBadge :status="trade.status" :reason="trade.cancellationReason" /></td>
              <td class="numeric quantity"><DecimalValue :value="trade.quantity" :show-exact="showExact" /></td>
              <td class="numeric price"><MoneyValue :value="trade.price" :show-exact="showExact" /></td>
              <td class="numeric notional"><MoneyValue :value="trade.notional" :show-exact="showExact" /></td>
              <td class="executed"><LocalTimestamp :utc="trade.executedAt" none="Not executed" /></td>
              <td class="recorded"><LocalTimestamp :utc="trade.createdAt" /></td>
              <td class="recorded"><LocalTimestamp :utc="trade.updatedAt" /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <TradePager placement="bottom" v-bind="pager" />
      <p id="history-resize-help" class="hint">
        Executed at is when the trade happened (a Pending trade has none); created and updated at are when it was recorded.
        Each trade is listed once: a cancelled trade shows as Cancelled, with its reason as a tooltip. Every trade is booked Pending.
        The details button at the start of each row opens Trade Details: the trade, its status, timestamps, cancellation
        information, audit history, and Execute or Cancel for a Pending trade, each with confirmation. Copy Trade ID copies the complete id.
        Executed and Cancelled trades are final. Times are in your time zone. Choose a column header to sort by that column.
        Quantities, prices and notionals are shown to 2 decimal places; point at one, or turn on Exact values, for its exact value.
        To resize a column, drag the edge of its header, or focus the edge and press the Left or Right arrow key
        (with Shift for larger steps, Home for the narrowest, Enter to fit the contents).
      </p>
    </template>
  </section>
</template>

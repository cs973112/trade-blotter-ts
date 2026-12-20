<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, nextTick, ref, watch } from 'vue'

import type { Position } from '../api/contracts.ts'
import { useColumnVisibility, type ChoosableColumn } from '../lib/column-visibility.ts'
import { useResizableGrid, type ResizableColumn } from '../lib/column-widths.ts'
import { DEFAULT_POSITION_SORT, nextPositionSort, sortPositions, type PositionSort, type PositionSortField } from '../lib/position-sort.ts'
import { positionDirection } from '../lib/positions.ts'
import { filterPositions, type SymbolMatchMode } from '../lib/symbol-search.ts'
import { PAGE_SIZES } from '../lib/trade-filters.ts'
import { useBlotterStore } from '../stores/blotter.ts'
import ColumnChooser from './ColumnChooser.vue'
import ColumnResizer from './ColumnResizer.vue'
import DecimalValue from './DecimalValue.vue'
import ExactValuesToggle from './ExactValuesToggle.vue'
import MoneyValue from './MoneyValue.vue'

/**
 * The open positions from GET /positions, sorted in this grid (by symbol until a column is chosen),
 * as a grid: compact columns that can be resized and hidden, 25 rows in view under a header that
 * stays put on Positions & Trade Details.
 *
 * On the Trading tab it pages them (`paged`). On Positions & Trade Details it is the master grid
 * (`selectable`): each row can be chosen with the pointer, or with the keyboard (arrow keys, Page
 * Up and Down, Home and End move between rows and choose the row they land on), and the chosen row
 * is marked for the eye and for screen readers (aria-selected in a grid). Focus and selection are
 * shown apart. Choosing emits `select`; the parent decides what it shows.
 *
 * The actual position is the Executed net, from Executed trades only, with the average cost from the
 * same trades. The API also sends a Pending net and a Projected net; the page shows neither, and no
 * column, Columns choice or default offers them (Pending exposure is deferred: M6 Phase 2). Column
 * choices live only as long as the page and are never saved, and a choice naming a column the grid
 * does not have is ignored (column-visibility.ts).
 *
 * Both grids show the total above the table, "Total: 179 positions" on the 25,000-trade
 * benchmark: every open position GET /positions last returned, however many rows are in view.
 * Trading pages that list; Positions & Trade Details shows every matching row. Both read the one
 * list in the store, so they always agree, and it changes only when that list is loaded again
 * (after a booking or Refresh).
 */
const props = withDefaults(defineProps<{
  /** Prefix for the ids in this grid, unique on the page. */
  idPrefix?: string
  title?: string
  selectable?: boolean
  /** The symbol of the chosen row, when selectable. */
  selected?: string | undefined
  /** Trading tab: Previous, Next and a page size, instead of scrolling the whole list. */
  paged?: boolean
}>(), { idPrefix: 'positions', title: 'Positions', selectable: false, selected: undefined, paged: false })

const emit = defineEmits<{ select: [symbol: string]; clear: [] }>()

const store = useBlotterStore()
const { positions } = storeToRefs(store)

const direction = positionDirection

/** This grid's own search: Trading and Positions & Trade Details do not share it. */
const search = ref('')
const matchMode = ref<SymbolMatchMode>('contains')
const sort = ref<PositionSort>(DEFAULT_POSITION_SORT)

const visiblePositions = computed(() => sortPositions(filterPositions(positions.value.items, search.value, matchMode.value), sort.value))
const filtersActive = computed(() => search.value.trim() !== '')

const page = ref(1)
const pageSize = ref<(typeof PAGE_SIZES)[number]>(25)
const totalPages = computed(() => Math.max(1, Math.ceil(visiblePositions.value.length / pageSize.value)))
const shownPositions = computed(() => {
  if (!props.paged) return visiblePositions.value
  const start = (page.value - 1) * pageSize.value
  return visiblePositions.value.slice(start, start + pageSize.value)
})
const pageRange = computed(() => {
  const total = visiblePositions.value.length
  if (total === 0) return ''
  const first = (page.value - 1) * pageSize.value + 1
  const last = Math.min(page.value * pageSize.value, total)
  const noun = `${filtersActive.value ? 'matching ' : ''}${total === 1 ? 'position' : 'positions'}`
  return `${first.toLocaleString('en-US')}–${last.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${noun}`
})

watch([visiblePositions, pageSize], () => {
  if (page.value > totalPages.value) page.value = totalPages.value
})
watch([search, matchMode, sort], () => { page.value = 1 })

async function goToPage(next: number, event?: Event): Promise<void> {
  // currentTarget is cleared once the click handler returns, so keep the button before waiting.
  const used = event?.currentTarget
  page.value = Math.min(totalPages.value, Math.max(1, next))
  await nextTick()
  if (!(used instanceof HTMLButtonElement) || !used.disabled) return
  used.closest('nav')?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
}

function setPageSize(size: number): void {
  if (!(PAGE_SIZES as readonly number[]).includes(size)) return
  pageSize.value = size as (typeof PAGE_SIZES)[number]
  page.value = 1
}

function clearFilters(): void {
  search.value = ''
  matchMode.value = 'contains'
  page.value = 1
  if (props.selectable) emit('clear')
}

function sortBy(field: PositionSortField): void {
  sort.value = nextPositionSort(sort.value, field)
}

watch(visiblePositions, (items) => {
  if (!props.selectable || props.selected === undefined) return
  if (!items.some((position) => position.symbol === props.selected)) emit('clear')
})

/** The grid shows this many positions at a time; the rest scroll, under a header that stays in view. */
const VISIBLE_POSITIONS = 25

type PositionColumn = ResizableColumn & ChoosableColumn & { readonly numeric?: boolean }

const COLUMNS: readonly PositionColumn[] = [
  { key: 'symbol', label: 'Symbol', minWidth: 88, maxWidth: 480, essential: true },
  { key: 'direction', label: 'Direction', minWidth: 112, maxWidth: 320 },
  { key: 'netQuantity', label: 'Executed net', minWidth: 136, maxWidth: 800, numeric: true },
  { key: 'averageCost', label: 'Average cost', minWidth: 136, maxWidth: 800, numeric: true },
]

const visibility = useColumnVisibility(COLUMNS)
const visibleColumns = visibility.visibleColumns

const table = ref<HTMLTableElement | null>(null)
const scroller = ref<HTMLElement | null>(null)
const grid = useResizableGrid(visibleColumns, table, scroller)
const { resized, tableStyle, columnStyle, dragging, reset, scrollbarRoom } = grid

const MONEY_COLUMNS = ['netQuantity', 'averageCost'] as const

/** Exact values on: rounded nets and average costs show their exact values too. A column of fixed width grows to fit it. */
const showExact = ref(false)
watch(showExact, async () => {
  if (!grid.resized.value) return
  await nextTick()
  for (const key of MONEY_COLUMNS) if (visibleColumns.value.some((column) => column.key === key)) grid.fitToContents(key)
})

const headingId = computed(() => `${props.idPrefix}-heading`)
const helpId = computed(() => `${props.idPrefix}-resize-help`)
const gridLabel = computed(() => `${props.title.toLowerCase()} grid`)

// ---------------------------------------------------------------------------------------------
// Choosing a row (master grid only)

/** The row the keyboard is on: one tab stop for the whole grid, on that row's symbol. */
const active = ref<string>()

const activeSymbol = computed(() => {
  const items = shownPositions.value
  if (active.value !== undefined && items.some((position) => position.symbol === active.value)) return active.value
  if (props.selected !== undefined && items.some((position) => position.symbol === props.selected)) return props.selected
  return items[0]?.symbol
})

watch(() => props.selected, (symbol) => { if (symbol !== undefined) active.value = symbol })

function choose(position: Position): void {
  if (!props.selectable) return
  active.value = position.symbol
  emit('select', position.symbol)
}

async function focusRow(symbol: string): Promise<void> {
  active.value = symbol
  await nextTick()
  const cells = [...(table.value?.querySelectorAll<HTMLElement>('tbody th[data-symbol]') ?? [])]
  cells.find((cell) => cell.dataset['symbol'] === symbol)?.focus()
}

function onRowKey(event: KeyboardEvent, index: number): void {
  const items = shownPositions.value
  const position = items[index]
  if (position === undefined) return
  let target: number | undefined
  switch (event.key) {
    case 'ArrowDown': target = index + 1; break
    case 'ArrowUp': target = index - 1; break
    case 'PageDown': target = index + VISIBLE_POSITIONS; break
    case 'PageUp': target = index - VISIBLE_POSITIONS; break
    case 'Home': target = 0; break
    case 'End': target = items.length - 1; break
    case 'Enter': case ' ':
      event.preventDefault()
      choose(position)
      return
    default: return
  }
  event.preventDefault()
  const next = items[Math.min(items.length - 1, Math.max(0, target))]
  if (next !== undefined) {
    choose(next)
    void focusRow(next.symbol)
  }
}

function onRowClick(position: Position): void {
  if (!props.selectable) return
  choose(position)
  void focusRow(position.symbol)
}

/** "Total: 179 positions" on the benchmark, once positions have loaded. */
const total = computed(() => {
  const count = visiblePositions.value.length
  const total = positions.value.items.length
  const shown = filtersActive.value ? `${count.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}` : count.toLocaleString('en-US')
  return `Total: ${shown} ${count === 1 && !filtersActive.value ? 'position' : 'positions'}`
})

const caption = computed(() => {
  const count = positions.value.items.length
  const base = `Positions by symbol, ${String(count)} in all. Executed net is the actual position, from Executed trades only; a symbol with only Pending trades is Flat. Executed nets and average costs are rounded to 2 decimal places.`
  return props.selectable ? `${base} Choose a position to see its trades.` : base
})
const sizeId = computed(() => `${props.idPrefix}-page-size`)

</script>

<template>
  <section class="panel positions-panel" :aria-labelledby="headingId">
    <div class="panel-heading">
      <h2 :id="headingId">{{ title }}</h2>
      <div class="panel-actions">
        <button v-if="resized" type="button" class="button-secondary" @click="reset()">
          Reset column widths
        </button>
        <ExactValuesToggle v-model="showExact" :grid-label="gridLabel" />
        <ColumnChooser :visibility="visibility" :grid-label="gridLabel" />
        <button type="button" class="button-secondary refresh-positions" :disabled="positions.loading" @click="store.loadPositions()">
          Refresh
        </button>
      </div>
    </div>

    <p v-if="positions.error" class="alert alert-error" role="alert">
      Positions could not be loaded. {{ positions.error }}
    </p>
    <div class="position-search">
      <div class="field">
        <label :for="`${idPrefix}-symbol-search`">Symbol</label>
        <input
          :id="`${idPrefix}-symbol-search`"
          v-model="search"
          type="search"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          :aria-describedby="`${idPrefix}-symbol-hint`"
        >
      </div>
      <label class="exact-symbol-option" :for="`${idPrefix}-exact-symbol`">
        <input :id="`${idPrefix}-exact-symbol`" v-model="matchMode" type="checkbox" true-value="exact" false-value="contains">
        Exact symbol
      </label>
      <button type="button" class="button-secondary clear-position-filters" @click="clearFilters()">Clear All Filters</button>
      <p :id="`${idPrefix}-symbol-hint`" class="hint position-search-hint">
        All or part of a symbol, any case. Exact symbol matches the whole symbol only, so MS never lists MSFT or MSTR.
      </p>
    </div>

    <template v-if="paged && visiblePositions.length > 0">
      <nav class="pager" :aria-label="`${title} pages, above the table`">
        <p class="pager-range">{{ pageRange }}</p>
        <div class="pager-controls">
          <button type="button" class="button-secondary" :disabled="page <= 1" @click="goToPage(page - 1, $event)">
            Previous<span class="visually-hidden"> page</span>
          </button>
          <span class="pager-position">Page {{ page.toLocaleString('en-US') }} of {{ totalPages.toLocaleString('en-US') }}</span>
          <button type="button" class="button-secondary" :disabled="page >= totalPages" @click="goToPage(page + 1, $event)">
            Next<span class="visually-hidden"> page</span>
          </button>
          <span class="pager-size">
            <label :for="sizeId">Positions per page</label>
            <select :id="sizeId" :value="pageSize" @change="setPageSize(Number(($event.target as HTMLSelectElement).value))">
              <option v-for="size in PAGE_SIZES" :key="size" :value="size">{{ size }}</option>
            </select>
          </span>
        </div>
      </nav>
    </template>
    <p v-if="positions.loaded" class="pager-range positions-total">{{ total }}</p>
    <p v-if="positions.loading && !positions.loaded" class="state" role="status">Loading positions…</p>
    <p v-else-if="positions.loaded && positions.items.length === 0" class="state">No open positions.</p>
    <p v-else-if="positions.loaded && visiblePositions.length === 0" class="state" role="status">No positions match these filters.</p>

    <template v-if="visiblePositions.length > 0">
      <div
        ref="scroller"
        class="table-scroll grid-scroll positions-scroll"
        :tabindex="selectable ? undefined : 0"
        :aria-labelledby="selectable ? undefined : headingId"
        :style="{ '--visible-rows': VISIBLE_POSITIONS, '--scrollbar-room': `${scrollbarRoom}px` }"
      >
        <table
          ref="table"
          class="data-table grid-table positions-table"
          :class="{ 'is-resizing': dragging !== undefined, 'is-selectable': selectable, 'is-fixed': resized }"
          :style="tableStyle"
          :role="selectable ? 'grid' : undefined"
          :aria-readonly="selectable ? 'true' : undefined"
          :aria-labelledby="selectable ? headingId : undefined"
        >
          <caption class="visually-hidden">{{ caption }}</caption>
          <thead>
            <tr>
              <th
                v-for="column in visibleColumns"
                :key="column.key"
                scope="col"
                :class="[`column-${column.key}`, 'sortable', { numeric: column.numeric }]"
                :style="columnStyle(column)"
                :aria-sort="sort.field === column.key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined"
              >
                <button type="button" class="sort-button" @click="sortBy(column.key as PositionSortField)">
                  <span class="column-label">{{ column.label }}</span><span class="sort-indicator" aria-hidden="true">{{ sort.field === column.key ? (sort.direction === 'asc' ? '↑' : '↓') : '↕' }}</span><span class="visually-hidden">, {{ sort.field === column.key ? (sort.direction === 'asc' ? 'sorted ascending; choose to sort descending' : 'sorted descending; choose to sort ascending') : 'choose to sort ascending' }}</span>
                </button>
                <ColumnResizer :column="column" :grid="grid" :help-id="helpId" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(position, index) in shownPositions"
              :key="position.symbol"
              :class="[`position-${direction(position).toLowerCase()}`, { 'is-selected': selectable && position.symbol === selected }]"
              :aria-selected="selectable ? position.symbol === selected : undefined"
              @click="onRowClick(position)"
            >
              <template v-for="column in visibleColumns" :key="column.key">
                <th
                  v-if="column.key === 'symbol'"
                  scope="row"
                  class="symbol"
                  :title="position.symbol"
                  :data-symbol="position.symbol"
                  :tabindex="selectable ? (position.symbol === activeSymbol ? 0 : -1) : undefined"
                  @keydown="selectable ? onRowKey($event, index) : undefined"
                >
                  <span class="cell-text">{{ position.symbol }}</span>
                </th>
                <td v-else-if="column.key === 'direction'" class="direction">
                  <span class="direction-badge" :class="`direction-${direction(position).toLowerCase()}`">
                    {{ direction(position) }}
                  </span>
                </td>
                <td v-else-if="column.key === 'netQuantity'" class="numeric net-quantity">
                  <DecimalValue :value="position.executedNetQuantity" :show-exact="showExact" />
                </td>
                <td v-else-if="column.key === 'averageCost'" class="numeric average-cost"><MoneyValue :value="position.averageCost" :show-exact="showExact" /></td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
      <nav v-if="paged" class="pager" :aria-label="`${title} pages, below the table`">
        <p class="pager-range">{{ pageRange }}</p>
        <div class="pager-controls">
          <button type="button" class="button-secondary" :disabled="page <= 1" @click="goToPage(page - 1, $event)">
            Previous<span class="visually-hidden"> page</span>
          </button>
          <span class="pager-position">Page {{ page.toLocaleString('en-US') }} of {{ totalPages.toLocaleString('en-US') }}</span>
          <button type="button" class="button-secondary" :disabled="page >= totalPages" @click="goToPage(page + 1, $event)">
            Next<span class="visually-hidden"> page</span>
          </button>
        </div>
      </nav>
      <p :id="helpId" class="hint">
        <template v-if="selectable">
          Choose a position to see its trades: click its row, or move with the Up and Down arrow keys. Home, End, Page Up and Page Down also move and select.
        </template>
        <template v-if="paged">
          Previous and Next move a page of positions. The page size is 25, 50 or 100.
        </template>
        <template v-else-if="visiblePositions.length > VISIBLE_POSITIONS">
          Showing {{ VISIBLE_POSITIONS }} positions at a time; scroll the table for the rest.
        </template>
        Executed net is the actual position: Executed trades only. Pending and cancelled trades do not count in it.
        Executed nets and average costs are shown to 2 decimal places; point at one, or turn on Exact values, for its exact value.
        To resize a column, drag the edge of its header, or focus the edge and press the Left or Right arrow key
        (with Shift for larger steps, Home for the narrowest, Enter to fit the contents).
      </p>
    </template>
  </section>
</template>

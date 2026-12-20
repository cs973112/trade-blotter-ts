<script setup lang="ts">
import { computed } from 'vue'

import { formatMoney } from '../lib/decimal-text.ts'

/**
 * A quantity or net in a grid: shown to two decimal places (half to even), never through a
 * JavaScript number. When that hides digits, the exact value is in the tooltip and is read out to
 * screen readers after the rounded one; with `showExact` it is also shown beside it. The value
 * itself is never changed.
 */
const props = withDefaults(defineProps<{ value: string; showExact?: boolean }>(), { showExact: false })

const decimal = computed(() => formatMoney(props.value))
</script>

<template>
  <span class="decimal" :title="decimal.rounded ? `Exactly ${decimal.exact}` : decimal.exact" :data-exact="decimal.exact">{{ decimal.shown }}<span
    v-if="decimal.rounded"
    :class="showExact ? 'exact-inline' : 'visually-hidden'"
  >{{ showExact ? ' ' : ', ' }}exactly {{ decimal.exact }}</span></span>
</template>

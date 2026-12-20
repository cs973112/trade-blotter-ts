<script setup lang="ts">
import { computed, ref, useId } from 'vue'

import { copyIdentifier } from '../lib/copy-id.ts'
import { copiedKey, copyControlKey, markCopied } from '../lib/copy-state.ts'

const props = defineProps<{
  /** The complete id to copy, never a shortened display form. */
  id: string
  /** What this id is: the trade, or its cancellation record. */
  kind: 'trade' | 'cancellation'
}>()

const emit = defineEmits<{
  /** The clipboard write failed, so the cell now shows the failure text. */
  failed: []
}>()

const failed = ref(false)
const failure = ref('')

const instance = useId()
const key = computed(() => `${instance}:${copyControlKey(props.kind, props.id)}`)
const copied = computed(() => copiedKey.value === key.value)
const label = (): string => props.kind === 'cancellation' ? 'Copy cancellation record ID' : 'Copy Trade ID'
const title = computed(() => copied.value ? 'Copied' : failed.value ? failure.value : label())

async function copy(event: Event): Promise<void> {
  event.stopPropagation()
  const result = await copyIdentifier(props.id, props.kind)
  if (result.ok) {
    failed.value = false
    failure.value = ''
    markCopied(key.value)
    return
  }
  failed.value = true
  failure.value = result.message
  if (copiedKey.value === key.value) copiedKey.value = undefined
  emit('failed')
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
}
</script>

<template>
  <span class="copy-id">
    <button
      type="button"
      class="icon-button copy-trade-id"
      :class="{ 'is-copied': copied }"
      :aria-label="`${copied ? 'Copied' : label()}: ${id}`"
      :title="title"
      @click="copy"
      @keydown="onKey"
    >
      <svg v-if="copied" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="M3.2 8.2 6.4 11.4 12.8 4.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <svg v-else viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <rect x="5.2" y="5.2" width="8" height="8" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.4" />
        <path d="M3.2 10.6V3.8A1.2 1.2 0 0 1 4.4 2.6h6.8" fill="none" stroke="currentColor" stroke-width="1.4" />
      </svg>
    </button>
    <span v-if="copied" class="visually-hidden" role="status">Copied</span>
    <span v-else-if="failed" class="copy-id-status copy-id-failed" role="status">{{ failure }}</span>
  </span>
</template>

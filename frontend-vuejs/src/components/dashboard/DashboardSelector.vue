<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { DashboardSummary } from '@/types/dashboard'

const props = defineProps<{
  dashboards: DashboardSummary[]
  modelValue: string
  activeName: string
  disabled?: boolean
  isLoading?: boolean
  isLoadingMore?: boolean
  hasMore?: boolean
}>()
const emit = defineEmits<{
  select: [dashboard: DashboardSummary]
  search: [keyword: string]
  loadMore: []
  nameChange: [name: string]
}>()

const isOpen = ref(false)
const selectorElement = ref<HTMLElement | null>(null)
const searchText = ref('')
let searchTimer: number | undefined

function closeOnOutsideClick(event: PointerEvent): void {
  if (!selectorElement.value?.contains(event.target as Node)) isOpen.value = false
}

function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape') isOpen.value = false
}

function toggle(): void {
  if (props.disabled) return
  isOpen.value = !isOpen.value
}

function updateSearch(): void {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => emit('search', searchText.value.trim()), 300)
}

function select(dashboard: DashboardSummary): void {
  isOpen.value = false
  emit('select', dashboard)
}

function handleScroll(event: Event): void {
  const element = event.currentTarget as HTMLElement
  if (
    element.scrollTop + element.clientHeight >= element.scrollHeight - 24 &&
    props.hasMore &&
    !props.isLoadingMore
  ) {
    emit('loadMore')
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', closeOnOutsideClick)
  document.addEventListener('keydown', closeOnEscape)
})

onBeforeUnmount(() => {
  window.clearTimeout(searchTimer)
  document.removeEventListener('pointerdown', closeOnOutsideClick)
  document.removeEventListener('keydown', closeOnEscape)
})
</script>

<template>
  <div ref="selectorElement" class="dashboard-select" :class="{ 'dashboard-select--open': isOpen }">
    <span class="dashboard-select__label">Dashboard</span>
    <input
      v-if="disabled"
      class="dashboard-select__trigger dashboard-select__name-input"
      type="text"
      :value="activeName"
      aria-label="Dashboard name"
      placeholder="Dashboard name"
      @input="emit('nameChange', ($event.target as HTMLInputElement).value)"
    />
    <button
      v-else
      class="dashboard-select__trigger"
      type="button"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      @click="toggle"
    >
      <span class="dashboard-select__name">{{ activeName || 'Select a dashboard' }}</span>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 8 4 4 4-4" /></svg>
    </button>

    <div v-if="isOpen" class="dashboard-select__menu">
      <label class="dashboard-select__search">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          v-model="searchText"
          type="search"
          placeholder="Search dashboard name…"
          aria-label="Search dashboards by name"
          @input="updateSearch"
        />
      </label>
      <div class="dashboard-select__options" role="listbox" @scroll.passive="handleScroll">
        <p v-if="isLoading" class="dashboard-select__message" role="status">Loading dashboards…</p>
        <p v-else-if="dashboards.length === 0" class="dashboard-select__message">
          {{ searchText ? 'No dashboards match your search.' : 'No dashboards yet.' }}
        </p>
        <div
          v-for="dashboard in dashboards"
          :key="dashboard.id"
          class="dashboard-select__row"
          :class="{ 'is-selected': dashboard.id === modelValue }"
        >
          <button
            class="dashboard-select__option"
            type="button"
            role="option"
            :aria-selected="dashboard.id === modelValue"
            @click="select(dashboard)"
          >
            <span class="dashboard-select__option-name">
              <strong>{{ dashboard.name }}</strong>
              <span v-if="dashboard.isDefault" class="dashboard-select__default"> Default </span>
            </span>
            <small class="dashboard-select__meta">id: {{ dashboard.id }}</small>
            <span v-if="dashboard.id !== modelValue" class="dashboard-select__owner">
              userId: {{ dashboard.userId }}
            </span>
            <svg
              v-if="dashboard.id === modelValue"
              class="dashboard-select__selected-icon"
              viewBox="0 0 20 20"
              aria-label="Selected dashboard"
              role="img"
            >
              <path d="m4.5 10 3.5 3.5 7.5-7.5" />
            </svg>
          </button>
        </div>
        <p v-if="isLoadingMore" class="dashboard-select__message" role="status">Loading more…</p>
        <p v-else-if="dashboards.length && !hasMore" class="dashboard-select__end">
          You’re all caught up
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dashboard-select {
  position: relative;
  display: grid;
  width: 258px;
  min-width: 0;
  flex: 0 1 258px;
  gap: 2px;
  z-index: 20;
}
.dashboard-select__label {
  padding-left: 3px;
  color: #20283a;
  font-size: 12px;
}
.dashboard-select__trigger {
  display: flex;
  width: 100%;
  min-width: 0;
  height: 44px;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 14px;
  border: 1px solid #dce1ea;
  border-radius: 9px;
  background: #fff;
  color: #272d3d;
  cursor: pointer;
  box-shadow: 0 1px 3px rgb(16 24 40 / 5%);
  text-align: left;
}
.dashboard-select__trigger:hover:not(:disabled),
.dashboard-select--open .dashboard-select__trigger {
  border-color: #6558ed;
}
.dashboard-select__name-input {
  outline: 0;
  font: inherit;
  font-size: 14px;
}
.dashboard-select__name-input:focus {
  border-color: #6558ed;
  box-shadow: 0 0 0 2px rgb(101 88 237 / 12%);
}
.dashboard-select__trigger:disabled {
  color: #818797;
  cursor: not-allowed;
}
.dashboard-select__name {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  font-size: 14px;
  font-weight: 500;
  color: #1f2937;
  letter-spacing: -0.1px;
}
.dashboard-select__trigger svg {
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  fill: none;
  stroke: #667085;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}
.dashboard-select__menu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 80;
  width: 100%;
  overflow: hidden;
  padding: 8px;
  border: 1px solid #dce1ea;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 18px 34px rgb(22 24 38 / 16%);
}
.dashboard-select__search {
  display: flex;
  height: 36px;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid #6558ed;
  border-radius: 9px;
  box-shadow: 0 0 0 2px rgb(101 88 237 / 9%);
}
.dashboard-select__search svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  fill: none;
  stroke: #788197;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.dashboard-select__search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #272d3d;
  font: inherit;
  font-size: 11px;
}
.dashboard-select__options {
  max-height: 270px;
  overflow-y: auto;
  margin-top: 8px;
}
.dashboard-select__row {
  position: relative;
  display: block;
  border-radius: 8px;
}
.dashboard-select__row.is-selected,
.dashboard-select__row:hover {
  background: #f1f0ff;
}
.dashboard-select__option {
  display: grid;
  width: 100%;
  min-height: 52px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto auto;
  align-items: center;
  gap: 2px 6px;
  padding: 7px 8px;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: #20283a;
  cursor: pointer;
  text-align: left;
}
.dashboard-select__option:focus-visible {
  outline: 2px solid #6558ed;
  outline-offset: -2px;
}
.dashboard-select__option-name {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 7px;
}
.dashboard-select__option-name strong {
  overflow: hidden;
  font-size: 11px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dashboard-select__meta,
.dashboard-select__owner {
  color: #788197;
  font-size: 10px;
  white-space: nowrap;
}
.dashboard-select__meta {
  grid-column: 1;
  grid-row: 2;
}
.dashboard-select__owner {
  grid-column: 2;
  grid-row: 2;
  align-self: end;
  padding-right: 4px;
}
.dashboard-select__default {
  flex: 0 0 auto;
  padding: 3px 6px;
  border: 1px solid #dfdcff;
  border-radius: 4px;
  background: #fff;
  color: #5147d9;
  font-size: 9px;
  font-weight: 600;
  white-space: nowrap;
}
.dashboard-select__selected-icon {
  width: 16px;
  height: 16px;
  grid-column: 2;
  grid-row: 1 / 3;
  flex: 0 0 auto;
  margin: 0 9px 0 0;
  fill: none;
  stroke: #5147d9;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.dashboard-select__message,
.dashboard-select__end {
  margin: 0;
  padding: 15px 8px;
  color: #747d90;
  font-size: 11px;
  text-align: center;
}
.dashboard-select__end {
  padding-top: 9px;
  font-size: 10px;
}
@media (max-width: 620px) {
  .dashboard-select {
    width: 100%;
    flex-basis: 258px;
  }
}
</style>

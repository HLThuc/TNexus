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
  <div
    ref="selectorElement"
    class="dashboard-select"
    :class="{ 'dashboard-select--open': isOpen, 'dashboard-select--editing': disabled }"
  >
    <div v-if="disabled" class="dashboard-select__name-field">
      <input
        class="dashboard-select__name-input"
        type="text"
        :value="activeName"
        aria-label="Dashboard name"
        placeholder="Dashboard name"
        @input="emit('nameChange', ($event.target as HTMLInputElement).value)"
      />
      <span class="dashboard-select__name-label" aria-hidden="true">name</span>
    </div>
    <button
      v-else
      class="dashboard-select__trigger"
      type="button"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      @click="toggle"
    >
      <svg class="dashboard-select__grid-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </svg>
      <span class="dashboard-select__name">{{ activeName || 'Select a dashboard' }}</span>
      <span class="dashboard-select__action">DASHBOARDS</span>
      <span class="dashboard-select__chevron" aria-hidden="true">
        <svg viewBox="0 0 20 20"><path d="m5 7.5 5 5 5-5" /></svg>
      </span>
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
            :class="{ 'has-default': dashboard.isDefault }"
            type="button"
            role="option"
            :aria-selected="dashboard.id === modelValue"
            @click="select(dashboard)"
          >
            <svg class="dashboard-select__option-icon" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
            <span class="dashboard-select__option-name">
              <strong>{{ dashboard.name }}</strong>
            </span>
            <span v-if="dashboard.isDefault" class="dashboard-select__default"> Default </span>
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
      <div class="dashboard-select__footer" aria-hidden="true">
        <svg viewBox="0 0 20 20"><path d="m5 7.5 5 5 5-5" /></svg>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dashboard-select {
  position: relative;
  display: grid;
  width: min(403px, 45vw);
  min-width: 0;
  flex: 0 1 403px;
  gap: 3px;
}
.dashboard-select--open {
  z-index: 20;
}
.dashboard-select--editing {
  width: min(330px, 45vw);
  flex-basis: 330px;
}
.dashboard-select__name-field {
  display: flex;
  width: 100%;
  height: 40px;
  min-width: 0;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border: 1px solid #dde0e7;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 2px 5px rgb(16 24 40 / 5%);
}
.dashboard-select__name-field:focus-within {
  border-color: #9aa8cc;
  box-shadow: 0 0 0 3px rgb(84 105 165 / 12%);
}
.dashboard-select__name-input {
  width: 0;
  height: 100%;
  min-width: 0;
  flex: 1 1 auto;
  padding: 0 8px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #20283a;
  font: inherit;
  font-size: 12px;
}
.dashboard-select__name-label {
  display: grid;
  min-width: 50px;
  height: 30px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 0 5px 5px 0;
  background: #536da9;
  color: #fff;
  font-size: 12px;
  line-height: 1;
}
.dashboard-select__trigger {
  display: flex;
  width: 100%;
  min-width: 0;
  height: 38px;
  align-items: center;
  gap: 9px;
  padding: 3px;
  border: 1px solid #aeb8d4;
  border-radius: 10px;
  background: #fff;
  color: #272d3d;
  cursor: pointer;
  box-shadow:
    0 0 0 3px rgb(84 105 165 / 12%),
    0 2px 6px rgb(16 24 40 / 8%);
  text-align: left;
}
.dashboard-select__trigger:hover:not(:disabled),
.dashboard-select--open .dashboard-select__trigger {
  border-color: #586eaa;
  box-shadow:
    0 0 0 4px rgb(84 105 165 / 16%),
    0 3px 8px rgb(16 24 40 / 10%);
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
  padding-left: 2px;
  color: #141923;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.25px;
}
.dashboard-select__grid-icon {
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  margin-left: 5px;
  fill: none;
  stroke: #41495c;
  stroke-width: 1.8;
}
.dashboard-select__action {
  display: flex;
  height: 100%;
  flex: 0 0 auto;
  align-items: center;
  padding: 0 11px;
  border-left: 1px solid rgb(255 255 255 / 22%);
  background: #536da9;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.3px;
}
.dashboard-select__chevron {
  display: grid;
  width: 27px;
  height: 100%;
  flex: 0 0 auto;
  place-items: center;
  margin-left: -9px;
  border-radius: 0 7px 7px 0;
  background: #465f98;
}
.dashboard-select__chevron svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #fff;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.dashboard-select__menu {
  position: absolute;
  top: calc(100% + 7px);
  left: 0;
  z-index: 80;
  width: 100%;
  overflow: hidden;
  padding: 8px 8px 0;
  border: 1px solid #e1e3eb;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 18px 34px rgb(22 24 38 / 18%);
}
.dashboard-select__search {
  display: flex;
  height: 36px;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid #c9cbd3;
  border-radius: 10px;
  background: #fff;
  box-shadow: inset 0 1px 2px rgb(16 24 40 / 3%);
}
.dashboard-select__search:focus-within {
  border-color: #788bbd;
  box-shadow: 0 0 0 3px rgb(84 105 165 / 12%);
}
.dashboard-select__search svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  fill: none;
  stroke: #667085;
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
  font-size: 13px;
}
.dashboard-select__options {
  max-height: min(254px, 55vh);
  overflow-y: auto;
  margin: 7px -8px 0;
  padding: 0 8px;
  scrollbar-color: #858991 #f0f0f2;
  scrollbar-width: thin;
}
.dashboard-select__row {
  position: relative;
  display: block;
  border-radius: 8px;
}
.dashboard-select__row.is-selected,
.dashboard-select__row:hover {
  background: #e8edfb;
}
.dashboard-select__option {
  display: grid;
  width: 100%;
  min-height: 49px;
  min-width: 0;
  grid-template-columns: 27px minmax(0, 1fr) auto 8px 20px;
  grid-template-rows: auto auto;
  align-items: center;
  gap: 2px 6px;
  padding: 6px 9px;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: #20283a;
  cursor: pointer;
  text-align: left;
}
.dashboard-select__option:focus-visible {
  outline: 2px solid #586eaa;
  outline-offset: -2px;
}
.dashboard-select__option-icon {
  width: 18px;
  height: 18px;
  grid-column: 1;
  grid-row: 1 / 3;
  fill: none;
  stroke: #41495c;
  stroke-width: 1.8;
}
.dashboard-select__option-name {
  display: block;
  grid-column: 2;
  grid-row: 1;
  min-width: 0;
}
.dashboard-select__option-name strong {
  display: block;
  min-width: 0;
  overflow: hidden;
  color: #11151e;
  font-size: 13px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dashboard-select__default {
  grid-column: 3 / 6;
  grid-row: 1;
  justify-self: end;
}
.dashboard-select__meta,
.dashboard-select__owner {
  color: #788197;
  font-size: 11px;
  white-space: nowrap;
}
.dashboard-select__meta {
  grid-column: 2;
  grid-row: 2;
}
.dashboard-select__owner {
  grid-column: 3 / 6;
  grid-row: 2;
  align-self: end;
  justify-self: end;
  padding-right: 2px;
}
.dashboard-select__default {
  padding: 3px 5px;
  border: 1px solid #d4def5;
  border-radius: 5px;
  background: #e4ebfa;
  color: #344f88;
  font-size: 9px;
  font-weight: 600;
  white-space: nowrap;
}
.dashboard-select__selected-icon {
  width: 15px;
  height: 15px;
  grid-column: 5;
  grid-row: 1 / 3;
  flex: 0 0 auto;
  margin: 0 6px 0 9px;
  fill: none;
  stroke: #344f88;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.dashboard-select__option.has-default .dashboard-select__selected-icon {
  grid-row: 2;
  align-self: center;
}
.dashboard-select__message,
.dashboard-select__end {
  margin: 0;
  padding: 13px 6px;
  color: #747d90;
  font-size: 11px;
  text-align: center;
}
.dashboard-select__end {
  padding-top: 8px;
  font-size: 10px;
}
.dashboard-select__footer {
  display: grid;
  height: 35px;
  place-items: center;
  margin: 0 -8px;
  border-top: 1px solid #e4e5e9;
}
.dashboard-select__footer svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: #747983;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
@media (max-width: 620px) {
  .dashboard-select {
    width: 100%;
    flex: 1 1 0;
  }
  .dashboard-select--editing {
    width: 100%;
    flex-basis: 0;
  }
  .dashboard-select__trigger {
    height: 40px;
    gap: 6px;
  }
  .dashboard-select__grid-icon,
  .dashboard-select__action {
    display: none;
  }
  .dashboard-select__name {
    font-size: 13px;
  }
  .dashboard-select__chevron {
    width: 24px;
    margin-left: -6px;
  }
  .dashboard-select__option {
    grid-template-columns: minmax(0, 1fr) auto 4px 16px;
    min-height: 49px;
    padding-right: 5px;
    padding-left: 7px;
  }
  .dashboard-select__option-icon {
    display: none;
  }
  .dashboard-select__option-name,
  .dashboard-select__meta {
    grid-column: 1;
  }
  .dashboard-select__default,
  .dashboard-select__owner {
    grid-column: 2 / 5;
  }
  .dashboard-select__selected-icon {
    grid-column: 4;
  }
  .dashboard-select__option-name strong {
    font-size: 12px;
  }
  .dashboard-select__meta,
  .dashboard-select__owner {
    font-size: 10px;
  }
  .dashboard-select__owner {
    grid-column: 3 / 6;
  }
  .dashboard-select__selected-icon {
    margin-right: 3px;
    margin-left: 5px;
  }
}
</style>

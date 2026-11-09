<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import { getRules } from '@/services/rules'
import type { Rule } from '@/types/rule'

const PAGE_SIZE = 8
const router = useRouter()
const rules = ref<Rule[]>([])
const search = ref('')
const statusFilter = ref('ALL')
const conditionFilter = ref('ALL')
const page = ref(1)
const isLoading = ref(true)
const errorMessage = ref('')

const filteredRules = computed(() => {
  const query = search.value.trim().toLowerCase()
  return rules.value.filter((rule) => {
    const matchesName = !query || rule.name.toLowerCase().includes(query)
    const matchesStatus =
      statusFilter.value === 'ALL' ||
      (statusFilter.value === 'ENABLED' ? rule.isActive : !rule.isActive)
    const matchesCondition =
      conditionFilter.value === 'ALL' || rule.condition?.type === conditionFilter.value
    return matchesName && matchesStatus && matchesCondition
  })
})
const totalPages = computed(() => Math.max(1, Math.ceil(filteredRules.value.length / PAGE_SIZE)))
const visibleRules = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return filteredRules.value.slice(start, start + PAGE_SIZE)
})
const pageNumbers = computed(() =>
  Array.from({ length: totalPages.value }, (_, index) => index + 1),
)
const rangeStart = computed(() =>
  filteredRules.value.length ? (page.value - 1) * PAGE_SIZE + 1 : 0,
)
const rangeEnd = computed(() => Math.min(page.value * PAGE_SIZE, filteredRules.value.length))
const conditionOptions = computed(() => {
  const types = new Set(rules.value.map((rule) => rule.condition?.type).filter(Boolean))
  return ['ALL', ...types]
})

async function loadRules(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    rules.value = await getRules()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load rules.'
  } finally {
    isLoading.value = false
  }
}

function conditionLabel(type?: string): string {
  if (!type || type === 'NONE') return 'N/A'
  if (type === 'THRESHOLD') return 'Threshold'
  if (type === 'SCHEDULE_DAILY') return 'Daily'
  if (type === 'SCHEDULE_WEEKLY') return 'Weekly'
  if (type === 'SCHEDULE_MONTHLY') return 'Monthly'
  if (type.startsWith('SCHEDULE')) return 'Schedule'
  if (type === 'ONCE') return 'Once'
  return type
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (letter) => letter.toUpperCase())
}

function openRule(rule: Rule): void {
  void router.push({ name: 'rule-detail', params: { id: rule.id } })
}

function createRule(): void {
  void router.push({ name: 'rule-create' })
}

function changeFilter(): void {
  page.value = 1
}

onMounted(() => void loadRules())
</script>

<template>
  <WorkspaceLayout>
    <section class="rules-page" aria-labelledby="rules-heading">
      <div class="rules-heading">
        <div>
          <div class="heading-title">
            <h2 id="rules-heading">All rules</h2>
            <span class="rules-count">{{ filteredRules.length }} rules</span>
          </div>
          <p>View your automation rules, statuses, and condition types.</p>
        </div>
        <button class="create-rule-button" type="button" @click="createRule">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
          Create rule
        </button>
      </div>

      <div class="rules-toolbar">
        <label class="search-box">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.8" cy="8.8" r="5.5" />
            <path d="m13 13 4 4" />
          </svg>
          <input
            v-model="search"
            type="search"
            placeholder="Search rules by name"
            aria-label="Search rules by name"
            @input="changeFilter"
          />
        </label>
        <div class="filter-controls">
          <label class="select-wrap">
            <span class="sr-only">Filter by status</span>
            <select v-model="statusFilter" @change="changeFilter">
              <option value="ALL">All statuses</option>
              <option value="ENABLED">Enabled</option>
              <option value="DISABLED">Disabled</option>
            </select>
          </label>
          <label class="select-wrap condition-select">
            <span class="sr-only">Filter by condition type</span>
            <select v-model="conditionFilter" @change="changeFilter">
              <option value="ALL">All condition types</option>
              <option v-for="type in conditionOptions.slice(1)" :key="type" :value="type">
                {{ conditionLabel(type) }}
              </option>
            </select>
          </label>
          <button
            class="refresh-button"
            type="button"
            aria-label="Refresh rules"
            @click="loadRules"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path
                d="M16.5 8A6.7 6.7 0 0 0 4.7 5.5L3.5 7M3.5 4v3h3M3.5 12a6.7 6.7 0 0 0 11.8 2.5l1.2-1.5m0 3v-3h-3"
              />
            </svg>
          </button>
        </div>
      </div>

      <section class="rules-table-card" aria-label="Rules list" :aria-busy="isLoading">
        <p v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Rule name</th>
                <th scope="col">Status</th>
                <th scope="col">Condition type</th>
                <th scope="col" class="details-heading">Details</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="rule in visibleRules"
                :key="rule.id"
                class="rule-row"
                @click="openRule(rule)"
              >
                <td>
                  <button class="rule-name" type="button" @click.stop="openRule(rule)">
                    {{ rule.name }}
                  </button>
                </td>
                <td>
                  <span class="status-pill" :class="rule.isActive ? 'is-enabled' : 'is-disabled'">
                    <i aria-hidden="true"></i>{{ rule.isActive ? 'Enabled' : 'Disabled' }}
                  </span>
                </td>
                <td>
                  <span class="condition-label">
                    <svg
                      v-if="rule.condition?.type === 'THRESHOLD'"
                      viewBox="0 0 20 20"
                      aria-hidden="true"
                    >
                      <path d="M3 5h14M3 10h14M3 15h14M7 3v4m6 1v4m-3 1v4" />
                    </svg>
                    <svg
                      v-else-if="
                        rule.condition?.type?.startsWith('SCHEDULE') ||
                        rule.condition?.type === 'ONCE'
                      "
                      viewBox="0 0 20 20"
                      aria-hidden="true"
                    >
                      <circle cx="10" cy="10" r="7" />
                      <path d="M10 6v4l2.5 1.5" />
                    </svg>
                    {{ conditionLabel(rule.condition?.type) }}
                  </span>
                </td>
                <td class="details-cell">
                  <button class="details-button" type="button" @click.stop="openRule(rule)">
                    Details <span aria-hidden="true">→</span>
                  </button>
                </td>
              </tr>
              <tr v-if="isLoading && rules.length === 0">
                <td colspan="4">
                  <div class="table-message"><span class="spinner"></span>Loading rules…</div>
                </td>
              </tr>
              <tr v-else-if="!isLoading && visibleRules.length === 0">
                <td colspan="4">
                  <div class="empty-state">
                    <span class="empty-symbol" aria-hidden="true">⌁</span>
                    <strong>{{ rules.length ? 'No matching rules' : 'No rules yet' }}</strong>
                    <p>
                      {{
                        rules.length
                          ? 'Try adjusting your search or filters.'
                          : 'Automation rules will appear here when they are created.'
                      }}
                    </p>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <footer class="table-footer">
          <span>Showing {{ rangeStart }}–{{ rangeEnd }} of {{ filteredRules.length }} rules</span>
          <nav class="pagination" aria-label="Rules pagination">
            <button type="button" :disabled="page <= 1" @click="page--">
              ‹ <span>Previous</span>
            </button>
            <button
              v-for="number in pageNumbers"
              :key="number"
              type="button"
              :class="{ 'is-current': page === number }"
              :aria-current="page === number ? 'page' : undefined"
              @click="page = number"
            >
              {{ number }}
            </button>
            <button type="button" :disabled="page >= totalPages" @click="page++">
              <span>Next</span> ›
            </button>
          </nav>
        </footer>
      </section>
    </section>
  </WorkspaceLayout>
</template>

<style scoped>
.rules-page {
  min-height: 100%;
  color: #202233;
}
.rules-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: -4px 0 29px;
}
.create-rule-button {
  display: inline-flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 15px;
  border: 1px solid #5147d9;
  border-radius: 8px;
  background: #5147d9;
  color: #fff;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.create-rule-button:hover {
  border-color: #4339c5;
  background: #4339c5;
}
.create-rule-button svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}
.heading-title {
  display: flex;
  align-items: center;
  gap: 14px;
}
h2 {
  margin: 0;
  font-size: 24px;
  letter-spacing: -0.7px;
}
.rules-heading p {
  margin: 6px 0 0;
  color: #71809c;
  font-size: 13px;
}
.rules-count {
  padding: 7px 13px;
  border-radius: 20px;
  background: #f0effb;
  color: #5147d9;
  font-size: 12px;
  white-space: nowrap;
}
.rules-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 20px;
}
.search-box {
  display: flex;
  width: min(320px, 100%);
  height: 40px;
  align-items: center;
  gap: 9px;
  padding: 0 12px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  background: #fff;
}
.search-box:focus-within {
  border-color: #7772e8;
  box-shadow: 0 0 0 3px rgb(81 71 217 / 10%);
}
.search-box svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: #71809c;
  stroke-width: 1.7;
  stroke-linecap: round;
}
.search-box input {
  width: 100%;
  border: 0;
  outline: 0;
  color: #202233;
  font-size: 13px;
}
.search-box input::placeholder {
  color: #778198;
}
.filter-controls {
  display: flex;
  align-items: center;
  gap: 12px;
}
.select-wrap {
  position: relative;
}
.select-wrap::after {
  position: absolute;
  top: 16px;
  right: 13px;
  width: 7px;
  height: 7px;
  border-right: 1.5px solid #71809c;
  border-bottom: 1.5px solid #71809c;
  content: '';
  pointer-events: none;
  transform: rotate(45deg);
}
select {
  width: 134px;
  height: 40px;
  appearance: none;
  padding: 0 32px 0 13px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  background: #fff;
  color: #30364a;
  font-size: 12px;
  cursor: pointer;
}
.condition-select select {
  width: 176px;
}
.refresh-button {
  display: none;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  background: white;
  color: #5147d9;
  cursor: pointer;
}
.refresh-button svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.rules-table-card {
  overflow: hidden;
  border: 1px solid #d9deea;
  border-radius: 12px;
  background: #fff;
}
.table-scroll {
  overflow-x: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
th {
  height: 47px;
  padding: 0 23px;
  background: #fafaff;
  color: #637493;
  font-size: 12px;
  font-weight: 600;
}
td {
  height: 63px;
  padding: 0 23px;
  border-top: 1px solid #e8ebf2;
  color: #202233;
  font-size: 13px;
}
th:nth-child(1) {
  width: 47%;
}
th:nth-child(2) {
  width: 18%;
}
th:nth-child(3) {
  width: 24%;
}
.rule-row {
  cursor: pointer;
  transition: background 0.12s;
}
.rule-row:hover {
  background: #fbfbff;
}
.rule-name {
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-size: 13px;
}
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 10px;
  border-radius: 16px;
  font-size: 11px;
  font-weight: 500;
}
.status-pill i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.is-enabled {
  background: #edf8f2;
  color: #19805b;
}
.is-disabled {
  background: #f0f1f4;
  color: #747a8b;
}
.condition-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #687b9b;
}
.condition-label svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.details-heading,
.details-cell {
  text-align: center;
}
.details-button {
  min-width: 92px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid #e3e1ff;
  border-radius: 8px;
  background: #fff;
  color: #5147d9;
  cursor: pointer;
  font-size: 12px;
}
.details-button:hover {
  background: #f7f6ff;
}
.details-button span {
  margin-left: 8px;
  font-size: 16px;
}
.table-footer {
  display: flex;
  min-height: 68px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 22px;
  border-top: 1px solid #e8ebf2;
  color: #687b9b;
  font-size: 12px;
}
.pagination {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pagination button {
  min-width: 36px;
  height: 36px;
  padding: 0 10px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  background: #fff;
  color: #526687;
  cursor: pointer;
  font-size: 12px;
}
.pagination button:first-child,
.pagination button:last-child {
  min-width: auto;
}
.pagination button.is-current {
  border-color: #f0effb;
  background: #f0effb;
  color: #5147d9;
}
.pagination button:disabled {
  color: #b6bfd0;
  cursor: not-allowed;
}
.empty-state,
.table-message {
  display: flex;
  min-height: 220px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #687b9b;
}
.empty-state strong {
  color: #30364a;
  font-size: 14px;
}
.empty-state p {
  margin: 0;
  font-size: 12px;
}
.empty-symbol {
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  margin-bottom: 4px;
  border-radius: 12px;
  background: #f0effb;
  color: #5147d9;
  font-size: 27px;
}
.error-message {
  margin: 0;
  padding: 12px 20px;
  background: #fff4f3;
  color: #b42318;
  font-size: 12px;
}
.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid #dedcf8;
  border-top-color: #5147d9;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  clip-path: inset(50%);
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 760px) {
  .rules-toolbar {
    align-items: stretch;
    flex-direction: column;
  }
  .search-box {
    width: auto;
  }
  .filter-controls {
    justify-content: flex-end;
  }
  .refresh-button {
    display: grid;
  }
}
@media (max-width: 520px) {
  .rules-heading {
    align-items: flex-start;
  }
  .heading-title {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }
  .filter-controls {
    align-items: stretch;
    flex-wrap: wrap;
  }
  .select-wrap {
    flex: 1;
  }
  select,
  .condition-select select {
    width: 100%;
  }
  .table-footer {
    align-items: flex-start;
    flex-direction: column;
  }
  .pagination {
    width: 100%;
    justify-content: flex-end;
    gap: 5px;
  }
  .pagination button {
    min-width: 32px;
    padding: 0 7px;
  }
  .pagination button span {
    display: none;
  }
}
</style>

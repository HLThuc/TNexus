<script setup lang="ts">
import { computed } from 'vue'
import BaseDeviceSelect from '@/components/base/BaseDeviceSelect.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import type { RuleCondition } from '@/types/rule'

const condition = defineModel<RuleCondition>({ required: true })
const minInterval = defineModel<number>('minInterval', { required: true })

defineProps<{
  editing: boolean
  deviceOptions: Array<{ id: string; name: string }>
}>()

const operators = [
  { value: '>', label: 'Greater than' },
  { value: '>=', label: 'Greater than or equal' },
  { value: '<', label: 'Less than' },
  { value: '<=', label: 'Less than or equal' },
  { value: '===', label: 'Equal to' },
  { value: '!==', label: 'Not equal to' },
]
const scopes = ['TELEMETRY', 'CLIENT', 'SERVER', 'SHARED']
const conditionTypes = [
  { value: 'THRESHOLD', label: 'Threshold' },
  { value: 'ONCE', label: 'Once' },
  { value: 'SCHEDULE_DAILY', label: 'Daily' },
  { value: 'SCHEDULE_WEEKLY', label: 'Weekly' },
  { value: 'SCHEDULE_MONTHLY', label: 'Monthly' },
]
const weekDays = [
  { value: 'MONDAY', label: 'Mon' },
  { value: 'TUESDAY', label: 'Tue' },
  { value: 'WEDNESDAY', label: 'Wed' },
  { value: 'THURSDAY', label: 'Thu' },
  { value: 'FRIDAY', label: 'Fri' },
  { value: 'SATURDAY', label: 'Sat' },
  { value: 'SUNDAY', label: 'Sun' },
]
const monthDays = Array.from({ length: 31 }, (_, index) => index + 1)
const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const scopeLabels: Record<string, string> = {
  TELEMETRY: 'Telemetry',
  CLIENT: 'Client Attributes',
  SERVER: 'Server Attributes',
  SHARED: 'Shared Attributes',
}
const conditionTypeLabel = computed(
  () =>
    conditionTypes.find((option) => option.value === condition.value.type)?.label ||
    condition.value.type.replaceAll('_', ' '),
)

function setConditionType(type: string): void {
  condition.value.type = type
  if (type === 'THRESHOLD') {
    Object.assign(condition.value, {
      deviceId: '',
      scope: 'TELEMETRY',
      metricName: '',
      operator: '>',
      value: '',
    })
  } else if (type === 'ONCE') {
    Object.assign(condition.value, { startTime: '', days: undefined, timeZone: undefined })
  } else {
    Object.assign(condition.value, {
      startTime: '',
      days: type === 'SCHEDULE_WEEKLY' || type === 'SCHEDULE_MONTHLY' ? [] : undefined,
      timeZone: browserTimeZone,
    })
  }
}

function toggleWeekDay(day: string): void {
  const selected = new Set((condition.value.days || []).map(String))
  if (selected.has(day)) selected.delete(day)
  else selected.add(day)
  condition.value.days = weekDays.map((item) => item.value).filter((value) => selected.has(value))
}

function toggleMonthDay(day: number): void {
  const selected = new Set((condition.value.days || []).map(Number))
  if (selected.has(day)) selected.delete(day)
  else selected.add(day)
  condition.value.days = [...selected].sort((a, b) => a - b)
}

function formatSelectedDays(): string {
  if (!condition.value.days?.length) return 'No days selected'
  if (condition.value.type === 'SCHEDULE_WEEKLY') {
    return weekDays
      .filter((day) => condition.value.days?.includes(day.value))
      .map((day) => day.label)
      .join(', ')
  }
  return [...condition.value.days].sort((a, b) => Number(a) - Number(b)).join(', ')
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string') return value
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function formatEditableValue(value: unknown): string {
  return typeof value === 'string' ? JSON.stringify(value) : formatValue(value)
}

function parseEditableValue(value: string): unknown {
  const trimmedValue = value.trim()
  if (
    trimmedValue.length >= 2 &&
    ((trimmedValue.startsWith("'") && trimmedValue.endsWith("'")) ||
      (trimmedValue.startsWith('"') && trimmedValue.endsWith('"')))
  ) {
    if (trimmedValue.startsWith("'")) {
      return trimmedValue.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\')
    }
  }
  try {
    return JSON.parse(trimmedValue) as unknown
  } catch {
    return value
  }
}

function displayScope(scope?: string): string {
  return scope ? scopeLabels[scope] || scope.replaceAll('_', ' ') : '—'
}

function formatStartTime(value?: string, timeZone?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return date.toLocaleString(undefined, timeZone ? { timeZone } : undefined)
  } catch {
    return date.toLocaleString()
  }
}
</script>

<template>
  <section class="condition-card" aria-labelledby="primary-condition-heading">
    <div class="card-title">
      <h3 id="primary-condition-heading">Primary condition</h3>
      <span class="type-chip">{{ conditionTypeLabel }}</span>
    </div>
    <div v-if="editing" class="field-grid condition-fields">
      <label class="field field-type">
        <span>Condition type</span>
        <BaseSelect
          :model-value="condition.type"
          :options="conditionTypes"
          aria-label="Condition type"
          @update:model-value="setConditionType"
        />
      </label>
      <template v-if="condition.type === 'THRESHOLD'">
        <label class="field field-device">
          <span>Device</span>
          <BaseDeviceSelect
            :model-value="condition.deviceId || ''"
            :devices="deviceOptions"
            placeholder="Select a device"
            aria-label="Device"
            @update:model-value="condition.deviceId = $event"
          />
        </label>
        <label class="field field-scope">
          <span>Scope</span>
          <BaseSelect
            :model-value="condition.scope || ''"
            :options="scopes.map((scope) => ({ value: scope, label: displayScope(scope) }))"
            aria-label="Scope"
            @update:model-value="condition.scope = $event"
          />
        </label>
        <label class="field field-metric"
          ><span>Metric name</span><input v-model="condition.metricName"
        /></label>
        <label class="field field-operator">
          <span>Operator</span>
          <BaseSelect
            :model-value="condition.operator || ''"
            :options="operators"
            aria-label="Operator"
            @update:model-value="condition.operator = $event"
          />
        </label>
        <label class="field field-value">
          <span>Value</span>
          <input
            :value="formatEditableValue(condition.value)"
            @change="
              condition.value = parseEditableValue(($event.target as HTMLInputElement).value)
            "
          />
        </label>
      </template>
      <template v-else>
        <label class="field field-start">
          <span>{{ condition.type === 'ONCE' ? 'Run at' : 'Start date and time' }}</span>
          <input v-model="condition.startTime" type="datetime-local" />
        </label>
        <div v-if="condition.type === 'SCHEDULE_WEEKLY'" class="field day-picker-field">
          <span>Repeat on</span>
          <div class="weekday-picker" role="group" aria-label="Choose days of the week">
            <button
              v-for="day in weekDays"
              :key="day.value"
              type="button"
              :class="{ 'is-selected': condition.days?.includes(day.value) }"
              :aria-pressed="condition.days?.includes(day.value) || false"
              @click="toggleWeekDay(day.value)"
            >
              {{ day.label }}
            </button>
          </div>
          <small>Select one or more days.</small>
        </div>
        <div v-else-if="condition.type === 'SCHEDULE_MONTHLY'" class="field day-picker-field">
          <span>Repeat on days</span>
          <div class="monthday-picker" role="group" aria-label="Choose days of the month">
            <button
              v-for="day in monthDays"
              :key="day"
              type="button"
              :class="{ 'is-selected': condition.days?.includes(day) }"
              :aria-pressed="condition.days?.includes(day) || false"
              :aria-label="`Day ${day}`"
              @click="toggleMonthDay(day)"
            >
              {{ day }}
            </button>
          </div>
          <small>Select one or more dates (1–31).</small>
        </div>
      </template>
      <label class="field field-interval">
        <span>Min interval (seconds, min 60s)</span
        ><input v-model.number="minInterval" type="number" min="60" />
      </label>
    </div>
    <div v-else class="field-grid condition-fields readonly-fields">
      <template v-if="condition.type === 'THRESHOLD'">
        <div class="field field-device">
          <span>Device ID</span><output>{{ condition.deviceId || '—' }}</output>
        </div>
        <div class="field field-scope">
          <span>Scope</span><output>{{ displayScope(condition.scope) }}</output>
        </div>
        <div class="field field-metric">
          <span>Metric name</span><output>{{ condition.metricName || '—' }}</output>
        </div>
        <div class="field field-operator">
          <span>Operator</span>
          <output>{{
            operators.find((item) => item.value === condition.operator)?.label ||
            condition.operator ||
            '—'
          }}</output>
        </div>
        <div class="field field-value">
          <span>Value</span><output>{{ formatValue(condition.value) }}</output>
        </div>
      </template>
      <template v-else>
        <div class="field field-start">
          <span>{{ condition.type === 'ONCE' ? 'Run at' : 'Start date and time' }}</span>
          <output>{{ formatStartTime(condition.startTime, condition.timeZone) }}</output>
        </div>
        <div
          v-if="condition.type === 'SCHEDULE_WEEKLY' || condition.type === 'SCHEDULE_MONTHLY'"
          class="field field-days"
        >
          <span>{{
            condition.type === 'SCHEDULE_WEEKLY' ? 'Repeats on' : 'Days of the month'
          }}</span>
          <output>{{ formatSelectedDays() }}</output>
        </div>
      </template>
      <div class="field field-interval">
        <span>Min interval (seconds)</span><output>{{ minInterval }}</output>
      </div>
    </div>
  </section>
</template>

<style scoped>
.condition-card {
  padding: 21px 23px;
  border: 1px solid #d9deea;
  border-radius: 12px;
  background: #fff;
}
.card-title {
  display: flex;
  align-items: center;
  gap: 13px;
  margin-bottom: 20px;
}
.card-title h3 {
  margin: 0;
  font-size: 15px;
}
.type-chip {
  padding: 5px 10px;
  border-radius: 5px;
  background: #f0effb;
  color: #5147d9;
  font-size: 10px;
  font-weight: 600;
}
.field-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 15px 16px;
}
.field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
  color: #7788a6;
  font-size: 10px;
}
.field input,
.field select,
.field output {
  width: 100%;
  min-width: 0;
  height: 36px;
  box-sizing: border-box;
  padding: 0 11px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  background: #fff;
  color: #30364a;
  font-size: 12px;
}
.field select {
  appearance: auto;
}
.field output {
  display: flex;
  align-items: center;
  overflow: hidden;
  background: #fcfcfe;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.field-device {
  grid-column: span 1;
}
.field-scope,
.field-metric,
.field-operator {
  grid-column: span 3;
}
.field-value {
  grid-column: span 1;
}
.field-type {
  grid-column: span 2;
}
.field-start {
  grid-column: span 4;
}
.field-days {
  grid-column: span 5;
}
.day-picker-field {
  grid-column: 1 / -1;
}
.weekday-picker,
.monthday-picker {
  display: grid;
  gap: 8px;
}
.weekday-picker {
  grid-template-columns: repeat(7, minmax(0, 1fr));
}
.monthday-picker {
  grid-template-columns: repeat(7, minmax(36px, 44px));
}
.weekday-picker button,
.monthday-picker button {
  min-height: 36px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  background: #fff;
  color: #53617b;
  cursor: pointer;
  font-size: 12px;
  transition:
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}
.monthday-picker button {
  min-height: 38px;
  font-variant-numeric: tabular-nums;
}
.weekday-picker button:hover,
.monthday-picker button:hover {
  border-color: #aaa5ef;
  color: #5147d9;
}
.weekday-picker button.is-selected,
.monthday-picker button.is-selected {
  border-color: #5147d9;
  background: #f0effb;
  color: #5147d9;
  font-weight: 600;
}
.weekday-picker button:focus-visible,
.monthday-picker button:focus-visible {
  outline: 2px solid #5147d9;
  outline-offset: 2px;
}
.day-picker-field small {
  color: #8793a8;
  font-size: 10px;
  font-weight: 400;
}
.field-interval {
  grid-column: span 3;
}
@media (max-width: 950px) {
  .field-device,
  .field-value {
    grid-column: span 2;
  }
  .condition-fields .field-type,
  .field-start {
    grid-column: span 4;
  }
  .condition-fields .day-picker-field {
    grid-column: 1 / -1;
  }
  .condition-fields .field-days {
    grid-column: span 6;
  }
}
@media (max-width: 620px) {
  .condition-card {
    padding: 16px;
  }
  .field-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 13px;
  }
  .field,
  .field-device,
  .field-scope,
  .field-metric,
  .field-operator,
  .field-value,
  .field-type,
  .field-start,
  .field-days,
  .day-picker-field,
  .field-interval {
    grid-column: span 1;
  }
  .field-interval,
  .field-days {
    grid-column: 1 / -1;
  }
  .weekday-picker {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .monthday-picker {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 6px;
  }
}
</style>

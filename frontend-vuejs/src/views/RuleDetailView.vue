<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import { apiRequest } from '@/services/api'
import { createRule as createRuleRequest, getRule, updateRule } from '@/services/rules'
import type { Rule, RuleAction, RuleActionConfig, RuleCondition, RulePayload } from '@/types/rule'

const route = useRoute()
const router = useRouter()
const isCreateMode = computed(() => route.name === 'rule-create')
const ruleId = computed(() => String(route.params.id || ''))
const original = ref<Rule | null>(null)
const draft = ref<Rule | null>(null)
const isEditing = ref(false)
const isLoading = ref(true)
const isSaving = ref(false)
const errorMessage = ref('')
const notice = ref('')
const deviceOptions = ref<Array<{ id: string; name: string }>>([])
const operators = [
  { value: '>', label: 'Greater than' },
  { value: '>=', label: 'Greater than or equal' },
  { value: '<', label: 'Less than' },
  { value: '<=', label: 'Less than or equal' },
  { value: '===', label: 'Equal to' },
  { value: '!==', label: 'Not equal to' },
]
const scopes = ['TELEMETRY', 'CLIENT', 'SERVER', 'SHARED']
const actionTypes = ['DELAY', 'NOTIFICATION', 'SET_DATA', 'NONE']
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
const actionTypeLabels: Record<string, string> = {
  DELAY: 'Delay',
  NOTIFICATION: 'Notification',
  SET_DATA: 'Set data',
  NONE: 'None',
}
const scopeLabels: Record<string, string> = {
  TELEMETRY: 'Telemetry',
  CLIENT: 'Client Attributes',
  SERVER: 'Server Attributes',
  SHARED: 'Shared Attributes',
}
const conditionTypes = [
  { value: 'THRESHOLD', label: 'Threshold' },
  { value: 'ONCE', label: 'Once' },
  { value: 'SCHEDULE_DAILY', label: 'Daily' },
  { value: 'SCHEDULE_WEEKLY', label: 'Weekly' },
  { value: 'SCHEDULE_MONTHLY', label: 'Monthly' },
]

function cloneRule(rule: Rule): Rule {
  return JSON.parse(JSON.stringify(rule)) as Rule
}

function toLocalDateTimeInput(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

function toApiDateTime(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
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

function prepareRuleForEditing(rule: Rule): Rule {
  const editable = cloneRule(rule)
  editable.condition.startTime = toLocalDateTimeInput(editable.condition.startTime)
  if (editable.condition.type.startsWith('SCHEDULE')) {
    editable.condition.timeZone = browserTimeZone
  }
  return editable
}

function createEmptyRule(): Rule {
  return {
    id: '',
    name: '',
    isActive: true,
    condition: {
      type: 'THRESHOLD',
      deviceId: '',
      scope: 'TELEMETRY',
      metricName: '',
      operator: '>',
      value: '',
    },
    minInterval: 60,
    ruleActions: [
      {
        actionType: 'NOTIFICATION',
        actionConfig: { channel: 'EMAIL', target: '', content: '' },
        subCondition: null,
        executionOrder: 0,
      },
    ],
  }
}

async function loadDeviceOptions(): Promise<void> {
  try {
    const response = await apiRequest<Array<{ id: string; name: string }>>(
      '/devices?limit=100&page=1',
    )
    deviceOptions.value = Array.isArray(response.data) ? response.data : []
  } catch {
    // The rule remains editable when device suggestions are unavailable.
  }
}

async function loadRule(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const rule = await getRule(ruleId.value)
    original.value = cloneRule(rule)
    draft.value = prepareRuleForEditing(rule)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load this rule.'
  } finally {
    isLoading.value = false
  }
}

function beginEditing(): void {
  if (!original.value) return
  draft.value = prepareRuleForEditing(original.value)
  isEditing.value = true
  errorMessage.value = ''
}

function cancelEditing(): void {
  if (original.value) draft.value = cloneRule(original.value)
  isEditing.value = false
  errorMessage.value = ''
}

function createAction(): RuleAction {
  return {
    actionType: 'NOTIFICATION',
    actionConfig: { channel: 'EMAIL', target: '', content: '' },
    subCondition: null,
    executionOrder: draft.value?.ruleActions.length || 0,
  }
}

function setActionType(action: RuleAction, type: string): void {
  action.actionType = type
  if (type === 'DELAY') action.actionConfig = { delayTime: 60 }
  else if (type === 'NOTIFICATION')
    action.actionConfig = { channel: 'EMAIL', target: '', content: '' }
  else if (type === 'SET_DATA') {
    action.actionConfig = { deviceId: '', scope: 'CLIENT', metricName: '', value: '' }
  } else action.actionConfig = null
}

function setSubConditionType(action: RuleAction, type: string): void {
  action.subCondition =
    type === 'TIME_RANGE'
      ? { type, from: '09:00', to: '17:00', tzOffset: -new Date().getTimezoneOffset() }
      : {
          type: 'THRESHOLD',
          deviceId: '',
          scope: 'TELEMETRY',
          metricName: '',
          operator: '>',
          value: '',
        }
}

function setConditionType(condition: RuleCondition, type: string): void {
  condition.type = type
  if (type === 'THRESHOLD')
    Object.assign(condition, {
      deviceId: '',
      scope: 'TELEMETRY',
      metricName: '',
      operator: '>',
      value: '',
    })
  else if (type === 'ONCE')
    Object.assign(condition, { startTime: '', days: undefined, timeZone: undefined })
  else
    Object.assign(condition, {
      startTime: '',
      days: type === 'SCHEDULE_WEEKLY' || type === 'SCHEDULE_MONTHLY' ? [] : undefined,
      timeZone: browserTimeZone,
    })
}

function toggleWeekDay(condition: RuleCondition, day: string): void {
  const selected = new Set((condition.days || []).map(String))
  if (selected.has(day)) selected.delete(day)
  else selected.add(day)
  condition.days = weekDays.map((item) => item.value).filter((value) => selected.has(value))
}

function toggleMonthDay(condition: RuleCondition, day: number): void {
  const selected = new Set((condition.days || []).map(Number))
  if (selected.has(day)) selected.delete(day)
  else selected.add(day)
  condition.days = [...selected].sort((a, b) => a - b)
}

function formatSelectedDays(condition: RuleCondition): string {
  if (!condition.days?.length) return 'No days selected'
  if (condition.type === 'SCHEDULE_WEEKLY') {
    return weekDays
      .filter((day) => condition.days?.includes(day.value))
      .map((day) => day.label)
      .join(', ')
  }
  return [...condition.days].sort((a, b) => Number(a) - Number(b)).join(', ')
}

function makeConditionPayload(condition: RuleCondition): RuleCondition {
  if (condition.type === 'THRESHOLD') {
    return {
      type: 'THRESHOLD',
      deviceId: condition.deviceId,
      scope: condition.scope,
      metricName: condition.metricName,
      operator: condition.operator,
      value: condition.value,
    }
  }
  if (condition.type === 'ONCE') {
    return { type: 'ONCE', startTime: toApiDateTime(condition.startTime) }
  }
  if (condition.type === 'SCHEDULE_DAILY') {
    return {
      type: 'SCHEDULE_DAILY',
      startTime: toApiDateTime(condition.startTime),
      timeZone: condition.timeZone || browserTimeZone,
    }
  }
  if (condition.type === 'SCHEDULE_WEEKLY') {
    return {
      type: 'SCHEDULE_WEEKLY',
      startTime: toApiDateTime(condition.startTime),
      days: weekDays
        .map((day) => day.value)
        .filter((day) => (condition.days || []).map(String).includes(day)),
      timeZone: condition.timeZone || browserTimeZone,
    }
  }
  if (condition.type === 'SCHEDULE_MONTHLY') {
    return {
      type: 'SCHEDULE_MONTHLY',
      startTime: toApiDateTime(condition.startTime),
      days: [...new Set((condition.days || []).map(Number))]
        .filter((day) => Number.isInteger(day) && day >= 1 && day <= 31)
        .sort((a, b) => a - b),
      timeZone: condition.timeZone || browserTimeZone,
    }
  }
  return { ...condition }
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

function getBrowserTimezoneOffset(): number {
  return -new Date().getTimezoneOffset()
}

function makePayload(rule: Rule): RulePayload {
  return {
    name: rule.name.trim(),
    isActive: rule.isActive,
    condition: makeConditionPayload(rule.condition),
    minInterval: Math.max(60, Number(rule.minInterval) || 60),
    ruleActions: rule.ruleActions.map((action, index) => ({
      actionType: action.actionType,
      actionConfig: action.actionConfig,
      subCondition:
        action.subCondition?.type === 'TIME_RANGE'
          ? { ...action.subCondition, tzOffset: getBrowserTimezoneOffset() }
          : action.subCondition,
      executionOrder: index,
    })),
  }
}

async function saveRule(): Promise<void> {
  if (!draft.value) return
  if (!draft.value.name.trim()) {
    errorMessage.value = 'Enter a name for this rule.'
    return
  }
  if (
    ['ONCE', 'SCHEDULE_DAILY', 'SCHEDULE_WEEKLY', 'SCHEDULE_MONTHLY'].includes(
      draft.value.condition.type,
    ) &&
    !draft.value.condition.startTime
  ) {
    errorMessage.value = 'Choose a start date and time for this condition.'
    return
  }
  if (
    ['SCHEDULE_WEEKLY', 'SCHEDULE_MONTHLY'].includes(draft.value.condition.type) &&
    !draft.value.condition.days?.length
  ) {
    errorMessage.value =
      draft.value.condition.type === 'SCHEDULE_WEEKLY'
        ? 'Select at least one day of the week.'
        : 'Select at least one day of the month.'
    return
  }
  if (draft.value.ruleActions.length === 0) {
    errorMessage.value = 'Add at least one action step.'
    return
  }
  isSaving.value = true
  errorMessage.value = ''
  try {
    const saved = isCreateMode.value
      ? await createRuleRequest(makePayload(draft.value))
      : await updateRule(ruleId.value, makePayload(draft.value))
    const normalized = { ...draft.value, ...(saved || {}) }
    original.value = cloneRule(normalized)
    draft.value = cloneRule(normalized)
    isEditing.value = false
    notice.value = isCreateMode.value ? 'Rule created successfully.' : 'Rule saved successfully.'
    window.setTimeout(() => (notice.value = ''), 3000)
    if (isCreateMode.value && saved?.id) {
      await router.replace({ name: 'rule-detail', params: { id: saved.id } })
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to save this rule.'
  } finally {
    isSaving.value = false
  }
}

function displayConditionType(type: string): string {
  return conditionTypes.find((option) => option.value === type)?.label || type.replaceAll('_', ' ')
}

function displayActionType(type: string): string {
  return actionTypeLabels[type] || type.replaceAll('_', ' ')
}

function displayScope(scope?: string): string {
  return scope ? scopeLabels[scope] || scope.replaceAll('_', ' ') : '—'
}

function configOf(action: RuleAction): RuleActionConfig {
  if (!action.actionConfig) action.actionConfig = {}
  return action.actionConfig
}

onMounted(() => {
  void loadDeviceOptions()
  if (isCreateMode.value) {
    draft.value = createEmptyRule()
    isEditing.value = true
    isLoading.value = false
  } else {
    void loadRule()
  }
})
</script>

<template>
  <WorkspaceLayout>
    <section class="detail-page" aria-labelledby="rule-title">
      <div class="detail-topline">
        <RouterLink class="back-link" :to="{ name: 'rules' }"
          ><span aria-hidden="true">←</span> Back to Rules</RouterLink
        >
        <div class="top-actions">
          <template v-if="isEditing">
            <button class="cancel-button" type="button" @click="cancelEditing">Cancel</button>
            <button class="save-button" type="button" :disabled="isSaving" @click="saveRule">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 3.5h10l2 2V16H4zM7 3.5v5h6v-5M7 16v-4h6v4" />
              </svg>
              {{ isSaving ? 'Saving…' : isCreateMode ? 'Create rule' : 'Save' }}
            </button>
          </template>
          <button v-else-if="original" class="edit-button" type="button" @click="beginEditing">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m11.5 4.5 4 4M4 16l3.3-.7L16.1 6.5a1.8 1.8 0 0 0-2.6-2.6l-9 9L4 16Z" />
            </svg>
            Edit
          </button>
        </div>
      </div>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <p v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</p>
      <datalist id="rule-device-options">
        <option v-for="device in deviceOptions" :key="device.id" :value="device.id">
          {{ device.name }}
        </option>
      </datalist>
      <div v-if="isLoading" class="loading-state"><span class="spinner"></span>Loading rule…</div>
      <div v-else-if="draft" class="detail-body">
        <header class="detail-heading">
          <div class="title-line">
            <input
              v-if="isEditing"
              v-model="draft.name"
              class="name-input"
              aria-label="Rule name"
            />
            <h2 v-else id="rule-title">{{ draft.name }}</h2>
            <label class="status-pill" :class="draft.isActive ? 'is-enabled' : 'is-disabled'">
              <input
                v-if="isEditing"
                v-model="draft.isActive"
                type="checkbox"
                aria-label="Rule enabled"
              />
              <i v-else aria-hidden="true"></i>{{ draft.isActive ? 'Enabled' : 'Disabled' }}
            </label>
          </div>
          <p>
            {{
              isEditing
                ? 'Editable form · Review and modify the trigger and ordered action configuration.'
                : 'Rule configuration · Review the trigger and ordered action configuration.'
            }}
          </p>
        </header>

        <section class="condition-card" aria-labelledby="primary-condition-heading">
          <div class="card-title">
            <h3 id="primary-condition-heading">Primary condition</h3>
            <span class="type-chip">{{ displayConditionType(draft.condition.type) }}</span>
          </div>
          <div v-if="isEditing" class="field-grid condition-fields">
            <label class="field field-type"
              ><span>Condition type</span>
              <select
                :value="draft.condition.type"
                @change="
                  setConditionType(draft.condition, ($event.target as HTMLSelectElement).value)
                "
              >
                <option v-for="option in conditionTypes" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </label>
            <template v-if="draft.condition.type === 'THRESHOLD'">
              <label class="field field-device"
                ><span>Device ID</span
                ><input v-model="draft.condition.deviceId" list="rule-device-options"
              /></label>
              <label class="field field-scope"
                ><span>Scope</span
                ><select v-model="draft.condition.scope">
                  <option v-for="scope in scopes" :key="scope" :value="scope">
                    {{ displayScope(scope) }}
                  </option>
                </select></label
              >
              <label class="field field-metric"
                ><span>Metric name</span><input v-model="draft.condition.metricName"
              /></label>
              <label class="field field-operator"
                ><span>Operator</span
                ><select v-model="draft.condition.operator">
                  <option
                    v-for="operator in operators"
                    :key="operator.value"
                    :value="operator.value"
                  >
                    {{ operator.label }}
                  </option>
                </select></label
              >
              <label class="field field-value"
                ><span>Value</span
                ><input
                  :value="formatEditableValue(draft.condition.value)"
                  @change="
                    draft.condition.value = parseEditableValue(
                      ($event.target as HTMLInputElement).value,
                    )
                  "
              /></label>
            </template>
            <template v-else>
              <label class="field field-start">
                <span>{{
                  draft.condition.type === 'ONCE' ? 'Run at' : 'Start date and time'
                }}</span>
                <input v-model="draft.condition.startTime" type="datetime-local" />
              </label>
              <div v-if="draft.condition.type === 'SCHEDULE_WEEKLY'" class="field day-picker-field">
                <span>Repeat on</span>
                <div class="weekday-picker" role="group" aria-label="Choose days of the week">
                  <button
                    v-for="day in weekDays"
                    :key="day.value"
                    type="button"
                    :class="{ 'is-selected': draft.condition.days?.includes(day.value) }"
                    :aria-pressed="draft.condition.days?.includes(day.value) || false"
                    @click="toggleWeekDay(draft.condition, day.value)"
                  >
                    {{ day.label }}
                  </button>
                </div>
                <small>Select one or more days.</small>
              </div>
              <div
                v-else-if="draft.condition.type === 'SCHEDULE_MONTHLY'"
                class="field day-picker-field"
              >
                <span>Repeat on days</span>
                <div class="monthday-picker" role="group" aria-label="Choose days of the month">
                  <button
                    v-for="day in monthDays"
                    :key="day"
                    type="button"
                    :class="{ 'is-selected': draft.condition.days?.includes(day) }"
                    :aria-pressed="draft.condition.days?.includes(day) || false"
                    :aria-label="`Day ${day}`"
                    @click="toggleMonthDay(draft.condition, day)"
                  >
                    {{ day }}
                  </button>
                </div>
                <small>Select one or more dates (1–31).</small>
              </div>
            </template>
            <label class="field field-interval"
              ><span>Min interval (seconds, min 60s)</span
              ><input v-model.number="draft.minInterval" type="number" min="60"
            /></label>
          </div>
          <div v-else class="field-grid condition-fields readonly-fields">
            <template v-if="draft.condition.type === 'THRESHOLD'">
              <div class="field field-device">
                <span>Device ID</span><output>{{ draft.condition.deviceId || '—' }}</output>
              </div>
              <div class="field field-scope">
                <span>Scope</span><output>{{ displayScope(draft.condition.scope) }}</output>
              </div>
              <div class="field field-metric">
                <span>Metric name</span><output>{{ draft.condition.metricName || '—' }}</output>
              </div>
              <div class="field field-operator">
                <span>Operator</span
                ><output>{{
                  operators.find((item) => item.value === draft?.condition.operator)?.label ||
                  draft.condition.operator ||
                  '—'
                }}</output>
              </div>
              <div class="field field-value">
                <span>Value</span><output>{{ formatValue(draft.condition.value) }}</output>
              </div>
            </template>
            <template v-else>
              <div class="field field-start">
                <span>{{
                  draft.condition.type === 'ONCE' ? 'Run at' : 'Start date and time'
                }}</span>
                <output>{{
                  formatStartTime(draft.condition.startTime, draft.condition.timeZone)
                }}</output>
              </div>
              <div
                v-if="
                  draft.condition.type === 'SCHEDULE_WEEKLY' ||
                  draft.condition.type === 'SCHEDULE_MONTHLY'
                "
                class="field field-days"
              >
                <span>{{
                  draft.condition.type === 'SCHEDULE_WEEKLY' ? 'Repeats on' : 'Days of the month'
                }}</span>
                <output>{{ formatSelectedDays(draft.condition) }}</output>
              </div>
            </template>
            <div class="field field-interval">
              <span>Min interval (seconds)</span><output>{{ draft.minInterval }}</output>
            </div>
          </div>
        </section>

        <div class="actions-heading">
          <h3>Actions</h3>
          <span>Executed in the order shown</span>
        </div>
        <section
          v-for="(action, index) in draft.ruleActions"
          :key="action.id || index"
          class="action-card"
          :aria-label="`Action step ${index + 1}`"
        >
          <div class="step-badge">Step {{ index + 1 }}</div>
          <div v-if="action.subCondition" class="subcondition-box">
            <div class="subcondition-heading">
              <strong>Subcondition <span>(Optional)</span></strong>
              <button
                v-if="isEditing"
                class="remove-subcondition"
                type="button"
                @click="action.subCondition = null"
              >
                Remove
              </button>
            </div>
            <div v-if="isEditing" class="field-grid subcondition-fields">
              <label class="field field-type"
                ><span>Type</span
                ><select
                  :value="action.subCondition.type"
                  @change="setSubConditionType(action, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="THRESHOLD">Threshold</option>
                  <option value="TIME_RANGE">Time range</option>
                </select></label
              >
              <template v-if="action.subCondition.type === 'TIME_RANGE'">
                <label class="field"
                  ><span>From</span><input v-model="action.subCondition.from" type="time"
                /></label>
                <label class="field"
                  ><span>To</span><input v-model="action.subCondition.to" type="time"
                /></label>
              </template>
              <template v-else>
                <label class="field field-device"
                  ><span>Device ID</span
                  ><input v-model="action.subCondition.deviceId" list="rule-device-options"
                /></label>
                <label class="field field-scope"
                  ><span>Scope</span
                  ><select v-model="action.subCondition.scope">
                    <option v-for="scope in scopes" :key="scope" :value="scope">
                      {{ displayScope(scope) }}
                    </option>
                  </select></label
                >
                <label class="field field-metric"
                  ><span>Metric name</span><input v-model="action.subCondition.metricName"
                /></label>
                <label class="field field-operator"
                  ><span>Operator</span
                  ><select v-model="action.subCondition.operator">
                    <option
                      v-for="operator in operators"
                      :key="operator.value"
                      :value="operator.value"
                    >
                      {{ operator.label }}
                    </option>
                  </select></label
                >
                <label class="field field-value"
                  ><span>Value</span
                  ><input
                    :value="formatEditableValue(action.subCondition.value)"
                    @change="
                      action.subCondition.value = parseEditableValue(
                        ($event.target as HTMLInputElement).value,
                      )
                    "
                /></label>
              </template>
            </div>
            <div v-else class="field-grid subcondition-fields readonly-fields">
              <template v-if="action.subCondition.type === 'TIME_RANGE'">
                <div class="field">
                  <span>From</span><output>{{ action.subCondition.from || '—' }}</output>
                </div>
                <div class="field">
                  <span>To</span><output>{{ action.subCondition.to || '—' }}</output>
                </div>
              </template>
              <template v-else>
                <div class="field field-device">
                  <span>Device ID</span><output>{{ action.subCondition.deviceId || '—' }}</output>
                </div>
                <div class="field field-scope">
                  <span>Scope</span><output>{{ displayScope(action.subCondition.scope) }}</output>
                </div>
                <div class="field field-metric">
                  <span>Metric name</span
                  ><output>{{ action.subCondition.metricName || '—' }}</output>
                </div>
                <div class="field field-operator">
                  <span>Operator</span
                  ><output>{{
                    operators.find((item) => item.value === action.subCondition?.operator)?.label ||
                    action.subCondition.operator ||
                    '—'
                  }}</output>
                </div>
                <div class="field field-value">
                  <span>Value</span><output>{{ formatValue(action.subCondition.value) }}</output>
                </div>
              </template>
            </div>
          </div>
          <button
            v-else-if="isEditing"
            class="add-subcondition-button"
            type="button"
            @click="setSubConditionType(action, 'THRESHOLD')"
          >
            ＋ Add condition
          </button>

          <div v-if="isEditing" class="field-grid action-fields">
            <label class="field action-type"
              ><span>Action type</span
              ><select
                :value="action.actionType"
                @change="setActionType(action, ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="type in actionTypes" :key="type" :value="type">
                  {{ displayActionType(type) }}
                </option>
              </select></label
            >
            <template v-if="action.actionType === 'DELAY'">
              <label class="field action-delay"
                ><span>Delay time (seconds)</span
                ><input v-model.number="configOf(action).delayTime" type="number" min="0"
              /></label>
            </template>
            <template v-else-if="action.actionType === 'NOTIFICATION'">
              <label class="field action-channel"
                ><span>Channel</span
                ><select v-model="configOf(action).channel">
                  <option value="EMAIL">Email</option>
                </select></label
              >
              <label class="field action-target"
                ><span>Target</span><input v-model="configOf(action).target" type="email"
              /></label>
              <label class="field action-content"
                ><span>Content</span><input v-model="configOf(action).content"
              /></label>
            </template>
            <template v-else-if="action.actionType === 'SET_DATA'">
              <label class="field action-device"
                ><span>Device ID</span
                ><input v-model="configOf(action).deviceId" list="rule-device-options"
              /></label>
              <label class="field action-scope"
                ><span>Scope</span
                ><select v-model="configOf(action).scope">
                  <option
                    v-for="scope in scopes.filter((item) => item !== 'TELEMETRY')"
                    :key="scope"
                    :value="scope"
                  >
                    {{ displayScope(scope) }}
                  </option>
                </select></label
              >
              <label class="field action-metric"
                ><span>Metric name</span><input v-model="configOf(action).metricName"
              /></label>
              <label class="field action-value"
                ><span>Value (JSON or text)</span
                ><input
                  :value="formatEditableValue(configOf(action).value)"
                  @change="
                    configOf(action).value = parseEditableValue(
                      ($event.target as HTMLInputElement).value,
                    )
                  "
              /></label>
            </template>
            <button
              v-if="draft.ruleActions.length > 1"
              class="remove-action"
              type="button"
              @click="draft.ruleActions.splice(index, 1)"
            >
              Remove step
            </button>
          </div>
          <div v-else class="field-grid action-fields readonly-fields">
            <div class="field action-type">
              <span>Action type</span><output>{{ displayActionType(action.actionType) }}</output>
            </div>
            <template v-if="action.actionType === 'DELAY'">
              <div class="field action-delay">
                <span>Delay time (seconds)</span
                ><output>{{ configOf(action).delayTime ?? '—' }}</output>
              </div>
            </template>
            <template v-else-if="action.actionType === 'NOTIFICATION'">
              <div class="field action-channel">
                <span>Channel</span><output>{{ configOf(action).channel || '—' }}</output>
              </div>
              <div class="field action-target">
                <span>Target</span><output>{{ configOf(action).target || '—' }}</output>
              </div>
              <div class="field action-content">
                <span>Content</span><output>{{ configOf(action).content || '—' }}</output>
              </div>
            </template>
            <template v-else-if="action.actionType === 'SET_DATA'">
              <div class="field action-device">
                <span>Device ID</span><output>{{ configOf(action).deviceId || '—' }}</output>
              </div>
              <div class="field action-scope">
                <span>Scope</span><output>{{ displayScope(configOf(action).scope) }}</output>
              </div>
              <div class="field action-metric">
                <span>Metric name</span><output>{{ configOf(action).metricName || '—' }}</output>
              </div>
              <div class="field action-value">
                <span>Value</span><output>{{ formatValue(configOf(action).value) }}</output>
              </div>
            </template>
          </div>
        </section>
        <button
          v-if="isEditing"
          class="add-step-button"
          type="button"
          @click="draft.ruleActions.push(createAction())"
        >
          ＋ Add another action step
        </button>
      </div>
    </section>
  </WorkspaceLayout>
</template>

<style scoped>
.detail-page {
  min-height: 100%;
  color: #202233;
}
.detail-topline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: -8px 0 27px;
}
.back-link {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  color: #5147d9;
  font-size: 13px;
  font-weight: 500;
}
.back-link span {
  font-size: 19px;
}
.top-actions {
  display: flex;
  gap: 10px;
}
.top-actions button {
  display: inline-flex;
  height: 36px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 14px;
  border-radius: 9px;
  cursor: pointer;
  font-size: 12px;
}
.top-actions svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.edit-button {
  border: 1px solid #e0e4ed;
  background: #fff;
  color: #394157;
}
.cancel-button {
  border: 1px solid #ff8989;
  background: #fff;
  color: #52607a;
}
.save-button {
  border: 1px solid #5147d9;
  background: #5147d9;
  color: #fff;
}
.save-button:disabled {
  opacity: 0.65;
  cursor: wait;
}
.detail-heading {
  margin-bottom: 27px;
}
.title-line {
  display: flex;
  align-items: center;
  gap: 13px;
}
.title-line h2 {
  margin: 0;
  font-size: 26px;
  letter-spacing: -0.8px;
}
.detail-heading p {
  margin: 8px 0 0;
  color: #71809c;
  font-size: 13px;
}
.name-input {
  width: min(460px, 65vw);
  height: 42px;
  padding: 0 11px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  color: #202233;
  font-size: 22px;
  font-weight: 700;
}
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 11px;
  border-radius: 18px;
  font-size: 11px;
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
.status-pill input {
  accent-color: #19805b;
}
.condition-card,
.action-card {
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
.card-title h3,
.actions-heading h3 {
  margin: 0;
  font-size: 15px;
}
.type-chip,
.step-badge {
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
.field-scope {
  grid-column: span 3;
}
.field-metric {
  grid-column: span 3;
}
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
.actions-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 28px 0 16px;
}
.actions-heading span {
  color: #71809c;
  font-size: 12px;
}
.action-card {
  position: relative;
  margin-bottom: 15px;
  padding: 20px;
}
.step-badge {
  display: inline-block;
  margin-bottom: 17px;
}
.subcondition-box {
  padding: 15px;
  border: 1px solid #dfe3ed;
  border-radius: 9px;
  background: #fafaff;
}
.subcondition-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 13px;
  color: #30364a;
  font-size: 12px;
}
.subcondition-heading span {
  color: #71809c;
  font-weight: 400;
}
.remove-subcondition,
.remove-action {
  border: 0;
  background: transparent;
  color: #d33b48;
  cursor: pointer;
  font-size: 12px;
}
.subcondition-fields .field {
  grid-column: span 2;
}
.subcondition-fields .field-device {
  grid-column: span 1;
}
.subcondition-fields .field-scope {
  grid-column: span 3;
}
.subcondition-fields .field-metric,
.subcondition-fields .field-operator {
  grid-column: span 3;
}
.subcondition-fields .field-value {
  grid-column: span 1;
}
.add-subcondition-button {
  display: block;
  margin: 0 0 18px auto;
  padding: 8px 12px;
  border: 1px solid #dce1ea;
  border-radius: 8px;
  background: #fff;
  color: #5147d9;
  cursor: pointer;
  font-size: 12px;
}
.action-fields {
  align-items: end;
  margin-top: 18px;
}
.action-type {
  grid-column: span 2;
}
.action-delay {
  grid-column: span 2;
}
.action-channel {
  grid-column: span 2;
}
.action-target {
  grid-column: span 3;
}
.action-content {
  grid-column: span 5;
}
.action-device {
  grid-column: span 2;
}
.action-scope {
  grid-column: span 2;
}
.action-metric {
  grid-column: span 2;
}
.action-value {
  grid-column: span 6;
}
.remove-action {
  grid-column: 12;
  justify-self: end;
  padding: 0;
}
.add-step-button {
  width: 100%;
  height: 46px;
  border: 1px dashed #d9deea;
  border-radius: 10px;
  background: #fff;
  color: #687b9b;
  cursor: pointer;
  font-size: 13px;
}
.add-step-button:hover,
.add-subcondition-button:hover {
  border-color: #aaa5ef;
  background: #fbfaff;
  color: #5147d9;
}
.loading-state {
  display: flex;
  min-height: 260px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #687b9b;
  font-size: 13px;
}
.spinner {
  width: 17px;
  height: 17px;
  border: 2px solid #dedcf8;
  border-top-color: #5147d9;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
.error-message,
.notice {
  margin: 0 0 14px;
  padding: 11px 14px;
  border-radius: 8px;
  font-size: 12px;
}
.error-message {
  background: #fff4f3;
  color: #b42318;
}
.notice {
  background: #edf8f2;
  color: #19805b;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 950px) {
  .field-device,
  .field-value {
    grid-column: span 2;
  }
  .field-scope,
  .field-metric,
  .field-operator {
    grid-column: span 3;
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
  .subcondition-fields .field {
    grid-column: span 3;
  }
  .subcondition-fields .field-device {
    grid-column: span 2;
  }
  .action-content,
  .action-value {
    grid-column: span 6;
  }
}
@media (max-width: 620px) {
  .detail-topline {
    margin-bottom: 22px;
  }
  .detail-heading {
    margin-bottom: 20px;
  }
  .title-line {
    align-items: flex-start;
    flex-direction: column;
    gap: 9px;
  }
  .title-line h2 {
    font-size: 22px;
  }
  .condition-card,
  .action-card {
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
  .field-interval,
  .subcondition-fields .field,
  .subcondition-fields .field-device,
  .subcondition-fields .field-scope,
  .subcondition-fields .field-metric,
  .subcondition-fields .field-operator,
  .subcondition-fields .field-value,
  .action-type,
  .action-delay,
  .action-channel,
  .action-target,
  .action-content,
  .action-device,
  .action-scope,
  .action-metric,
  .action-value {
    grid-column: span 1;
  }
  .field-interval,
  .field-days,
  .action-content,
  .action-value {
    grid-column: 1 / -1;
  }
  .remove-action {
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

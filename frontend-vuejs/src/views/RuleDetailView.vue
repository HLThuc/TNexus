<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import RuleActionForm from '@/components/rules/RuleActionForm.vue'
import RuleConditionForm from '@/components/rules/RuleConditionForm.vue'
import { apiRequest } from '@/services/api'
import { createRule as createRuleRequest, getRule, updateRule } from '@/services/rules'
import type { Rule, RuleAction, RuleCondition, RulePayload } from '@/types/rule'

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
const weekDays = [
  { value: 'MONDAY', label: 'Mon' },
  { value: 'TUESDAY', label: 'Tue' },
  { value: 'WEDNESDAY', label: 'Wed' },
  { value: 'THURSDAY', label: 'Thu' },
  { value: 'FRIDAY', label: 'Fri' },
  { value: 'SATURDAY', label: 'Sat' },
  { value: 'SUNDAY', label: 'Sun' },
]
const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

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

        <RuleConditionForm
          v-model="draft.condition"
          v-model:min-interval="draft.minInterval"
          :editing="isEditing"
        />

        <div class="actions-heading">
          <h3>Actions</h3>
          <span>Executed in the order shown</span>
        </div>
        <RuleActionForm
          v-for="(action, index) in draft.ruleActions"
          :key="action.id || index"
          :model-value="action"
          :index="index"
          :editing="isEditing"
          :can-remove="draft.ruleActions.length > 1"
          @update:model-value="draft.ruleActions[index] = $event"
          @remove="draft.ruleActions.splice(index, 1)"
        />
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
.actions-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 28px 0 16px;
}
.actions-heading h3 {
  margin: 0;
  font-size: 15px;
}
.actions-heading span {
  color: #71809c;
  font-size: 12px;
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
.add-step-button:hover {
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
}
</style>

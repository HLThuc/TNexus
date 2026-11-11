<script setup lang="ts">
import BaseDeviceSelect from '@/components/base/BaseDeviceSelect.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import type { RuleAction, RuleActionConfig } from '@/types/rule'

const action = defineModel<RuleAction>({ required: true })
const props = defineProps<{
  editing: boolean
  index: number
  canRemove: boolean
  deviceOptions: Array<{ id: string; name: string }>
}>()
const emit = defineEmits<{ remove: [] }>()

const operators = [
  { value: '>', label: 'Greater than' },
  { value: '>=', label: 'Greater than or equal' },
  { value: '<', label: 'Less than' },
  { value: '<=', label: 'Less than or equal' },
  { value: '===', label: 'Equal to' },
  { value: '!==', label: 'Not equal to' },
]
const scopes = ['TELEMETRY', 'CLIENT', 'SERVER', 'SHARED']
const actionTypes = [
  { value: 'DELAY', label: 'Delay' },
  { value: 'NOTIFICATION', label: 'Notification' },
  { value: 'SET_DATA', label: 'Set data' },
  { value: 'NONE', label: 'None' },
]
const subConditionTypes = [
  { value: 'THRESHOLD', label: 'Threshold' },
  { value: 'TIME_RANGE', label: 'Time range' },
]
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

function setActionType(type: string): void {
  action.value.actionType = type
  if (type === 'DELAY') action.value.actionConfig = { delayTime: 60 }
  else if (type === 'NOTIFICATION') {
    action.value.actionConfig = { channel: 'EMAIL', target: '', content: '' }
  } else if (type === 'SET_DATA') {
    action.value.actionConfig = { deviceId: '', scope: 'CLIENT', metricName: '', value: '' }
  } else action.value.actionConfig = null
}

function setSubConditionType(type: string): void {
  action.value.subCondition =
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

function configOf(): RuleActionConfig {
  if (!action.value.actionConfig) action.value.actionConfig = {}
  return action.value.actionConfig
}

function displayActionType(type: string): string {
  return actionTypeLabels[type] || type.replaceAll('_', ' ')
}

function displayScope(scope?: string): string {
  return scope ? scopeLabels[scope] || scope.replaceAll('_', ' ') : '—'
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
</script>

<template>
  <section class="action-card" :aria-label="`Action step ${props.index + 1}`">
    <div class="step-badge">Step {{ props.index + 1 }}</div>
    <div v-if="action.subCondition" class="subcondition-box">
      <div class="subcondition-heading">
        <strong>Subcondition <span>(Optional)</span></strong>
        <button
          v-if="editing"
          class="remove-subcondition"
          type="button"
          @click="action.subCondition = null"
        >
          Remove
        </button>
      </div>
      <div v-if="editing" class="field-grid subcondition-fields">
        <label class="field field-type">
          <span>Type</span>
          <BaseSelect
            :model-value="action.subCondition.type"
            :options="subConditionTypes"
            aria-label="Subcondition type"
            @update:model-value="setSubConditionType"
          />
        </label>
        <template v-if="action.subCondition.type === 'TIME_RANGE'">
          <label class="field"
            ><span>From</span><input v-model="action.subCondition.from" type="time"
          /></label>
          <label class="field"
            ><span>To</span><input v-model="action.subCondition.to" type="time"
          /></label>
        </template>
        <template v-else>
          <label class="field field-device">
            <span>Device</span>
            <BaseDeviceSelect
              :model-value="action.subCondition.deviceId || ''"
              :devices="deviceOptions"
              placeholder="Select a device"
              aria-label="Subcondition device"
              @update:model-value="action.subCondition.deviceId = $event"
            />
          </label>
          <label class="field field-scope">
            <span>Scope</span>
            <BaseSelect
              :model-value="action.subCondition.scope || ''"
              :options="scopes.map((scope) => ({ value: scope, label: displayScope(scope) }))"
              aria-label="Subcondition scope"
              @update:model-value="action.subCondition.scope = $event"
            />
          </label>
          <label class="field field-metric"
            ><span>Metric name</span><input v-model="action.subCondition.metricName"
          /></label>
          <label class="field field-operator">
            <span>Operator</span>
            <BaseSelect
              :model-value="action.subCondition.operator || ''"
              :options="operators"
              aria-label="Subcondition operator"
              @update:model-value="action.subCondition.operator = $event"
            />
          </label>
          <label class="field field-value">
            <span>Value</span>
            <input
              :value="formatEditableValue(action.subCondition.value)"
              @change="
                action.subCondition.value = parseEditableValue(
                  ($event.target as HTMLInputElement).value,
                )
              "
            />
          </label>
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
            <span>Metric name</span><output>{{ action.subCondition.metricName || '—' }}</output>
          </div>
          <div class="field field-operator">
            <span>Operator</span>
            <output>{{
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
      v-else-if="editing"
      class="add-subcondition-button"
      type="button"
      @click="setSubConditionType('THRESHOLD')"
    >
      ＋ Add condition
    </button>

    <div v-if="editing" class="field-grid action-fields">
      <label class="field action-type">
        <span>Action type</span>
        <BaseSelect
          :model-value="action.actionType"
          :options="actionTypes"
          aria-label="Action type"
          @update:model-value="setActionType"
        />
      </label>
      <template v-if="action.actionType === 'DELAY'">
        <label class="field action-delay"
          ><span>Delay time (seconds)</span
          ><input v-model.number="configOf().delayTime" type="number" min="0"
        /></label>
      </template>
      <template v-else-if="action.actionType === 'NOTIFICATION'">
        <label class="field action-channel">
          <span>Channel</span
          <BaseSelect
            :model-value="configOf().channel || ''"
            :options="[{ value: 'EMAIL', label: 'Email' }]"
            aria-label="Notification channel"
            @update:model-value="configOf().channel = $event"
          />
        </label>
        <label class="field action-target"
          ><span>Target</span><input v-model="configOf().target" type="email"
        /></label>
        <label class="field action-content"
          ><span>Content</span><input v-model="configOf().content"
        /></label>
      </template>
      <template v-else-if="action.actionType === 'SET_DATA'">
        <label class="field action-device">
          <span>Device</span>
          <BaseDeviceSelect
            :model-value="configOf().deviceId || ''"
            :devices="deviceOptions"
            placeholder="Select a device"
            aria-label="Action device"
            @update:model-value="configOf().deviceId = $event"
          />
        </label>
        <label class="field action-scope">
          <span>Scope</span>
          <BaseSelect
            :model-value="configOf().scope || ''"
            :options="scopes.filter((item) => item !== 'TELEMETRY').map((scope) => ({ value: scope, label: displayScope(scope) }))"
            aria-label="Action scope"
            @update:model-value="configOf().scope = $event"
          />
        </label>
        <label class="field action-metric"
          ><span>Metric name</span><input v-model="configOf().metricName"
        /></label>
        <label class="field action-value">
          <span>Value (JSON or text)</span>
          <input
            :value="formatEditableValue(configOf().value)"
            @change="
              configOf().value = parseEditableValue(($event.target as HTMLInputElement).value)
            "
          />
        </label>
      </template>
      <button v-if="props.canRemove" class="remove-action" type="button" @click="emit('remove')">
        Remove step
      </button>
    </div>
    <div v-else class="field-grid action-fields readonly-fields">
      <div class="field action-type">
        <span>Action type</span><output>{{ displayActionType(action.actionType) }}</output>
      </div>
      <template v-if="action.actionType === 'DELAY'">
        <div class="field action-delay">
          <span>Delay time (seconds)</span><output>{{ configOf().delayTime ?? '—' }}</output>
        </div>
      </template>
      <template v-else-if="action.actionType === 'NOTIFICATION'">
        <div class="field action-channel">
          <span>Channel</span><output>{{ configOf().channel || '—' }}</output>
        </div>
        <div class="field action-target">
          <span>Target</span><output>{{ configOf().target || '—' }}</output>
        </div>
        <div class="field action-content">
          <span>Content</span><output>{{ configOf().content || '—' }}</output>
        </div>
      </template>
      <template v-else-if="action.actionType === 'SET_DATA'">
        <div class="field action-device">
          <span>Device ID</span><output>{{ configOf().deviceId || '—' }}</output>
        </div>
        <div class="field action-scope">
          <span>Scope</span><output>{{ displayScope(configOf().scope) }}</output>
        </div>
        <div class="field action-metric">
          <span>Metric name</span><output>{{ configOf().metricName || '—' }}</output>
        </div>
        <div class="field action-value">
          <span>Value</span><output>{{ formatValue(configOf().value) }}</output>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.action-card {
  position: relative;
  margin-bottom: 15px;
  padding: 20px;
  border: 1px solid #d9deea;
  border-radius: 12px;
  background: #fff;
}
.step-badge {
  display: inline-block;
  margin-bottom: 17px;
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
.action-type,
.action-delay,
.action-channel {
  grid-column: span 2;
}
.action-target {
  grid-column: span 3;
}
.action-content {
  grid-column: span 5;
}
.action-device,
.action-scope,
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
.add-subcondition-button:hover {
  border-color: #aaa5ef;
  background: #fbfaff;
  color: #5147d9;
}
@media (max-width: 950px) {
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
  .action-type,
  .action-delay,
  .action-channel,
  .action-target,
  .action-content,
  .action-device,
  .action-scope,
  .action-metric,
  .action-value,
  .subcondition-fields .field {
    grid-column: span 1;
  }
  .action-content,
  .action-value {
    grid-column: 1 / -1;
  }
  .remove-action {
    grid-column: 1 / -1;
  }
}
</style>

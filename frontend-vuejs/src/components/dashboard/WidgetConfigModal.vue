<script setup lang="ts">
import { computed } from 'vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import {
  WIDGET_LIBRARY,
  defaultScope,
  normalizeScope,
  scopeLabel,
  scopesForWidget,
  type DashboardWidget,
  type DeviceOption,
  type WidgetScope,
  type WidgetTarget,
} from '@/types/dashboard'
import type { SelectOption } from '@/components/base/BaseSelect.vue'

const props = defineProps<{ widget: DashboardWidget; devices: DeviceOption[] }>()
const emit = defineEmits<{ close: []; save: [] }>()

function widgetLabel(type: DashboardWidget['type']): string {
  return WIDGET_LIBRARY.find((item) => item.type === type)?.label ?? type
}

function parseValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined) return ''
  return JSON.stringify(value)
}

function updateTargetValue(field: keyof WidgetTarget, event: Event): void {
  const input = (event.target as HTMLInputElement).value
  let value: unknown
  try {
    value = JSON.parse(input) as unknown
  } catch {
    value = input
  }
  props.widget.target = { ...props.widget.target, [field]: value }
}

function targetInput(field: keyof WidgetTarget): string {
  return parseValue(props.widget.target[field])
}

function setTargetScope(scope: string): void {
  const previousScope = normalizeScope(props.widget.target.scope)
  const nextScope = scope as WidgetScope
  props.widget.target.scope = nextScope
  if (props.widget.type !== 'SINGLE_PRESS_BUTTON') return
  if (nextScope === 'RPC') {
    props.widget.target.metricName = 'singlePressButton'
  } else if (previousScope === 'RPC') {
    props.widget.target.metricName = ''
  }
}

const deviceOptions = computed<SelectOption[]>(() => [
  { label: 'Quick pick device', value: '' },
  ...props.devices.map((device) => ({
    label: `${device.name} (${device.id})`,
    value: device.id,
  })),
])
const scopeOptions = (type: DashboardWidget['type']): SelectOption[] =>
  scopesForWidget(type).map((scope) => ({ label: scopeLabel(scope), value: scope }))
</script>

<template>
  <BaseModal title="Widget configuration" @close="emit('close')">
    <header class="config-heading">
      <div>
        <span class="widget-number">WIDGET CONFIGURATION</span>
        <h2>{{ widgetLabel(widget.type) }}</h2>
      </div>
      <button
        class="close-dialog"
        type="button"
        aria-label="Close configuration"
        @click="emit('close')"
      >
        ×
      </button>
    </header>
    <div class="config-fields">
      <label>Widget name<input v-model="widget.name" maxlength="80" /></label>
      <div class="device-field">
        Device ID
        <span class="device-picker">
          <input
            v-model="widget.target.deviceId"
            aria-label="Device ID"
            placeholder="Enter a device ID"
            autocomplete="off"
          />
          <BaseSelect
            :model-value="widget.target.deviceId ?? ''"
            :options="deviceOptions"
            placeholder="Quick pick device"
            aria-label="Quick pick device"
            @update:model-value="widget.target.deviceId = $event"
          />
        </span>
        <small>Type an ID or select a device to fill it in.</small>
      </div>
      <label>
        Scope
        <BaseSelect
          :model-value="normalizeScope(widget.target.scope) || defaultScope(widget.type)"
          :options="scopeOptions(widget.type)"
          @update:model-value="setTargetScope"
        />
      </label>
      <label
        v-if="
          widget.type !== 'SINGLE_PRESS_BUTTON' || normalizeScope(widget.target.scope) !== 'RPC'
        "
      >
        Metric name
        <input v-model="widget.target.metricName" placeholder="e.g. temperature" />
      </label>
      <template v-if="widget.type === 'TOGGLE_BUTTON' || widget.type === 'SWITCH_BUTTON'">
        <label
          >On value<input
            :value="targetInput('onValue')"
            @input="updateTargetValue('onValue', $event)"
        /></label>
        <label
          >Off value<input
            :value="targetInput('offValue')"
            @input="updateTargetValue('offValue', $event)"
        /></label>
      </template>
      <label v-if="widget.type === 'SIGNAL_LED'">
        LED on value
        <input
          :value="targetInput('ledOnValue')"
          @input="updateTargetValue('ledOnValue', $event)"
        />
      </label>
      <template v-if="widget.type === 'TEXT_SWITCH'">
        <label>Left label<input v-model="widget.target.leftText" /></label>
        <label
          >Left value<input
            :value="targetInput('leftValue')"
            @input="updateTargetValue('leftValue', $event)"
        /></label>
        <label>Right label<input v-model="widget.target.rightText" /></label>
        <label
          >Right value<input
            :value="targetInput('rightValue')"
            @input="updateTargetValue('rightValue', $event)"
        /></label>
      </template>
      <label v-if="widget.type === 'SINGLE_PRESS_BUTTON'">
        Action value
        <input
          :value="targetInput('actionPressValue')"
          @input="updateTargetValue('actionPressValue', $event)"
        />
      </label>
      <label v-if="widget.type === 'SEND_VALUE'">
        Default value
        <input :value="targetInput('sendValue')" @input="updateTargetValue('sendValue', $event)" />
      </label>
      <p v-if="widget.type === 'SINGLE_PRESS_BUTTON'" class="config-note">
        In view mode, this sends the configured action value to the selected device and scope.
        Client attributes are read-only.
      </p>
      <p v-else-if="widget.target.scope === 'CLIENT_ATTRIBUTE'" class="config-note">
        Client attributes are read-only. Choose Server or Shared Attribute for widgets that send
        values.
      </p>
    </div>
    <footer class="config-actions">
      <button class="button button--primary" type="button" @click="emit('save')">Done</button>
    </footer>
  </BaseModal>
</template>

<style scoped>
.config-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid #eef0f4;
}
.config-heading h2 {
  margin: 5px 0 0;
  color: #20283a;
  font-size: 18px;
}
.widget-number {
  color: #9299a8;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.65px;
}
.close-dialog {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #98a1b1;
  cursor: pointer;
  font-size: 24px;
}
.config-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 15px;
  padding: 22px 24px;
}
.config-fields label,
.config-fields .device-field {
  display: grid;
  min-width: 0;
  gap: 6px;
  color: #475467;
  font-size: 11px;
  font-weight: 600;
}
.config-fields label:first-child,
.config-fields .device-field,
.config-fields label:nth-child(2),
.config-note {
  grid-column: 1 / -1;
}
.config-fields input {
  width: 100%;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border: 1px solid #dce1ea;
  border-radius: 9px;
  background: #fff;
  color: #344054;
  font-size: 12px;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    background-color 0.15s ease;
}
.config-fields input:hover {
  border-color: #b7bfd0;
}
.config-fields input:focus {
  border-color: #7772e8;
  outline: 0;
  box-shadow: 0 0 0 3px rgb(81 71 217 / 14%);
}
.device-picker {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1.35fr) minmax(150px, 0.85fr);
  gap: 8px;
}
.config-fields small {
  color: #8992a2;
  font-size: 10px;
  font-weight: 400;
}
.config-note {
  margin: 0;
  color: #667085;
  font-size: 11px;
  line-height: 1.5;
}
.config-actions {
  display: flex;
  justify-content: flex-end;
  padding: 0 24px 20px;
}
.config-actions .button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 80px;
  height: 34px;
  padding: 0 16px;
  border: 1px solid #4f46e5;
  border-radius: 10px;
  background: #4f46e5;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.config-actions .button:hover:not(:disabled) {
  border-color: #4338ca;
  background: #4338ca;
}
@media (max-width: 620px) {
  .config-fields {
    grid-template-columns: 1fr;
    padding: 18px;
  }
  .config-fields label,
  .config-note {
    grid-column: 1;
  }
  .device-picker {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

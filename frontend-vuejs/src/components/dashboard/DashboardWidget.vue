<script setup lang="ts">
import {
  widgetLabel,
  type DashboardWidget as DashboardWidgetType,
  type LiveValue,
} from '@/types/dashboard'

const props = defineProps<{
  widget: DashboardWidgetType
  isEditing: boolean
  currentValue?: LiveValue
  isPressing: boolean
  sendInput: string
  index: number
}>()
const emit = defineEmits<{
  click: []
  pointerDown: []
  remove: []
  toggle: [value?: unknown]
  press: []
  submitSendValue: []
  'update:sendInput': [value: string]
}>()

function formatValue(value: unknown): string {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function valueTimestamp(): string {
  const timestamp = props.currentValue?.timestamp
  if (timestamp === undefined) return 'Waiting for device data'
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? 'Live device value' : date.toLocaleString()
}
</script>

<template>
  <article
    class="dashboard-widget"
    :class="{ 'dashboard-widget--editing': isEditing }"
    :title="
      isEditing ? 'Click to configure · drag the title to move · resize from the corner' : undefined
    "
    @pointerdown="emit('pointerDown')"
    @click="emit('click')"
  >
    <header class="widget-heading">
      <div class="widget-title">
        <h3>{{ widget.name || widgetLabel(widget.type) }}</h3>
      </div>
      <div class="widget-header-actions">
        <button
          v-if="isEditing"
          class="remove-widget"
          type="button"
          :aria-label="`Remove ${widget.name}`"
          @click.stop="emit('remove')"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
        </button>
      </div>
    </header>
    <div class="widget-body" @click.stop>
      <button
        v-if="widget.type === 'TOGGLE_BUTTON'"
        class="widget-action"
        :class="{ 'widget-action--on': Object.is(currentValue?.value, widget.target.onValue) }"
        type="button"
        :disabled="isEditing || !widget.target.deviceId || !widget.target.metricName"
        @click="emit('toggle')"
      ></button>
      <button
        v-else-if="widget.type === 'SINGLE_PRESS_BUTTON'"
        class="widget-press-button"
        :class="{ 'is-pressing': isPressing }"
        type="button"
        :disabled="
          isEditing ||
          isPressing ||
          !widget.target.deviceId ||
          widget.target.actionPressValue === undefined ||
          widget.target.actionPressValue === null ||
          widget.target.actionPressValue === ''
        "
        @click="emit('press')"
      ></button>
      <button
        v-else-if="widget.type === 'SWITCH_BUTTON'"
        class="widget-switch"
        :class="{ 'widget-switch--on': Object.is(currentValue?.value, widget.target.onValue) }"
        type="button"
        :disabled="isEditing || !widget.target.deviceId || !widget.target.metricName"
        :aria-pressed="Object.is(currentValue?.value, widget.target.onValue)"
        @click="emit('toggle')"
      >
        <span></span>{{ Object.is(currentValue?.value, widget.target.onValue) ? 'On' : 'Off' }}
      </button>
      <div v-else-if="widget.type === 'SIGNAL_LED'" class="widget-signal">
        <span
          :class="{
            'widget-signal--on': Object.is(currentValue?.value, widget.target.ledOnValue),
          }"
        ></span>
      </div>
      <div v-else-if="widget.type === 'TEXT_SWITCH'" class="widget-text-switch">
        <button
          type="button"
          :class="{ 'is-selected': Object.is(currentValue?.value, widget.target.leftValue) }"
          :disabled="isEditing"
          @click="emit('toggle', widget.target.leftValue)"
        >
          {{ widget.target.leftText || 'Left' }}
        </button>
        <button
          type="button"
          :class="{ 'is-selected': Object.is(currentValue?.value, widget.target.rightValue) }"
          :disabled="isEditing"
          @click="emit('toggle', widget.target.rightValue)"
        >
          {{ widget.target.rightText || 'Right' }}
        </button>
      </div>
      <div v-else-if="widget.type === 'VALUE_TABLE'" class="widget-reading">
        <span>{{ widget.target.metricName || 'Metric' }}</span>
        <strong>{{ formatValue(currentValue?.value) }}</strong>
        <span class="reading-caption">{{ valueTimestamp() }}</span>
      </div>
      <form v-else class="widget-send" @submit.prevent="emit('submitSendValue')">
        <label :for="`widget-send-${index}`">Value to send</label>
        <div>
          <input
            :id="`widget-send-${index}`"
            :value="sendInput"
            :placeholder="formatValue(widget.target.sendValue)"
            :disabled="isEditing"
            @input="emit('update:sendInput', ($event.target as HTMLInputElement).value)"
          />
          <button
            type="submit"
            :disabled="isEditing || !widget.target.deviceId || !widget.target.metricName"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  </article>
</template>

<style scoped>
.dashboard-widget {
  position: relative;
  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #e7e9f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 4%);
}
.dashboard-widget--editing {
  cursor: pointer;
}
.dashboard-widget--editing .widget-title {
  cursor: move;
  touch-action: none;
}
.widget-heading {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 15px;
  border-bottom: 1px solid #f0f1f5;
}
.widget-title {
  min-width: 0;
}
.widget-heading h3 {
  overflow: hidden;
  margin: 0;
  color: #273248;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.widget-header-actions {
  display: flex;
  align-items: center;
  gap: 5px;
}
.remove-widget {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #98a1b1;
  cursor: pointer;
}
.remove-widget:hover {
  background: #fff1f0;
  color: #c2413b;
}
.remove-widget svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
}
.widget-body {
  display: grid;
  min-height: 0;
  flex: 1;
  place-items: center;
  padding: 15px;
}
.widget-action {
  width: 72px;
  height: 72px;
  border: none;
  border-radius: 14px;
  background-color: #e2e8f0;
  box-shadow:
    0 6px 0 #cbd5e1,
    0 10px 15px rgb(0 0 0 / 10%);
  cursor: pointer;
  transition: all 0.1s ease;
}
.widget-action:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow:
    0 8px 0 #cbd5e1,
    0 12px 18px rgb(0 0 0 / 12%);
}
.widget-action:active:not(:disabled) {
  transform: translateY(4px);
  box-shadow:
    0 2px 0 #cbd5e1,
    0 4px 8px rgb(0 0 0 / 10%);
}
.widget-action--on {
  background-color: #10b981;
  box-shadow:
    0 6px 0 #059669,
    0 10px 15px rgb(16 185 129 / 30%);
}
.widget-action--on:hover:not(:disabled) {
  box-shadow:
    0 8px 0 #059669,
    0 12px 18px rgb(16 185 129 / 40%);
}
.widget-action--on:active:not(:disabled) {
  box-shadow:
    0 2px 0 #059669,
    0 4px 8px rgb(16 185 129 / 20%);
}
.widget-action:disabled {
  cursor: not-allowed;
  opacity: 0.6;
  filter: grayscale(100%);
  transform: translateY(4px);
  box-shadow: 0 2px 0 #cbd5e1;
}
.widget-press-button {
  width: 72px;
  height: 72px;
  border: none;
  border-radius: 50%;
  background-color: #10b981;
  box-shadow:
    0 6px 0 #059669,
    0 10px 15px rgb(16 185 129 / 30%);
  cursor: pointer;
  transition: all 0.1s ease;
}
.widget-press-button:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow:
    0 8px 0 #059669,
    0 12px 18px rgb(16 185 129 / 40%);
}
.widget-press-button.is-pressing,
.widget-press-button:active:not(:disabled) {
  background-color: #ef4444;
  transform: translateY(4px);
  box-shadow:
    0 2px 0 #b91c1c,
    0 4px 8px rgb(239 68 68 / 20%);
}
.widget-press-button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
  filter: grayscale(100%);
  transform: translateY(4px);
  box-shadow: 0 2px 0 #cbd5e1;
}
.widget-switch {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  font-size: 12px;
}
.widget-switch:disabled {
  cursor: not-allowed;
  opacity: 0.65;
}
.widget-switch span {
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 15px;
  background: #cbd5e1;
  transition: background 0.15s;
}
.widget-switch span:after {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  content: '';
  transition: transform 0.15s;
}
.widget-switch--on span {
  background: #10b981;
}
.widget-switch--on span:after {
  transform: translateX(18px);
}
.widget-signal {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #64748b;
  font-size: 12px;
}
.widget-signal > span {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #cbd5e1;
}
.widget-signal > .widget-signal--on {
  background: #10b981;
  box-shadow: 0 0 0 4px #d1fae5;
}
.widget-text-switch {
  display: flex;
  overflow: hidden;
  border: 1px solid #d5dbe5;
  border-radius: 6px;
  background: #fff;
}
.widget-text-switch button {
  padding: 8px 12px;
  border: 0;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  font-size: 11px;
  font-weight: 700;
}
.widget-text-switch button.is-selected {
  background: #10b981;
  color: #fff;
}
.widget-text-switch button:disabled {
  cursor: not-allowed;
}
.widget-reading {
  display: grid;
  width: 100%;
  gap: 5px;
  color: #8792a5;
  font-size: 11px;
  text-align: center;
}
.widget-reading strong {
  color: #1f2937;
  font-size: 25px;
  line-height: 1.1;
}
.reading-caption {
  font-size: 10px;
}
.widget-send {
  display: grid;
  width: min(100%, 320px);
  gap: 8px;
}
.widget-send label {
  color: #64748b;
  font-size: 11px;
}
.widget-send > div {
  display: flex;
  gap: 7px;
}
.widget-send input {
  min-width: 0;
  flex: 1;
  padding: 8px 10px;
  border: 1px solid #dce1ea;
  border-radius: 7px;
  color: #344054;
  font-size: 11px;
}
.widget-send button {
  padding: 0 12px;
  border: 0;
  border-radius: 7px;
  background: #5147d9;
  color: #fff;
  cursor: pointer;
  font-size: 11px;
}
.widget-send button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>

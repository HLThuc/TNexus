<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type {
  DashboardEditorMode,
  EditorWidgetDefinition,
  EditorWidgetType,
} from '@/types/dashboardEditor'

const props = defineProps<{
  widgets: EditorWidgetDefinition[]
  mode: DashboardEditorMode
}>()
const emit = defineEmits<{
  add: [type: EditorWidgetType]
  dragStart: [event: DragEvent, type: EditorWidgetType]
}>()
</script>

<template>
  <aside
    class="widget-library"
    :class="{ 'widget-library--disabled': props.mode === 'custom' }"
    aria-label="Widget library"
  >
    <RouterLink class="library-brand" to="/dashboard" aria-label="TNexus dashboard">
      <span class="brand-mark">T</span>
      <span>Nexus</span>
    </RouterLink>
    <div class="library-content">
      <h2>Widget Library</h2>
      <p class="library-hint">
        {{
          props.mode === 'custom'
            ? 'Widgets are unavailable in custom HTML mode.'
            : 'Drag a widget onto your dashboard, or select it to add.'
        }}
      </p>
      <div class="widget-palette">
        <button
          v-for="widget in props.widgets"
          :key="widget.type"
          class="palette-card"
          type="button"
          :draggable="props.mode === 'preset'"
          :disabled="props.mode === 'custom'"
          :aria-label="`Add ${widget.label}`"
          :title="widget.description"
          @click="emit('add', widget.type)"
          @dragstart="emit('dragStart', $event, widget.type)"
        >
          <span
            class="palette-preview"
            :class="`palette-preview--${widget.type}`"
            aria-hidden="true"
          >
            <span v-if="widget.type === 'action'" class="sample-action"></span>
            <span v-else-if="widget.type === 'switch'" class="sample-switch"><i></i></span>
            <span v-else-if="widget.type === 'signal'" class="sample-led"></span>
            <span v-else-if="widget.type === 'text-switch'" class="sample-text-switch"
              ><i>ON</i><i>OFF</i></span
            >
            <span v-else-if="widget.type === 'value'" class="sample-value">value from device</span>
            <span v-else class="sample-send-value">send value to device</span>
          </span>
          <span class="palette-label">{{ widget.label }}</span>
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.widget-library {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 5;
  display: flex;
  width: 240px;
  flex-direction: column;
  border-right: 1px solid #e8e9ef;
  background: #fff;
}
.library-brand {
  display: flex;
  height: 88px;
  min-height: 88px;
  align-items: center;
  gap: 7px;
  padding: 0 24px;
  border-bottom: 1px solid #e8e9ef;
  color: #202233;
  font-size: 23px;
  font-weight: 500;
  letter-spacing: -0.5px;
  text-decoration: none;
}
.brand-mark {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: #4f46c7;
  color: #fff;
  font-size: 22px;
  font-weight: 600;
}
.library-content {
  min-height: 0;
  overflow: auto;
  padding: 25px 12px 20px 20px;
}
.library-content h2 {
  margin: 0 0 7px;
  color: #687386;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.55px;
  text-transform: uppercase;
}
.library-hint {
  margin: 0 8px 17px 0;
  color: #98a1b1;
  font-size: 11px;
  line-height: 1.45;
}
.widget-palette {
  display: grid;
  gap: 12px;
}
.palette-card {
  display: flex;
  min-height: 57px;
  align-items: center;
  gap: 12px;
  padding: 9px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 9px;
  background: #fff;
  color: #263144;
  cursor: grab;
  text-align: left;
  box-shadow: 0 1px 2px rgb(15 23 42 / 5%);
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    transform 0.15s ease;
}
.palette-card:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: #c9c7f1;
  box-shadow: 0 5px 14px rgb(35 39 75 / 8%);
}
.palette-card:active {
  cursor: grabbing;
}
.palette-label {
  font-size: 13px;
  font-weight: 500;
}
.palette-preview {
  display: flex;
  width: 44px;
  min-width: 44px;
  align-items: center;
  justify-content: center;
}
.sample-action {
  width: 33px;
  height: 32px;
  border-radius: 9px;
  background: #059669;
  box-shadow: 0 2px 4px rgb(5 150 105 / 20%);
}
.sample-switch {
  display: flex;
  width: 44px;
  height: 24px;
  align-items: center;
  justify-content: flex-end;
  padding: 3px;
  border: 1px solid #059669;
  border-radius: 20px;
  background: #10b981;
}
.sample-switch i {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
}
.sample-led {
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: #10b981;
  box-shadow:
    0 0 0 4px #d1fae5,
    0 1px 5px rgb(5 150 105 / 25%);
}
.sample-text-switch {
  display: flex;
  overflow: hidden;
  border: 1px solid #d5dbe5;
  border-radius: 5px;
  color: #059669;
  font-size: 9px;
  font-weight: 700;
}
.sample-text-switch i {
  padding: 6px 5px;
  font-style: normal;
}
.sample-text-switch i:last-child {
  background: #10b981;
  color: #fff;
}
.palette-preview--value,
.palette-preview--send-value {
  width: 100%;
  min-height: 58px;
  align-items: flex-start;
  justify-content: flex-start;
  padding: 8px;
  border: 1px solid #bbf7d0;
  border-radius: 4px;
  background: #f0fdf4;
  color: #10b981;
  font-size: 10px;
}
.palette-preview--send-value {
  border-color: #67e8f9;
  background: #fff;
  color: #06b6d4;
}
.palette-card:has(.palette-preview--value),
.palette-card:has(.palette-preview--send-value) {
  min-height: 90px;
  flex-direction: column;
  align-items: stretch;
  gap: 7px;
  padding: 8px 12px;
}
.palette-card:has(.palette-preview--value) .palette-label,
.palette-card:has(.palette-preview--send-value) .palette-label {
  align-self: center;
}
.widget-library--disabled .library-content h2,
.widget-library--disabled .library-hint {
  color: #b6bdc9;
}
.widget-library--disabled .palette-card {
  opacity: 0.52;
  cursor: not-allowed;
}
.widget-library--disabled .palette-card:hover {
  transform: none;
  border-color: #e5e7eb;
  box-shadow: 0 1px 2px rgb(15 23 42 / 5%);
}
@media (max-width: 760px) {
  .widget-library {
    width: 240px;
  }
}
</style>

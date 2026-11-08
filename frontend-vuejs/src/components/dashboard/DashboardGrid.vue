<script setup lang="ts">
import { GridItem, GridLayout } from 'grid-layout-plus'
import DashboardWidget from '@/components/dashboard/DashboardWidget.vue'
import {
  widgetKey,
  type DashboardWidget as DashboardWidgetType,
  type GridLayoutItem,
  type LiveValue,
} from '@/types/dashboard'

const props = defineProps<{
  widgets: DashboardWidgetType[]
  layout: GridLayoutItem[]
  gridInstance: number
  isEditing: boolean
  isConfigOpen: boolean
  currentValues: Record<string, LiveValue>
  pendingPresses: Set<DashboardWidgetType>
  sendInputs: Record<string, string>
}>()
const emit = defineEmits<{
  layoutUpdated: [layout: GridLayoutItem[]]
  resize: [widget: DashboardWidgetType, height: number, width: number]
  move: []
  moved: []
  resized: []
  widgetClick: [widget: DashboardWidgetType]
  widgetPointerDown: []
  remove: [widget: DashboardWidgetType]
  toggle: [widget: DashboardWidgetType, value?: unknown]
  press: [widget: DashboardWidgetType]
  submitSendValue: [widget: DashboardWidgetType]
  sendInput: [widget: DashboardWidgetType, value: string]
}>()
</script>

<template>
  <GridLayout
    :key="props.gridInstance"
    :layout="props.layout"
    class="dashboard-widget-grid"
    :col-num="24"
    :row-height="56"
    :margin="[12, 12]"
    :is-draggable="props.isEditing && !props.isConfigOpen"
    :is-resizable="props.isEditing && !props.isConfigOpen"
    :is-bounded="false"
    :vertical-compact="false"
    :use-css-transforms="true"
    :prevent-collision="false"
    @layout-updated="emit('layoutUpdated', $event)"
  >
    <GridItem
      v-for="(widget, index) in props.widgets"
      :key="widget.id"
      :i="widget.id"
      :x="widget.layout.x"
      :y="widget.layout.y"
      :w="widget.layout.width"
      :h="widget.layout.height"
      drag-ignore-from="button, input, select, textarea, a, .remove-widget"
      :class="{ 'grid-widget--editing': props.isEditing }"
      @resize="(_id, height, width) => emit('resize', widget, height, width)"
      @move="emit('move')"
      @moved="emit('moved')"
      @resized="emit('resized')"
    >
      <DashboardWidget
        :widget="widget"
        :index="index"
        :is-editing="props.isEditing"
        :current-value="props.currentValues[widgetKey(widget)]"
        :is-pressing="props.pendingPresses.has(widget)"
        :send-input="props.sendInputs[widgetKey(widget)] ?? String(widget.target.sendValue ?? '')"
        @click="emit('widgetClick', widget)"
        @pointer-down="emit('widgetPointerDown')"
        @remove="emit('remove', widget)"
        @toggle="(value) => emit('toggle', widget, value)"
        @press="emit('press', widget)"
        @submit-send-value="emit('submitSendValue', widget)"
        @update:send-input="emit('sendInput', widget, $event)"
      />
    </GridItem>
  </GridLayout>
</template>

<style scoped>
.dashboard-widget-grid {
  --vgl-placeholder-bg: #a5a1ee;
  --vgl-placeholder-opacity: 14%;
  --vgl-placeholder-z-index: 1;
  --vgl-resizer-size: 16px;
  --vgl-resizer-border-color: #8992a2;
  --vgl-resizer-border-width: 2px;
  width: 100%;
  min-width: 1440px;
  min-height: 112px;
}
.dashboard-widget-grid :deep(.vgl-item--placeholder) {
  pointer-events: none;
  border: 1px dashed #a5a1ee;
  border-radius: 12px;
}
.dashboard-widget-grid :deep(.vgl-item__resizer) {
  z-index: 2;
  opacity: 0.6;
  transition: opacity 0.15s ease;
}
.dashboard-widget-grid :deep(.vgl-item__resizer:hover) {
  opacity: 1;
}
.grid-widget--editing :deep(.vgl-item__resizer) {
  position: absolute;
  right: 4px;
  bottom: 4px;
  z-index: 2;
  width: 16px;
  height: 16px;
  cursor: se-resize;
  touch-action: none;
  opacity: 0.6;
}
.grid-widget--editing :deep(.vgl-item__resizer::before) {
  position: absolute;
  inset: 3px;
  border-right: 2px solid #8992a2;
  border-bottom: 2px solid #8992a2;
  content: '';
}
.grid-widget--editing :deep(.vgl-item__resizer:hover) {
  opacity: 1;
}
</style>

<script setup lang="ts">
import { provide, ref } from 'vue'
import { useWebSocket, webSocketContextKey } from '@/composables/useWebSocket'
import type { DashboardWidget } from '@/types/dashboard'

const dashboardWidgets = ref<DashboardWidget[]>([])
const websocketError = ref('')
const presetSubscriptionsEnabled = ref(true)
const websocket = useWebSocket(dashboardWidgets, websocketError, presetSubscriptionsEnabled)

provide(webSocketContextKey, {
  widgets: dashboardWidgets,
  presetEnabled: presetSubscriptionsEnabled,
  currentValues: websocket.currentValues,
  socketStatus: websocket.socketStatus,
  errorMessage: websocketError,
  subscribeCustom: websocket.subscribeCustom,
  subscribeEvents: websocket.subscribeEvents,
})
</script>

<template>
  <RouterView />
</template>

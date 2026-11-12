import {
  AUTH_CHANGE_EVENT,
  getAccessToken,
  getRefreshToken,
  updateAuthTokens,
} from '@/services/auth'
import {
  liveValueKey,
  normalizeScope,
  widgetKey,
  type DashboardWidget,
  type LiveValue,
  type LiveValueUpdate,
} from '@/types/dashboard'
import { computed, onBeforeUnmount, ref, watch, type InjectionKey, type Ref } from 'vue'

export type SocketStatus = 'disconnected' | 'connecting' | 'connected'
export type CustomLiveValue = {
  deviceId: string
  scope: string
  metricName: string
  value: unknown
  timestamp?: number | string
}
type CustomValueCallback = (update: CustomLiveValue) => void
type CustomSubscription = {
  deviceId: string
  scope: string
  metricName: string
  listeners: Set<CustomValueCallback>
}

export type NotificationWsEvent = {
  event: string
  [key: string]: unknown
}

export type WebSocketContext = {
  widgets: Ref<DashboardWidget[]>
  presetEnabled: Ref<boolean>
  currentValues: Ref<Record<string, LiveValue>>
  socketStatus: Ref<SocketStatus>
  errorMessage: Ref<string>
  subscribeCustom: (
    deviceId: string,
    scope: string,
    metricName: string,
    callback: CustomValueCallback,
  ) => () => void
  subscribeEvents: (callback: (event: NotificationWsEvent) => void) => () => void
}

export const webSocketContextKey: InjectionKey<WebSocketContext> = Symbol('webSocketContext')

function customValueKey(deviceId: string, scope: string, metricName: string): string {
  const normalizedScope = normalizeScope(scope.replaceAll('-', '_')) ?? scope.toUpperCase()
  return JSON.stringify([deviceId, normalizedScope, metricName])
}

function channelForScope(scope: string): string | null {
  const normalized = normalizeScope(scope.replaceAll('-', '_'))
  if (normalized === 'TELEMETRY') return 'TELEMETRY'
  if (normalized === 'CLIENT_ATTRIBUTE') return 'CLIENT-ATTRIBUTE'
  if (normalized === 'SERVER_ATTRIBUTE') return 'SERVER-ATTRIBUTE'
  if (normalized === 'SHARED_ATTRIBUTE') return 'SHARED-ATTRIBUTE'
  return null
}

function scopeFromEvent(eventName: unknown, scopeValue?: unknown): string | undefined {
  if (typeof scopeValue === 'string') {
    const explicitScope = normalizeScope(scopeValue.replaceAll('-', '_'))
    if (explicitScope) return explicitScope
  }
  if (typeof eventName !== 'string') return undefined
  const event = eventName.toLowerCase()
  if (event.includes('telemetry')) return 'TELEMETRY'
  if (event.includes('client')) return 'CLIENT_ATTRIBUTE'
  if (event.includes('server')) return 'SERVER_ATTRIBUTE'
  if (event.includes('shared')) return 'SHARED_ATTRIBUTE'
  return undefined
}

export function useWebSocket(
  widgets: Ref<DashboardWidget[]>,
  errorMessage: Ref<string>,
  presetEnabled: Ref<boolean> = ref(true),
) {
  const currentValues = ref<Record<string, LiveValue>>({})
  const socketStatus = ref<SocketStatus>('disconnected')
  const subscribedChannels = new Set<string>()
  const liveWidgetsByKey = new Map<string, DashboardWidget[]>()
  const pendingLiveValues = new Map<string, LiveValueUpdate>()
  const customSubscriptions = ref(new Map<string, CustomSubscription>())
  const pendingCustomValues = new Map<string, CustomLiveValue>()
  const notificationListeners = new Set<(event: NotificationWsEvent) => void>()
  let socket: WebSocket | null = null
  let reconnectTimer: number | undefined
  let refreshTimer: number | undefined
  let liveUpdateFrame: number | undefined
  let reconnectAttempt = 0
  let isDisposed = false

  const activeChannels = computed(() => {
    const channels = new Set<string>(['EVENT'])
    if (presetEnabled.value) {
      for (const widget of widgets.value) {
        const scope = normalizeScope(widget.target.scope)
        if (scope === 'TELEMETRY') channels.add('TELEMETRY')
        if (scope === 'CLIENT_ATTRIBUTE') channels.add('CLIENT-ATTRIBUTE')
        if (scope === 'SERVER_ATTRIBUTE') channels.add('SERVER-ATTRIBUTE')
        if (scope === 'SHARED_ATTRIBUTE') channels.add('SHARED-ATTRIBUTE')
      }
    }
    for (const subscription of customSubscriptions.value.values()) {
      const channel = channelForScope(subscription.scope)
      if (channel) channels.add(channel)
    }
    return [...channels]
  })

  function subscribeCustom(
    deviceId: string,
    scope: string,
    metricName: string,
    callback: CustomValueCallback,
  ): () => void {
    const key = customValueKey(deviceId, scope, metricName)
    const current = customSubscriptions.value.get(key)
    if (current) current.listeners.add(callback)
    else {
      customSubscriptions.value.set(key, {
        deviceId,
        scope: normalizeScope(scope.replaceAll('-', '_')) ?? scope.toUpperCase(),
        metricName,
        listeners: new Set([callback]),
      })
    }
    customSubscriptions.value = new Map(customSubscriptions.value)

    return () => {
      const subscription = customSubscriptions.value.get(key)
      subscription?.listeners.delete(callback)
      if (subscription && subscription.listeners.size === 0) {
        customSubscriptions.value.delete(key)
      }
      customSubscriptions.value = new Map(customSubscriptions.value)
    }
  }

  function subscribeEvents(callback: (event: NotificationWsEvent) => void): () => void {
    notificationListeners.add(callback)
    return () => notificationListeners.delete(callback)
  }

  function rebuildLiveWidgetIndex(): void {
    liveWidgetsByKey.clear()
    for (const widget of widgets.value) {
      const { deviceId, metricName } = widget.target
      if (!deviceId || !metricName) continue
      const key = liveValueKey(deviceId, metricName)
      const matches = liveWidgetsByKey.get(key) ?? []
      matches.push(widget)
      liveWidgetsByKey.set(key, matches)
    }
  }

  watch(
    () =>
      widgets.value.map(
        (widget) =>
          `${widget.id}/${widget.target.deviceId || ''}/${widget.target.metricName || ''}`,
      ),
    rebuildLiveWidgetIndex,
    { immediate: true },
  )

  function refreshAccessToken(): void {
    const accessToken = getAccessToken()
    if (!accessToken) return
    try {
      const encodedPayload = accessToken.split('.')[1]?.replaceAll('-', '+').replaceAll('_', '/')
      if (!encodedPayload) return
      const payload = JSON.parse(atob(encodedPayload)) as { exp?: number }
      if (!payload.exp) return
      const delay = Math.max(1000, payload.exp * 1000 - Date.now() - 60_000)
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        const refreshJwt = getRefreshToken()
        if (socket?.readyState === WebSocket.OPEN && refreshJwt) {
          socket.send(JSON.stringify({ event: 'refresh', data: { refreshJwt } }))
        }
      }, delay)
    } catch {
      // Tokens that cannot be decoded still work until the server closes the socket.
    }
  }

  function subscribeToActiveChannels(): void {
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    const token = getAccessToken()
    if (!token) return
    for (const channel of activeChannels.value) {
      if (subscribedChannels.has(channel)) continue
      socket.send(JSON.stringify({ event: 'subscribe', data: { channel, jwt: token } }))
      subscribedChannels.add(channel)
    }
    for (const channel of [...subscribedChannels]) {
      if (activeChannels.value.includes(channel)) continue
      socket.send(JSON.stringify({ event: 'unsubscribe', data: { channel } }))
      subscribedChannels.delete(channel)
    }
  }

  function handleSocketMessage(event: MessageEvent<string>): void {
    let message: Record<string, unknown>
    try {
      message = JSON.parse(String(event.data)) as Record<string, unknown>
    } catch {
      return
    }
    if (message.event === 'refreshed') {
      updateAuthTokens({
        accessToken: typeof message.accessToken === 'string' ? message.accessToken : undefined,
        refreshToken: typeof message.refreshToken === 'string' ? message.refreshToken : undefined,
      })
      for (const channel of subscribedChannels) {
        socket?.send(JSON.stringify({ event: 'unsubscribe', data: { channel } }))
      }
      subscribedChannels.clear()
      subscribeToActiveChannels()
      refreshAccessToken()
      return
    }
    if (message.event === 'error') {
      errorMessage.value =
        typeof message.message === 'string' ? message.message : 'WebSocket reported an error.'
      return
    }

    const eventName =
      typeof message.event === 'string'
        ? message.event
        : typeof message.type === 'string'
          ? message.type
          : undefined
    if (eventName && (/^[A-Z][A-Z0-9_]*$/.test(eventName) || eventName.startsWith('EVENT:'))) {
      const normalizedEvent = { ...message, event: eventName } as NotificationWsEvent
      for (const listener of notificationListeners) {
        listener(normalizedEvent)
      }
    }

    const messageData =
      message.data && typeof message.data === 'object'
        ? (message.data as Record<string, unknown>)
        : {}
    const deviceId = String(message.deviceId ?? messageData.deviceId ?? '')
    if (!deviceId) return

    const messageScope = scopeFromEvent(message.event, message.scope ?? messageData.scope)
    const queueValue = (metricName: string, value: unknown, timestamp?: number | string): void => {
      const key = liveValueKey(deviceId, metricName)
      if (value === undefined) return
      if (liveWidgetsByKey.has(key)) {
        pendingLiveValues.set(key, { deviceId, metricName, value, timestamp })
      }
      const matchingSubscriptions = [...customSubscriptions.value.entries()].filter(
        ([, subscription]) =>
          subscription.deviceId === deviceId &&
          subscription.metricName === metricName &&
          (!messageScope || normalizeScope(subscription.scope) === messageScope),
      )
      const candidateScopes = new Set(
        matchingSubscriptions.map(([, subscription]) => normalizeScope(subscription.scope)),
      )
      if (!messageScope && candidateScopes.size > 1) return
      for (const [, subscription] of matchingSubscriptions) {
        pendingCustomValues.set(customValueKey(deviceId, subscription.scope, metricName), {
          deviceId,
          scope: subscription.scope,
          metricName,
          value,
          timestamp,
        })
      }
      if (!liveWidgetsByKey.has(key) && matchingSubscriptions.length === 0) return
      if (liveUpdateFrame !== undefined) return
      liveUpdateFrame = window.requestAnimationFrame(() => {
        liveUpdateFrame = undefined
        for (const [pendingKey, update] of pendingLiveValues) {
          for (const widget of liveWidgetsByKey.get(pendingKey) ?? []) {
            currentValues.value[widgetKey(widget)] = {
              value: update.value,
              timestamp: update.timestamp,
            }
          }
        }
        pendingLiveValues.clear()
        for (const [pendingKey, update] of pendingCustomValues) {
          for (const listener of customSubscriptions.value.get(pendingKey)?.listeners ?? []) {
            listener(update)
          }
        }
        pendingCustomValues.clear()
      })
    }

    for (const [metricName, item] of Object.entries(messageData)) {
      if (item && typeof item === 'object' && 'value' in item) {
        const reading = item as { value: unknown; timestamp?: number | string }
        queueValue(metricName, reading.value, reading.timestamp)
      } else {
        queueValue(metricName, item)
      }
    }

    const fallbackMetricNames = new Set([message.metricName, message.key])
    for (const metricName of fallbackMetricNames) {
      if (typeof metricName !== 'string' || messageData[metricName] !== undefined) continue
      queueValue(
        metricName,
        message.value ?? messageData.value,
        (message.timestamp ?? messageData.timestamp) as number | string | undefined,
      )
    }
  }

  function connectSocket(): void {
    if (socket || !activeChannels.value.length || !getAccessToken()) {
      return
    }
    window.clearTimeout(reconnectTimer)
    const apiUrl = import.meta.env.VITE_API_BASE_URL || 'https://api.thuchl.io.vn/api/v1'
    const defaultWsUrl = /localhost|127\.0\.0\.1/.test(apiUrl)
      ? 'ws://localhost:4000/ws/v1'
      : 'wss://api.thuchl.io.vn/ws/v1'
    const url = import.meta.env.VITE_WS_URL || defaultWsUrl
    try {
      socketStatus.value = 'connecting'
      socket = new WebSocket(url)
    } catch {
      socketStatus.value = 'disconnected'
      return
    }
    socket.addEventListener('open', () => {
      reconnectAttempt = 0
      socketStatus.value = 'connected'
      subscribeToActiveChannels()
      refreshAccessToken()
    })
    socket.addEventListener('message', handleSocketMessage)
    socket.addEventListener('close', () => {
      socket = null
      socketStatus.value = 'disconnected'
      subscribedChannels.clear()
      window.clearTimeout(refreshTimer)
      if (!isDisposed && activeChannels.value.length && getAccessToken()) {
        const delay = Math.min(30_000, 1000 * 2 ** reconnectAttempt++)
        reconnectTimer = window.setTimeout(connectSocket, delay)
      }
    })
    socket.addEventListener('error', () => socket?.close())
  }

  function handleAuthChange(): void {
    if (getAccessToken()) {
      if (!socket) connectSocket()
      return
    }
    window.clearTimeout(reconnectTimer)
    window.clearTimeout(refreshTimer)
    socket?.close()
  }

  window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange)
  window.addEventListener('storage', handleAuthChange)

  watch(
    activeChannels,
    () => {
      if (!activeChannels.value.length) {
        socket?.close()
        socket = null
        socketStatus.value = 'disconnected'
        subscribedChannels.clear()
        return
      }
      if (!socket) connectSocket()
      else subscribeToActiveChannels()
    },
    { deep: true, immediate: true },
  )

  onBeforeUnmount(() => {
    isDisposed = true
    window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange)
    window.removeEventListener('storage', handleAuthChange)
    window.clearTimeout(reconnectTimer)
    window.clearTimeout(refreshTimer)
    if (liveUpdateFrame !== undefined) window.cancelAnimationFrame(liveUpdateFrame)
    pendingLiveValues.clear()
    pendingCustomValues.clear()
    customSubscriptions.value.clear()
    notificationListeners.clear()
    socket?.close()
    socket = null
    socketStatus.value = 'disconnected'
    subscribedChannels.clear()
  })

  return { currentValues, socketStatus, connectSocket, subscribeCustom, subscribeEvents }
}

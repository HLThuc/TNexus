<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { GridItem, GridLayout } from 'grid-layout-plus'
import { apiRequest, unwrapData } from '@/services/api'

type WidgetType =
  | 'TOGGLE_BUTTON'
  | 'SINGLE_PRESS_BUTTON'
  | 'SWITCH_BUTTON'
  | 'SIGNAL_LED'
  | 'TEXT_SWITCH'
  | 'VALUE_TABLE'
  | 'SEND_VALUE'
type WidgetScope =
  'TELEMETRY' | 'CLIENT_ATTRIBUTE' | 'SERVER_ATTRIBUTE' | 'SHARED_ATTRIBUTE' | 'RPC'
type WidgetLayout = { x: number; y: number; width: number; height: number }
type WidgetTarget = {
  deviceId?: string
  scope?: WidgetScope | string
  metricName?: string
  onValue?: unknown
  offValue?: unknown
  actionPressValue?: unknown
  ledOnValue?: unknown
  leftText?: string
  rightText?: string
  leftValue?: unknown
  rightValue?: unknown
  sendValue?: unknown
}
type DashboardWidget = {
  id: string
  type: WidgetType
  name: string
  layout: WidgetLayout
  target: WidgetTarget
}
type LiveValueUpdate = {
  deviceId: string
  metricName: string
  value: unknown
  timestamp?: number | string
}
type DashboardWidgetConfig = Omit<DashboardWidget, 'id'>
type DashboardConfig = {
  name?: string
  isCustom?: boolean
  presetConfig?: DashboardWidgetConfig[] | null
  customHtml?: string | null
}
type GridLayoutItem = { i: string; x: number; y: number; w: number; h: number }
type DeviceOption = { id: string; name: string }
type WidgetDefinition = { type: WidgetType; label: string; description: string; width: number }

const widgetLibrary: WidgetDefinition[] = [
  {
    type: 'TOGGLE_BUTTON',
    label: 'Toggle Button',
    description: 'Toggle an attribute value',
    width: 4,
  },
  {
    type: 'SINGLE_PRESS_BUTTON',
    label: 'Single Press Button',
    description: 'Trigger a one-time device action',
    width: 4,
  },
  {
    type: 'SWITCH_BUTTON',
    label: 'Switch Button',
    description: 'Switch a device attribute on or off',
    width: 4,
  },
  {
    type: 'SIGNAL_LED',
    label: 'Signal LED',
    description: 'Show the latest device status',
    width: 2,
  },
  { type: 'TEXT_SWITCH', label: 'Text Switch', description: 'Choose between two values', width: 3 },
  {
    type: 'VALUE_TABLE',
    label: 'Value Table',
    description: 'Display the latest telemetry value',
    width: 8,
  },
  {
    type: 'SEND_VALUE',
    label: 'Send Value',
    description: 'Send a configured value to a device',
    width: 4,
  },
]
const scopeOptions: WidgetScope[] = [
  'TELEMETRY',
  'CLIENT_ATTRIBUTE',
  'SERVER_ATTRIBUTE',
  'SHARED_ATTRIBUTE',
  'RPC',
]
const widgets = ref<DashboardWidget[]>([])
const dashboard = ref<DashboardConfig | null>(null)
const devices = ref<DeviceOption[]>([])
const currentValues = ref<Record<string, { value: unknown; timestamp?: number | string }>>({})
const sendInputs = ref<Record<string, string>>({})
const pendingPresses = ref(new Set<DashboardWidget>())
const errorMessage = ref('')
const statusMessage = ref('')
const isLoading = ref(true)
const isSaving = ref(false)
const isEditing = ref(false)
const isPreviewing = ref(false)
const isConfigOpen = ref(false)
const selectedWidget = ref<DashboardWidget | null>(null)
const canvas = ref<HTMLElement | null>(null)
const gridLayout = ref<GridLayoutItem[]>([])
const gridInstance = ref(0)
const isScopeDropdownOpen = ref(false)
const activeDropdown = ref<'scope' | 'device' | null>(null)
let nextWidgetId = 1
const subscribedChannels = new Set<string>()
const liveWidgetsByKey = new Map<string, DashboardWidget[]>()
const pendingLiveValues = new Map<string, LiveValueUpdate>()
let socket: WebSocket | null = null
let reconnectTimer: number | undefined
let refreshTimer: number | undefined
let liveUpdateFrame: number | undefined
let reconnectAttempt = 0
let isDisposed = false
let suppressWidgetClick = false
let dashboardSnapshot: { widgets: DashboardWidget[]; config: DashboardConfig | null } | null = null

const isEmpty = computed(() => widgets.value.length === 0)
const activeChannels = computed(() => {
  const channels = new Set<string>()
  for (const widget of widgets.value) {
    const scope = normalizeScope(widget.target.scope)
    if (scope === 'TELEMETRY') channels.add('EVENT')
    if (scope === 'CLIENT_ATTRIBUTE') channels.add('CLIENT-ATTRIBUTE')
    if (scope === 'SERVER_ATTRIBUTE') channels.add('SERVER-ATTRIBUTE')
    if (scope === 'SHARED_ATTRIBUTE') channels.add('SHARED-ATTRIBUTE')
  }
  return [...channels]
})

function handleClickOutside(event: MouseEvent) {
  if (!activeDropdown.value) return
  const target = event.target as HTMLElement
  // Nếu click ra ngoài vùng custom-select-wrapper thì đóng
  if (!target.closest('.custom-select-wrapper')) {
    activeDropdown.value = null
  }
}

function normalizeScope(scope?: string): WidgetScope | undefined {
  if (!scope) return undefined
  const normalized = scope.toUpperCase().replace('TELEMTRY', 'TELEMETRY')
  return scopeOptions.find((option) => option === normalized)
}

function widgetLabel(type: WidgetType): string {
  return widgetLibrary.find((item) => item.type === type)?.label ?? type
}

function scopeLabel(scope: WidgetScope): string {
  if (scope === 'RPC') return 'RPC'
  return scope
    .split('_')
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ')
}

function defaultScope(type: WidgetType): WidgetScope {
  if (type === 'SIGNAL_LED' || type === 'VALUE_TABLE') return 'TELEMETRY'
  if (type === 'SINGLE_PRESS_BUTTON') return 'RPC'
  return 'SHARED_ATTRIBUTE'
}

function scopesForWidget(type: WidgetType): WidgetScope[] {
  if (type === 'SINGLE_PRESS_BUTTON') {
    return ['CLIENT_ATTRIBUTE', 'SERVER_ATTRIBUTE', 'SHARED_ATTRIBUTE', 'TELEMETRY', 'RPC']
  }
  if (type === 'SIGNAL_LED' || type === 'VALUE_TABLE') {
    return ['TELEMETRY', 'CLIENT_ATTRIBUTE', 'SERVER_ATTRIBUTE', 'SHARED_ATTRIBUTE']
  }
  return ['CLIENT_ATTRIBUTE', 'SERVER_ATTRIBUTE', 'SHARED_ATTRIBUTE']
}

function widgetKey(widget: DashboardWidget): string {
  return `${widget.target.deviceId || ''}/${normalizeScope(widget.target.scope) || ''}/${widget.target.metricName || ''}`
}

function liveValueKey(deviceId: string, metricName: string): string {
  return JSON.stringify([deviceId, metricName])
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
      (widget) => `${widget.id}/${widget.target.deviceId || ''}/${widget.target.metricName || ''}`,
    ),
  rebuildLiveWidgetIndex,
  { immediate: true },
)

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function layoutFromWidgets(source = widgets.value): GridLayoutItem[] {
  return source.map((widget) => ({
    i: widget.id,
    x: widget.layout.x,
    y: widget.layout.y,
    w: widget.layout.width,
    h: widget.layout.height,
  }))
}

function syncGridLayout(layout: GridLayoutItem[]): void {
  // The view grid is static. Ignore library layout emissions outside edit mode to avoid
  // needlessly replacing reactive layout objects on every WebSocket-driven render.
  if (!isEditing.value) return
  const currentIds = new Set(widgets.value.map((widget) => widget.id))
  const currentLayout = layout.filter((item) => currentIds.has(item.i))
  const positions = new Map(currentLayout.map((item) => [item.i, item]))
  for (const widget of widgets.value) {
    const position = positions.get(widget.id)
    if (!position) continue
    if (
      widget.layout.x === position.x &&
      widget.layout.y === position.y &&
      widget.layout.width === position.w &&
      widget.layout.height === position.h
    ) {
      continue
    }
    widget.layout = {
      x: position.x,
      y: position.y,
      width: position.w,
      height: position.h,
    }
  }
  const gridLayoutChanged =
    currentLayout.length !== gridLayout.value.length ||
    currentLayout.some((item, index) => {
      const current = gridLayout.value[index]
      return (
        !current ||
        current.i !== item.i ||
        current.x !== item.x ||
        current.y !== item.y ||
        current.w !== item.w ||
        current.h !== item.h
      )
    })
  if (gridLayoutChanged) gridLayout.value = currentLayout.map((item) => ({ ...item }))
}

function updateWidgetSize(widget: DashboardWidget, height: number, width: number): void {
  widget.layout = { ...widget.layout, width, height }
}

function markWidgetDragging(): void {
  suppressWidgetClick = true
}

function finishGridInteraction(): void {
  suppressWidgetClick = true
  window.setTimeout(() => {
    gridLayout.value = layoutFromWidgets()
    gridInstance.value += 1
  }, 0)
}

function finishGridResize(): void {
  suppressWidgetClick = true
  window.setTimeout(() => (suppressWidgetClick = false), 0)
}

function makeWidget(type: WidgetType, x?: number, y?: number): DashboardWidget {
  const definition = widgetLibrary.find((item) => item.type === type) ?? widgetLibrary[0]!
  const nextY = widgets.value.reduce(
    (max, widget) => Math.max(max, widget.layout.y + widget.layout.height),
    0,
  )
  const target: WidgetTarget = {
    deviceId: '',
    scope: defaultScope(type),
    metricName: type === 'SINGLE_PRESS_BUTTON' ? 'singlePressButton' : '',
  }
  if (type === 'TOGGLE_BUTTON' || type === 'SWITCH_BUTTON') {
    target.onValue = true
    target.offValue = false
  }
  if (type === 'SIGNAL_LED') target.ledOnValue = 'ON'
  if (type === 'TEXT_SWITCH') {
    target.leftText = 'ON'
    target.rightText = 'OFF'
    target.leftValue = true
    target.rightValue = false
  }
  if (type === 'SINGLE_PRESS_BUTTON') target.actionPressValue = 'REBOOT'
  if (type === 'SEND_VALUE') target.sendValue = ''
  return {
    id: `widget-${nextWidgetId++}`,
    type,
    name: `${definition.label} ${widgets.value.length + 1}`,
    layout: {
      x: x ?? 0,
      y: y ?? nextY,
      width: definition.width,
      height: type === 'VALUE_TABLE' ? 4 : 2,
    },
    target,
  }
}

function beginEdit(): void {
  dashboardSnapshot = {
    widgets: clone(widgets.value),
    config: dashboard.value ? clone(dashboard.value) : null,
  }
  isEditing.value = true
  isPreviewing.value = false
  statusMessage.value = ''
  errorMessage.value = ''
}

function cancelEdit(): void {
  if (dashboardSnapshot) {
    widgets.value = dashboardSnapshot.widgets
    dashboard.value = dashboardSnapshot.config
  }
  gridLayout.value = layoutFromWidgets()
  gridInstance.value += 1
  dashboardSnapshot = null
  isEditing.value = false
  isPreviewing.value = false
  isConfigOpen.value = false
  statusMessage.value = ''
}

function showPreview(): void {
  isPreviewing.value = true
  isEditing.value = false
  isConfigOpen.value = false
  gridInstance.value += 1
  statusMessage.value = 'Previewing preset dashboard changes. Save to keep them.'
}

function backToEdit(): void {
  isPreviewing.value = false
  isEditing.value = true
}

async function loadDashboard(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const response = await apiRequest<DashboardConfig | null>('/dashboards')
    dashboard.value = response.data ?? null
    nextWidgetId = 1
    widgets.value = Array.isArray(dashboard.value?.presetConfig)
      ? clone(dashboard.value.presetConfig).map((widget) => {
          const normalizedScope = normalizeScope(widget.target.scope)
          const x = Math.max(0, Math.min(11, Math.round(widget.layout.x)))
          const width = Math.max(1, Math.min(12 - x, Math.round(widget.layout.width)))
          return {
            ...widget,
            id: `widget-${nextWidgetId++}`,
            layout: {
              x,
              y: Math.max(0, Math.round(widget.layout.y)),
              width,
              height: Math.max(1, Math.round(widget.layout.height)),
            },
            target: {
              ...widget.target,
              scope:
                widget.type === 'SINGLE_PRESS_BUTTON' &&
                !scopesForWidget(widget.type).includes(normalizedScope as WidgetScope)
                  ? defaultScope(widget.type)
                  : normalizedScope,
              metricName:
                widget.type === 'SINGLE_PRESS_BUTTON' && normalizedScope === 'RPC'
                  ? 'singlePressButton'
                  : (widget.target.metricName ?? ''),
            },
          }
        })
      : []
    gridLayout.value = layoutFromWidgets()
    await loadWidgetValues()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load the dashboard.'
  } finally {
    isLoading.value = false
  }
}

async function saveDashboard(): Promise<void> {
  if (isSaving.value) return
  isSaving.value = true
  errorMessage.value = ''
  try {
    const payload: DashboardConfig = {
      name: dashboard.value?.name || 'My dashboard',
      isCustom: false,
      presetConfig: clone(widgets.value).map((widget) => {
        const config: DashboardWidgetConfig & { id?: string } = { ...widget }
        delete config.id
        return widget.type === 'SINGLE_PRESS_BUTTON'
          ? {
              ...config,
              target: {
                ...widget.target,
                metricName:
                  normalizeScope(widget.target.scope) === 'RPC'
                    ? 'singlePressButton'
                    : widget.target.metricName,
              },
            }
          : config
      }),
      // Preserve the other dashboard mode when updating only the preset configuration.
      customHtml: dashboard.value?.customHtml ?? null,
    }
    await apiRequest('/dashboards', { method: 'POST', body: JSON.stringify(payload) })
    dashboard.value = payload
    dashboardSnapshot = null
    isEditing.value = false
    isPreviewing.value = false
    gridLayout.value = layoutFromWidgets()
    gridInstance.value += 1
    statusMessage.value = 'Preset dashboard saved.'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to save the dashboard.'
  } finally {
    isSaving.value = false
  }
}

async function loadDevices(): Promise<void> {
  if (devices.value.length) return
  try {
    const response = await apiRequest<DeviceOption[]>('/devices?limit=100&page=1')
    devices.value = unwrapData(response) ?? []
  } catch {
    // A device ID can still be entered manually if the device list is unavailable.
  }
}

function openConfig(widget: DashboardWidget): void {
  selectedWidget.value = widget
  isConfigOpen.value = true
  void loadDevices()
}

function closeConfig(): void {
  isConfigOpen.value = false
  selectedWidget.value = null
}

function removeWidget(widget: DashboardWidget): void {
  widgets.value = widgets.value.filter((candidate) => candidate !== widget)
  gridLayout.value = gridLayout.value.filter((item) => item.i !== widget.id)
}

function addWidget(type: WidgetType): void {
  const widget = makeWidget(type)
  widgets.value.push(widget)
  gridLayout.value = [...gridLayout.value, ...layoutFromWidgets([widget])]
}

function addWidgetAt(type: WidgetType, x: number, y: number): void {
  const definition = widgetLibrary.find((item) => item.type === type) ?? widgetLibrary[0]!
  const widget = makeWidget(type, Math.max(0, Math.min(x, 12 - definition.width)), Math.max(0, y))
  widget.layout.width = Math.min(widget.layout.width, 12 - widget.layout.x)
  widgets.value.push(widget)
  gridLayout.value = [...gridLayout.value, ...layoutFromWidgets([widget])]
}

function startLibraryDrag(event: DragEvent, type: WidgetType): void {
  event.dataTransfer?.setData('application/tnexus-new-widget', type)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

function dropPosition(event: DragEvent): { x: number; y: number } {
  const bounds = canvas.value?.getBoundingClientRect()
  if (!bounds) return { x: 0, y: 0 }
  const styles = window.getComputedStyle(canvas.value!)
  const paddingLeft = Number.parseFloat(styles.paddingLeft) || 0
  const paddingRight = Number.parseFloat(styles.paddingRight) || 0
  const paddingTop = Number.parseFloat(styles.paddingTop) || 0
  const columnWidth = (bounds.width - paddingLeft - paddingRight) / 12
  const rowStep = 124
  return {
    x: Math.max(
      0,
      Math.min(11, Math.floor((event.clientX - bounds.left - paddingLeft) / columnWidth)),
    ),
    y: Math.max(0, Math.floor((event.clientY - bounds.top - paddingTop) / rowStep)),
  }
}

function dropOnCanvas(event: DragEvent): void {
  if (!isEditing.value) return
  const type = event.dataTransfer?.getData('application/tnexus-new-widget') as WidgetType
  const { x, y } = dropPosition(event)
  if (widgetLibrary.some((item) => item.type === type)) {
    addWidgetAt(type, x, y)
  }
}

function handleWidgetClick(widget: DashboardWidget): void {
  if (suppressWidgetClick) {
    suppressWidgetClick = false
    return
  }
  if (!isEditing.value || isConfigOpen.value) return
  openConfig(widget)
}

function handleWidgetPointerDown(): void {
  suppressWidgetClick = false
}

function formatValue(value: unknown): string {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function valueFor(widget: DashboardWidget): unknown {
  return currentValues.value[widgetKey(widget)]?.value
}

function valueTimestampFor(widget: DashboardWidget): string {
  const timestamp = currentValues.value[widgetKey(widget)]?.timestamp
  if (timestamp === undefined) return 'Waiting for device data'
  const date = typeof timestamp === 'number' ? new Date(timestamp) : new Date(timestamp)
  return Number.isNaN(date.getTime()) ? 'Live device value' : date.toLocaleString()
}

function parseValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined) return ''
  return JSON.stringify(value)
}

function updateTargetValue(field: keyof WidgetTarget, event: Event): void {
  if (!selectedWidget.value) return
  const input = (event.target as HTMLInputElement).value
  let value: unknown
  try {
    value = JSON.parse(input) as unknown
  } catch {
    value = input
  }
  selectedWidget.value.target = { ...selectedWidget.value.target, [field]: value }
}

function targetInput(widget: DashboardWidget, field: keyof WidgetTarget): string {
  return parseValue(widget.target[field])
}

function setTargetScope(scope: string): void {
  if (!selectedWidget.value) return
  const previousScope = normalizeScope(selectedWidget.value.target.scope)
  const nextScope = scope as WidgetScope
  selectedWidget.value.target.scope = nextScope
  if (selectedWidget.value.type !== 'SINGLE_PRESS_BUTTON') return
  if (nextScope === 'RPC') {
    selectedWidget.value.target.metricName = 'singlePressButton'
  } else if (previousScope === 'RPC') {
    selectedWidget.value.target.metricName = ''
  }
}

function selectDevice(event: Event): void {
  if (!selectedWidget.value) return
  selectedWidget.value.target.deviceId = (event.target as HTMLSelectElement).value
}

function attributeApiScope(scope?: string): string | null {
  const normalized = normalizeScope(scope)
  if (normalized === 'CLIENT_ATTRIBUTE') return 'CLIENT'
  if (normalized === 'SERVER_ATTRIBUTE') return 'SERVER'
  if (normalized === 'SHARED_ATTRIBUTE') return 'SHARED'
  return null
}

async function writeAttribute(widget: DashboardWidget, value: unknown): Promise<void> {
  const { deviceId, metricName, scope } = widget.target
  const apiScope = attributeApiScope(scope)
  if (!deviceId || !metricName || !apiScope) {
    errorMessage.value = 'Configure a device, attribute scope, and metric before using this widget.'
    return
  }
  if (apiScope === 'CLIENT') {
    errorMessage.value =
      'Client attributes are read-only. Choose Server or Shared Attribute to send values.'
    return
  }
  errorMessage.value = ''
  try {
    await apiRequest(`/attributes/${apiScope}/devices/${encodeURIComponent(deviceId)}`, {
      method: 'POST',
      body: JSON.stringify({ data: { [metricName]: value } }),
    })
    currentValues.value[widgetKey(widget)] = { value, timestamp: Date.now() }
    statusMessage.value = `${widget.name} updated.`
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to send the value.'
  }
}

async function toggleWidget(widget: DashboardWidget, value?: unknown): Promise<void> {
  const currentValue = valueFor(widget)
  const nextValue =
    value !== undefined
      ? value
      : Object.is(currentValue, widget.target.onValue)
        ? widget.target.offValue
        : widget.target.onValue
  await writeAttribute(widget, nextValue)
}

async function pressWidget(widget: DashboardWidget): Promise<void> {
  if (isEditing.value || pendingPresses.value.has(widget)) return

  const { deviceId, actionPressValue } = widget.target
  const scope = normalizeScope(widget.target.scope)
  const metricName = scope === 'RPC' ? 'singlePressButton' : widget.target.metricName
  if (
    !deviceId ||
    !metricName ||
    actionPressValue === undefined ||
    actionPressValue === null ||
    actionPressValue === ''
  ) {
    errorMessage.value = 'Configure a device and action value before using this widget.'
    return
  }
  if (!scope) {
    errorMessage.value = 'Choose a valid scope before using this widget.'
    return
  }

  pendingPresses.value.add(widget)
  errorMessage.value = ''
  try {
    const data = { [metricName]: actionPressValue }
    if (scope === 'RPC') {
      await apiRequest(`/rpc/oneway/devices/${encodeURIComponent(deviceId)}`, {
        method: 'POST',
        body: JSON.stringify({ timeout: 5, persistent: false, data }),
      })
    } else if (scope === 'TELEMETRY') {
      await apiRequest(`/telemetry/devices/${encodeURIComponent(deviceId)}`, {
        method: 'POST',
        body: JSON.stringify({ data }),
      })
    } else {
      const apiScope = attributeApiScope(scope)
      if (apiScope === 'CLIENT') {
        throw new Error('Client attributes are read-only. Choose Server or Shared Attribute.')
      }
      if (!apiScope) throw new Error('Choose a supported scope before using this widget.')
      await apiRequest(`/attributes/${apiScope}/devices/${encodeURIComponent(deviceId)}`, {
        method: 'POST',
        body: JSON.stringify({ data }),
      })
    }
    statusMessage.value = `${widget.name} action sent.`
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to send the action.'
  } finally {
    pendingPresses.value.delete(widget)
  }
}

async function submitSendValue(widget: DashboardWidget): Promise<void> {
  const input = sendInputs.value[widgetKey(widget)] ?? String(widget.target.sendValue ?? '')
  let value: unknown = input
  try {
    value = JSON.parse(input) as unknown
  } catch {
    // Keep unquoted values as strings.
  }
  await writeAttribute(widget, value)
}

function isSwitchOn(widget: DashboardWidget): boolean {
  return Object.is(valueFor(widget), widget.target.onValue)
}

function isSignalOn(widget: DashboardWidget): boolean {
  return Object.is(valueFor(widget), widget.target.ledOnValue)
}

async function loadWidgetValues(): Promise<void> {
  const unique = new Map<string, DashboardWidget>()
  for (const widget of widgets.value) {
    if (widget.target.deviceId && widget.target.metricName) unique.set(widgetKey(widget), widget)
  }
  await Promise.all(
    [...unique.values()].map(async (widget) => {
      const { deviceId, metricName } = widget.target
      const scope = normalizeScope(widget.target.scope)
      if (!deviceId || !metricName || !scope || scope === 'RPC') return
      try {
        const path =
          scope === 'TELEMETRY'
            ? `/telemetry/devices/${encodeURIComponent(deviceId)}/latest?metricName=${encodeURIComponent(metricName)}`
            : `/attributes/${attributeApiScope(scope)}/devices/${encodeURIComponent(deviceId)}?metricName=${encodeURIComponent(metricName)}`
        const response = await apiRequest<Record<string, unknown>>(path)
        const data = unwrapData(response)
        const entry = data?.[metricName]
        if (scope === 'TELEMETRY' && entry && typeof entry === 'object') {
          const reading = entry as { value?: unknown; timestamp?: number | string }
          currentValues.value[widgetKey(widget)] = {
            value: reading.value,
            timestamp: reading.timestamp,
          }
        } else if (entry && typeof entry === 'object' && 'value' in entry) {
          const attribute = entry as { value: unknown; updatedAt?: string }
          currentValues.value[widgetKey(widget)] = {
            value: attribute.value,
            timestamp: attribute.updatedAt,
          }
        }
      } catch {
        // Live WebSocket messages can populate the widget if an initial read is unavailable.
      }
    }),
  )
}

function refreshAccessToken(): void {
  const accessToken = sessionStorage.getItem('tnexus_access_token')
  if (!accessToken) return
  try {
    const encodedPayload = accessToken.split('.')[1]?.replaceAll('-', '+').replaceAll('_', '/')
    if (!encodedPayload) return
    const payload = JSON.parse(atob(encodedPayload)) as { exp?: number }
    if (!payload.exp) return
    const delay = Math.max(1000, payload.exp * 1000 - Date.now() - 60_000)
    window.clearTimeout(refreshTimer)
    refreshTimer = window.setTimeout(() => {
      const refreshJwt = sessionStorage.getItem('tnexus_refresh_token')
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
  const token = sessionStorage.getItem('tnexus_access_token')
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
    if (typeof message.accessToken === 'string')
      sessionStorage.setItem('tnexus_access_token', message.accessToken)
    if (typeof message.refreshToken === 'string')
      sessionStorage.setItem('tnexus_refresh_token', message.refreshToken)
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
  const messageData =
    message.data && typeof message.data === 'object'
      ? (message.data as Record<string, unknown>)
      : {}
  const deviceId = String(message.deviceId ?? messageData.deviceId ?? '')
  if (!deviceId) return

  const queueValue = (metricName: string, value: unknown, timestamp?: number | string): void => {
    const key = liveValueKey(deviceId, metricName)
    if (value === undefined || !liveWidgetsByKey.has(key)) return
    pendingLiveValues.set(key, { deviceId, metricName, value, timestamp })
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
  if (socket || !activeChannels.value.length || !sessionStorage.getItem('tnexus_access_token'))
    return
  const apiUrl = import.meta.env.VITE_API_BASE_URL || 'https://api.thuchl.io.vn/api/v1'
  const defaultWsUrl = /localhost|127\.0\.0\.1/.test(apiUrl)
    ? 'ws://localhost:4000/ws/v1'
    : 'wss://api.thuchl.io.vn/ws/v1'
  const url = import.meta.env.VITE_WS_URL || defaultWsUrl
  try {
    socket = new WebSocket(url)
  } catch {
    return
  }
  socket.addEventListener('open', () => {
    reconnectAttempt = 0
    subscribeToActiveChannels()
    refreshAccessToken()
  })
  socket.addEventListener('message', handleSocketMessage)
  socket.addEventListener('close', () => {
    socket = null
    subscribedChannels.clear()
    window.clearTimeout(refreshTimer)
    if (!isDisposed && activeChannels.value.length) {
      const delay = Math.min(30_000, 1000 * 2 ** reconnectAttempt++)
      reconnectTimer = window.setTimeout(connectSocket, delay)
    }
  })
  socket.addEventListener('error', () => socket?.close())
}

watch(
  activeChannels,
  () => {
    if (!activeChannels.value.length) {
      socket?.close()
      socket = null
      subscribedChannels.clear()
      return
    }
    if (!socket) connectSocket()
    else subscribeToActiveChannels()
  },
  { deep: true },
)

onMounted(() => {
  void loadDashboard()
  document.addEventListener('click', handleClickOutside)
})

onBeforeUnmount(() => {
  isDisposed = true
  window.clearTimeout(reconnectTimer)
  window.clearTimeout(refreshTimer)
  if (liveUpdateFrame !== undefined) window.cancelAnimationFrame(liveUpdateFrame)
  pendingLiveValues.clear()
  socket?.close()
  socket = null
  subscribedChannels.clear()
  document.removeEventListener('click', handleClickOutside)
})
</script>

<template>
  <aside v-if="isEditing" class="widget-library" aria-label="Widget library">
    <RouterLink class="library-brand" to="/dashboard" aria-label="TNexus dashboard">
      <span class="brand-mark">T</span><span>Nexus</span>
    </RouterLink>
    <div class="library-content">
      <h2>Widget Library</h2>
      <p class="library-hint">Drag a widget onto your dashboard, or select it to add.</p>
      <div class="widget-palette">
        <button
          v-for="item in widgetLibrary"
          :key="item.type"
          class="palette-card"
          type="button"
          draggable="true"
          :title="item.description"
          @click="addWidget(item.type)"
          @dragstart="startLibraryDrag($event, item.type)"
        >
          <span
            class="palette-preview"
            :class="`palette-preview--${item.type.toLowerCase()}`"
            aria-hidden="true"
          >
            <span v-if="item.type === 'TOGGLE_BUTTON'" class="preview-toggle"></span>
            <span v-else-if="item.type === 'SINGLE_PRESS_BUTTON'" class="preview-press"></span>
            <span v-else-if="item.type === 'SWITCH_BUTTON'" class="preview-switch"><i></i></span>
            <span v-else-if="item.type === 'SIGNAL_LED'" class="preview-led"></span>
            <span v-else-if="item.type === 'TEXT_SWITCH'" class="preview-text-switch"
              ><i>ON</i><i>OFF</i></span
            >
            <span v-else-if="item.type === 'VALUE_TABLE'" class="preview-value-table">
              <i></i><i></i><b></b>
            </span>
            <span v-else class="preview-send-value"> <i></i><b></b> </span>
          </span>
          <span class="palette-label">{{ item.label }}</span>
        </button>
      </div>
    </div>
  </aside>

  <section class="dashboard-page" aria-labelledby="dashboard-overview-title">
    <header class="dashboard-overview">
      <div class="overview-copy">
        <h2 id="dashboard-overview-title">System Overview</h2>
        <p>Monitor live device metrics, telemetry, and system actions.</p>
      </div>
      <div class="dashboard-actions">
        <span v-if="statusMessage" class="save-notice" role="status">{{ statusMessage }}</span>
        <template v-if="isEditing">
          <button
            class="button button--primary"
            type="button"
            :disabled="isSaving"
            @click="saveDashboard"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 3.5h10l2 2v11H4z" />
              <path d="M7 3.5v5h6v-5M7 16v-4h6v4" />
            </svg>
            {{ isSaving ? 'Saving…' : 'Save' }}
          </button>
          <button
            class="button"
            type="button"
            @click="statusMessage = 'Custom dashboard editing will be available in a later update.'"
          >
            Custom
          </button>
          <button class="button button--muted" type="button" @click="showPreview">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5Z" />
              <circle cx="10" cy="10" r="2" />
            </svg>
            Preview
          </button>
          <button class="button button--cancel" type="button" @click="cancelEdit">Cancel</button>
        </template>
        <button
          v-else
          class="button"
          type="button"
          :disabled="isLoading"
          @click="isPreviewing ? backToEdit() : beginEdit()"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M11.5 4.5H5.25A1.25 1.25 0 0 0 4 5.75v9A1.25 1.25 0 0 0 5.25 16h9a1.25 1.25 0 0 0 1.25-1.25V8.5"
            />
            <path d="m9 11 1.25-.25 5.8-5.8a1.06 1.06 0 0 0-1.5-1.5l-5.8 5.8L8.5 10.5 9 11Z" />
          </svg>
          {{ isPreviewing ? 'Back to Edit' : 'Edit' }}
        </button>
      </div>
    </header>

    <div v-if="errorMessage" class="dashboard-alert" role="alert">
      <span>{{ errorMessage }}</span>
      <button type="button" aria-label="Dismiss message" @click="errorMessage = ''">×</button>
    </div>
    <div
      ref="canvas"
      class="dashboard-canvas"
      :class="{
        'dashboard-canvas--editing': isEditing,
        'dashboard-canvas--empty': isEmpty || isLoading,
      }"
      @dragover.prevent
      @drop.prevent="dropOnCanvas"
    >
      <div v-if="isLoading" class="loading-state" role="status">Loading dashboard…</div>
      <div v-else-if="isEmpty" class="empty-state">
        <span class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="4" y="4" width="6" height="6" rx="1.5" />
            <rect x="14" y="4" width="6" height="6" rx="1.5" />
            <rect x="4" y="14" width="6" height="6" rx="1.5" />
            <rect x="14" y="14" width="6" height="6" rx="1.5" />
          </svg>
        </span>
        <h3>
          {{ isEditing ? 'Drop widgets to build your dashboard' : 'Custom Widgets Grid Area' }}
        </h3>
        <p>
          {{
            isEditing
              ? 'Choose a widget from the library or drag it here. Configure each widget before saving.'
              : 'Use the Edit button on the top right to customize grid layouts and add device widgets.'
          }}
        </p>
      </div>
      <GridLayout
        v-else
        :key="gridInstance"
        :layout="gridLayout"
        class="dashboard-widget-grid"
        :col-num="24"
        :row-height="56"
        :margin="[12, 12]"
        :is-draggable="isEditing && !isConfigOpen"
        :is-resizable="isEditing && !isConfigOpen"
        :is-bounded="false"
        :vertical-compact="false"
        :use-css-transforms="true"
        :prevent-collision="false"
        @layout-updated="syncGridLayout"
      >
        <GridItem
          v-for="(widget, index) in widgets"
          :key="widget.id"
          :i="widget.id"
          :x="widget.layout.x"
          :y="widget.layout.y"
          :w="widget.layout.width"
          :h="widget.layout.height"
          drag-ignore-from="button, input, select, textarea, a, .remove-widget"
          :class="{ 'grid-widget--editing': isEditing }"
          @resize="(_id, height, width) => updateWidgetSize(widget, height, width)"
          @move="markWidgetDragging"
          @moved="finishGridInteraction"
          @resized="finishGridResize"
        >
          <article
            class="dashboard-widget"
            :class="{ 'dashboard-widget--editing': isEditing }"
            :title="
              isEditing
                ? 'Click to configure · drag the title to move · resize from the corner'
                : undefined
            "
            @pointerdown="handleWidgetPointerDown"
            @click="handleWidgetClick(widget)"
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
                  @click.stop="removeWidget(widget)"
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path d="m5 5 10 10M15 5 5 15" />
                  </svg>
                </button>
              </div>
            </header>
            <div class="widget-body" @click.stop>
              <button
                v-if="widget.type === 'TOGGLE_BUTTON'"
                class="widget-action"
                :class="{ 'widget-action--on': Object.is(valueFor(widget), widget.target.onValue) }"
                type="button"
                :disabled="isEditing || !widget.target.deviceId || !widget.target.metricName"
                @click="toggleWidget(widget)"
              ></button>
              <button
                v-else-if="widget.type === 'SINGLE_PRESS_BUTTON'"
                class="widget-press-button"
                :class="{ 'is-pressing': pendingPresses.has(widget) }"
                type="button"
                :disabled="
                  isEditing ||
                  pendingPresses.has(widget) ||
                  !widget.target.deviceId ||
                  widget.target.actionPressValue === undefined ||
                  widget.target.actionPressValue === null ||
                  widget.target.actionPressValue === ''
                "
                @click="pressWidget(widget)"
              ></button>
              <button
                v-else-if="widget.type === 'SWITCH_BUTTON'"
                class="widget-switch"
                :class="{ 'widget-switch--on': isSwitchOn(widget) }"
                type="button"
                :disabled="isEditing || !widget.target.deviceId || !widget.target.metricName"
                :aria-pressed="isSwitchOn(widget)"
                @click="toggleWidget(widget)"
              >
                <span></span>{{ isSwitchOn(widget) ? 'On' : 'Off' }}
              </button>
              <div v-else-if="widget.type === 'SIGNAL_LED'" class="widget-signal">
                <span
                  :class="{
                    'widget-signal--on': Object.is(valueFor(widget), widget.target.ledOnValue),
                  }"
                ></span>
              </div>
              <div v-else-if="widget.type === 'TEXT_SWITCH'" class="widget-text-switch">
                <button
                  type="button"
                  :class="{ 'is-selected': Object.is(valueFor(widget), widget.target.leftValue) }"
                  :disabled="isEditing"
                  @click="toggleWidget(widget, widget.target.leftValue)"
                >
                  {{ widget.target.leftText || 'Left' }}
                </button>
                <button
                  type="button"
                  :class="{ 'is-selected': Object.is(valueFor(widget), widget.target.rightValue) }"
                  :disabled="isEditing"
                  @click="toggleWidget(widget, widget.target.rightValue)"
                >
                  {{ widget.target.rightText || 'Right' }}
                </button>
              </div>
              <div v-else-if="widget.type === 'VALUE_TABLE'" class="widget-reading">
                <span>{{ widget.target.metricName || 'Metric' }}</span>
                <strong>{{ formatValue(valueFor(widget)) }}</strong>
                <span class="reading-caption">{{ valueTimestampFor(widget) }}</span>
              </div>
              <form v-else class="widget-send" @submit.prevent="submitSendValue(widget)">
                <label :for="`widget-send-${index}`">Value to send</label>
                <div>
                  <input
                    :id="`widget-send-${index}`"
                    v-model="sendInputs[widgetKey(widget)]"
                    :placeholder="formatValue(widget.target.sendValue)"
                    :disabled="isEditing"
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
        </GridItem>
      </GridLayout>
    </div>

    <div v-if="isConfigOpen && selectedWidget" class="dialog-backdrop" @click.self="closeConfig">
      <section
        class="config-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="widget-config-title"
      >
        <header class="config-heading">
          <div>
            <span class="widget-number">WIDGET CONFIGURATION</span>
            <h2 id="widget-config-title">{{ widgetLabel(selectedWidget.type) }}</h2>
          </div>
          <button
            class="close-dialog"
            type="button"
            aria-label="Close configuration"
            @click="closeConfig"
          >
            ×
          </button>
        </header>
        <div class="config-fields">
          <label>Widget name<input v-model="selectedWidget.name" maxlength="80" /></label>
          <div class="device-field">
            Device ID
            <span class="device-picker">
              <input
                v-model="selectedWidget.target.deviceId"
                aria-label="Device ID"
                placeholder="Enter a device ID"
                autocomplete="off"
              />
              <div
                class="custom-select-wrapper"
                @click.stop="activeDropdown = activeDropdown === 'device' ? null : 'device'"
              >
                <div
                  class="custom-select-trigger"
                  :class="{ 'is-open': activeDropdown === 'device' }"
                >
                  {{
                    devices.find((d) => d.id === selectedWidget!.target.deviceId)?.name ||
                    'Quick pick device'
                  }}
                </div>

                <div v-if="activeDropdown === 'device'" class="custom-select-options">
                  <div
                    class="custom-select-option"
                    @click.stop="
                      () => {
                        selectedWidget!.target.deviceId = ''
                        activeDropdown = null
                      }
                    "
                  >
                    Quick pick device
                  </div>
                  <div
                    v-for="device in devices"
                    :key="device.id"
                    class="custom-select-option"
                    :class="{ 'is-selected': selectedWidget.target.deviceId === device.id }"
                    @click.stop="
                      () => {
                        selectedWidget!.target.deviceId = device.id
                        activeDropdown = null
                      }
                    "
                  >
                    {{ device.name }} ({{ device.id }})
                  </div>
                </div>
              </div>
            </span>
            <small>Type an ID or select a device to fill it in.</small>
          </div>
          <label
            >Scope
            <div
              class="custom-select-wrapper"
              @click.stop="activeDropdown = activeDropdown === 'scope' ? null : 'scope'"
            >
              <div class="custom-select-trigger" :class="{ 'is-open': activeDropdown === 'scope' }">
                {{
                  scopeLabel(
                    normalizeScope(selectedWidget.target.scope) ||
                      defaultScope(selectedWidget.type),
                  )
                }}
              </div>

              <div v-if="activeDropdown === 'scope'" class="custom-select-options">
                <div
                  v-for="scope in scopesForWidget(selectedWidget.type)"
                  :key="scope"
                  class="custom-select-option"
                  :class="{ 'is-selected': normalizeScope(selectedWidget.target.scope) === scope }"
                  @click.stop="
                    () => {
                      setTargetScope(scope)
                      activeDropdown = null
                    }
                  "
                >
                  {{ scopeLabel(scope) }}
                </div>
              </div>
            </div>
          </label>
          <label
            v-if="
              selectedWidget.type !== 'SINGLE_PRESS_BUTTON' ||
              normalizeScope(selectedWidget.target.scope) !== 'RPC'
            "
            >Metric name<input
              v-model="selectedWidget.target.metricName"
              placeholder="e.g. temperature"
          /></label>
          <template
            v-if="
              selectedWidget.type === 'TOGGLE_BUTTON' || selectedWidget.type === 'SWITCH_BUTTON'
            "
          >
            <label
              >On value<input
                :value="targetInput(selectedWidget, 'onValue')"
                @input="updateTargetValue('onValue', $event)"
            /></label>
            <label
              >Off value<input
                :value="targetInput(selectedWidget, 'offValue')"
                @input="updateTargetValue('offValue', $event)"
            /></label>
          </template>
          <label v-if="selectedWidget.type === 'SIGNAL_LED'"
            >LED on value<input
              :value="targetInput(selectedWidget, 'ledOnValue')"
              @input="updateTargetValue('ledOnValue', $event)"
          /></label>
          <template v-if="selectedWidget.type === 'TEXT_SWITCH'">
            <label>Left label<input v-model="selectedWidget.target.leftText" /></label>
            <label
              >Left value<input
                :value="targetInput(selectedWidget, 'leftValue')"
                @input="updateTargetValue('leftValue', $event)"
            /></label>
            <label>Right label<input v-model="selectedWidget.target.rightText" /></label>
            <label
              >Right value<input
                :value="targetInput(selectedWidget, 'rightValue')"
                @input="updateTargetValue('rightValue', $event)"
            /></label>
          </template>
          <label v-if="selectedWidget.type === 'SINGLE_PRESS_BUTTON'"
            >Action value<input
              :value="targetInput(selectedWidget, 'actionPressValue')"
              @input="updateTargetValue('actionPressValue', $event)"
          /></label>
          <label v-if="selectedWidget.type === 'SEND_VALUE'"
            >Default value<input
              :value="targetInput(selectedWidget, 'sendValue')"
              @input="updateTargetValue('sendValue', $event)"
          /></label>
          <p v-if="selectedWidget.type === 'SINGLE_PRESS_BUTTON'" class="config-note">
            In view mode, this sends the configured action value to the selected device and scope.
            Client attributes are read-only.
          </p>
          <p v-else-if="selectedWidget.target.scope === 'CLIENT_ATTRIBUTE'" class="config-note">
            Client attributes are read-only. Choose Server or Shared Attribute for widgets that send
            values.
          </p>
        </div>
        <footer class="config-actions">
          <button class="button" type="button" @click="closeConfig">Done</button>
        </footer>
      </section>
    </div>
  </section>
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
    border-color 0.15s,
    box-shadow 0.15s,
    transform 0.15s;
}
.palette-card:hover {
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
  width: 54px;
  min-width: 54px;
  height: 42px;
  align-items: center;
  justify-content: center;
}
.preview-toggle {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #059669;
}
.preview-press {
  width: 28px;
  height: 28px;
  border: 5px solid #d5d9de;
  border-radius: 50%;
  background: #059669;
}
.preview-switch {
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
.preview-switch i {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
}
.preview-led {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 0 4px #d1fae5;
}
.preview-text-switch {
  display: flex;
  overflow: hidden;
  border: 1px solid #d5dbe5;
  border-radius: 5px;
  color: #059669;
  font-size: 9px;
  font-weight: 700;
}
.preview-text-switch i {
  padding: 6px 5px;
  font-style: normal;
}
.preview-text-switch i:last-child {
  background: #10b981;
  color: #fff;
}
.preview-value-table {
  display: grid;
  width: 48px;
  height: 36px;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  overflow: hidden;
  border: 1px solid #a7f3d0;
  border-radius: 5px;
  background: #f0fdf8;
}
.preview-value-table i,
.preview-value-table b {
  display: block;
  margin: 4px;
  border-radius: 2px;
  background: #a7f3d0;
}
.preview-value-table i:nth-child(2) {
  background: #d1fae5;
}
.preview-value-table b {
  grid-column: 1 / -1;
  margin-top: 0;
  background: #34d399;
}
.preview-send-value {
  display: flex;
  width: 52px;
  height: 25px;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border: 1px solid #bae6fd;
  border-radius: 5px;
  background: #fff;
}
.preview-send-value i {
  height: 100%;
  flex: 1;
  border: 1px solid #dbeafe;
  border-radius: 3px;
  background: #f8fafc;
}
.preview-send-value b {
  width: 13px;
  height: 100%;
  border-radius: 3px;
  background: #06b6d4;
}
.dashboard-page {
  display: flex;
  min-height: calc(100vh - 88px);
  flex-direction: column;
}
.dashboard-overview {
  display: flex;
  min-height: 100px;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 20px 18px 22px;
  background: #f7f8ff;
}
.dashboard-overview h2 {
  margin: 0 0 3px;
  color: #171d31;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.5px;
}
.dashboard-overview p {
  margin: 0;
  color: #71809c;
  font-size: 12px;
}
.dashboard-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 10px;
}
.button {
  display: inline-flex;
  min-width: 88px;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #fff;
  color: #475569;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);
}
.button:hover:not(:disabled) {
  border-color: #c7c9ed;
  color: #4f46c7;
}
.button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.button--primary {
  border-color: #4f46e5;
  background: #4f46e5;
  color: #fff;
}
.button--primary:hover:not(:disabled) {
  border-color: #4338ca;
  background: #4338ca;
  color: #fff;
}
.button--muted {
  color: #94a3b8;
}
.button--cancel {
  border-color: #f0d7d5;
  color: #b42318;
}
.button--cancel:hover:not(:disabled) {
  border-color: #e7aaa5;
  background: #fff7f6;
  color: #b42318;
}
.save-notice {
  max-width: 230px;
  color: #13865e;
  font-size: 11px;
}
.dashboard-canvas {
  position: relative;
  display: flex;
  min-height: 420px;
  flex: 1;
  padding: 30px 22px;
  background: #fff;
}
.dashboard-canvas--editing {
  outline: 2px dashed transparent;
  outline-offset: -10px;
  transition: outline-color 0.15s;
}
.dashboard-canvas--editing:focus-within,
.dashboard-canvas--editing:hover {
  outline-color: #e4e3fa;
}
.dashboard-canvas--empty {
  align-items: center;
  justify-content: center;
}
.dashboard-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  padding: 10px 24px;
  background: #fff3f1;
  color: #b42318;
  font-size: 12px;
}
.dashboard-alert button {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 20px;
}
.loading-state {
  color: #71809c;
  font-size: 13px;
}
.empty-state {
  display: flex;
  width: min(100%, 390px);
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.empty-icon {
  display: grid;
  width: 48px;
  height: 48px;
  margin-bottom: 9px;
  place-items: center;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #f8fafc;
}
.empty-icon svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: #94a3b8;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.empty-state h3 {
  max-width: 250px;
  margin: 0 0 7px;
  color: #253047;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.45;
}
.empty-state p {
  max-width: 390px;
  margin: 0;
  color: #71809c;
  font-size: 12px;
  line-height: 1.5;
}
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
.widget-number {
  color: #9299a8;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.65px;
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
.widget-type {
  color: #9aa2b1;
  font-size: 9px;
  white-space: nowrap;
}
.remove-widget,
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
  border-radius: 50%; /* Hình tròn */
  border: none;

  /* Màu xanh mặc định */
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

/* Trạng thái khi đang gửi API (pendingPresses) hoặc đang ấn giữ -> Màu đỏ, lún xuống */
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
  width: min(100%, 320px);
  display: grid;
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
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(24 31 48 / 38%);
}
.config-dialog {
  width: min(100%, 560px);
  max-height: min(90vh, 760px);
  overflow: visible;
  border: 1px solid #e9eaf0;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(16 24 40 / 22%);
}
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
.close-dialog {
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
  grid-column: 1/-1;
}
.config-fields input,
.config-fields select {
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
.config-fields select {
  appearance: none; /* Ẩn mũi tên mặc định */
  -webkit-appearance: none;
  -moz-appearance: none;
  width: 100%;
  min-width: 0;
  height: 38px;
  padding: 0 32px 0 12px; /* Chừa khoảng trống bên phải cho mũi tên */
  border: 1px solid #dce1ea;
  border-radius: 9px;
  background-color: #fff;
  color: #344054;
  font-size: 12px;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;

  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3E%3Cpath stroke='%23667085' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m6 8 4 4 4-4'/%3E%3C/svg%3E");
  background-position: right 10px center;
  background-repeat: no-repeat;
  background-size: 16px;
}
.config-fields input:hover,
.config-fields select:hover:not(:disabled) {
  border-color: #b7bfd0;
}
.config-fields input:focus,
.config-fields select:focus {
  border-color: #7772e8;
  outline: 0;
  box-shadow: 0 0 0 3px rgb(81 71 217 / 14%);
}
.config-fields select:disabled {
  background-color: #f8f9fc;
  color: #98a2b3;
  cursor: not-allowed;
}
/* Custom Select Wrapper */
.custom-select-wrapper {
  position: relative;
  width: 100%;
  cursor: pointer;
  user-select: none;
}

.custom-select-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border: 1px solid #dce1ea;
  border-radius: 9px;
  background-color: #fff;
  color: #344054;
  font-size: 12px;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.custom-select-trigger::after {
  content: '';
  width: 16px;
  height: 16px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3E%3Cpath stroke='%23667085' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m6 8 4 4 4-4'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: center;
  transition: transform 0.15s ease;
}

.custom-select-trigger.is-open::after {
  transform: rotate(180deg);
}

.custom-select-wrapper:hover .custom-select-trigger {
  border-color: #b7bfd0;
}

.custom-select-trigger.is-open {
  border-color: #7772e8;
  box-shadow: 0 0 0 3px rgb(81 71 217 / 14%);
}

/* Options List */
.custom-select-options {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 50;
  width: 100%;
  max-height: 220px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid #e9eaf0;
  border-radius: 9px;
  background-color: #fff;
  box-shadow: 0 10px 25px rgb(16 24 40 / 10%);
}

.custom-select-option {
  padding: 8px 10px;
  border-radius: 6px;
  color: #344054;
  font-size: 12px;
  transition: background-color 0.1s;
}

.custom-select-option:hover {
  background-color: #f4f5f8;
}

.custom-select-option.is-selected {
  background-color: #f0effb;
  color: #5147d9;
  font-weight: 600;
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
  background: #5147d9;
  color: #fff;
  border-color: #5147d9;
}
.config-actions .button:hover:not(:disabled) {
  background: #4338ca;
  border-color: #4338ca;
  color: #fff;
}
.remove-widget:focus-visible,
.button:focus-visible {
  outline: 3px solid rgb(79 70 199 / 24%);
  outline-offset: 2px;
}
@media (max-width: 980px) {
  .dashboard-actions {
    gap: 6px;
  }
  .dashboard-actions .button {
    min-width: 70px;
    padding: 0 8px;
  }
  .dashboard-overview {
    align-items: flex-start;
    flex-direction: column;
  }
  .save-notice {
    max-width: none;
  }
}
@media (max-width: 760px) {
  .widget-library {
    width: 72px;
  }
  .library-brand {
    justify-content: center;
    padding: 0;
  }
  .library-brand > span:last-child,
  .library-content h2,
  .library-hint,
  .palette-label {
    display: none;
  }
  .library-content {
    padding: 18px 8px;
  }
  .widget-palette {
    gap: 8px;
  }
  .palette-card {
    min-height: 46px;
    justify-content: center;
    padding: 5px;
  }
  .palette-preview {
    width: 48px;
    min-width: 48px;
  }
  .preview-value-table {
    width: 38px;
    height: 30px;
  }
  .preview-send-value {
    width: 40px;
    height: 22px;
  }
}
@media (max-width: 620px) {
  .dashboard-overview {
    padding: 18px;
  }
  .dashboard-overview h2 {
    font-size: 21px;
  }
  .dashboard-actions {
    flex-wrap: wrap;
  }
  .dashboard-canvas {
    padding: 20px 14px;
    overflow-x: auto;
  }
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

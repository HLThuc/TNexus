export type WidgetType =
  | 'TOGGLE_BUTTON'
  | 'SINGLE_PRESS_BUTTON'
  | 'SWITCH_BUTTON'
  | 'SIGNAL_LED'
  | 'TEXT_SWITCH'
  | 'VALUE_TABLE'
  | 'SEND_VALUE'

export type WidgetScope =
  'TELEMETRY' | 'CLIENT_ATTRIBUTE' | 'SERVER_ATTRIBUTE' | 'SHARED_ATTRIBUTE' | 'RPC'

export type WidgetLayout = { x: number; y: number; width: number; height: number }

export type WidgetTarget = {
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

export type DashboardWidget = {
  id: string
  type: WidgetType
  name: string
  layout: WidgetLayout
  target: WidgetTarget
}

export type DashboardWidgetConfig = Omit<DashboardWidget, 'id'>

export type DashboardConfig = {
  id?: string
  userId?: string
  user?: { id: string; email?: string; name?: string; role?: string } | null
  name?: string
  isCustom?: boolean
  isDefault?: boolean
  presetConfig?: DashboardWidgetConfig[] | null
  customHtml?: string | null
}

export type DashboardSummary = {
  id: string
  userId: string
  name: string
  isDefault: boolean
}

export type DashboardCursorPagination = {
  limit?: number
  lastId?: string
  hasNextPage?: boolean
}

export type GridLayoutItem = { i: string; x: number; y: number; w: number; h: number }
export type DeviceOption = { id: string; name: string }
export type WidgetDefinition = {
  type: WidgetType
  label: string
  description: string
  width: number
}
export type LiveValue = { value: unknown; timestamp?: number | string }
export type LiveValueUpdate = LiveValue & { deviceId: string; metricName: string }

export const WIDGET_LIBRARY: WidgetDefinition[] = [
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

export const SCOPE_OPTIONS: WidgetScope[] = [
  'TELEMETRY',
  'CLIENT_ATTRIBUTE',
  'SERVER_ATTRIBUTE',
  'SHARED_ATTRIBUTE',
  'RPC',
]

export function normalizeScope(scope?: string): WidgetScope | undefined {
  if (!scope) return undefined
  const normalized = scope.toUpperCase().replace('TELEMTRY', 'TELEMETRY')
  return SCOPE_OPTIONS.find((option) => option === normalized)
}

export function widgetKey(widget: DashboardWidget): string {
  return `${widget.target.deviceId || ''}/${normalizeScope(widget.target.scope) || ''}/${widget.target.metricName || ''}`
}

export function liveValueKey(deviceId: string, metricName: string): string {
  return JSON.stringify([deviceId, metricName])
}

export function attributeApiScope(scope?: string): 'CLIENT' | 'SERVER' | 'SHARED' | null {
  const normalized = normalizeScope(scope)
  if (normalized === 'CLIENT_ATTRIBUTE') return 'CLIENT'
  if (normalized === 'SERVER_ATTRIBUTE') return 'SERVER'
  if (normalized === 'SHARED_ATTRIBUTE') return 'SHARED'
  return null
}

export function widgetLabel(type: WidgetType): string {
  return WIDGET_LIBRARY.find((item) => item.type === type)?.label ?? type
}

export function scopeLabel(scope: WidgetScope): string {
  if (scope === 'RPC') return 'RPC'
  return scope
    .split('_')
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ')
}

export function defaultScope(type: WidgetType): WidgetScope {
  if (type === 'SIGNAL_LED' || type === 'VALUE_TABLE') return 'TELEMETRY'
  if (type === 'SINGLE_PRESS_BUTTON') return 'RPC'
  return 'SHARED_ATTRIBUTE'
}

export function scopesForWidget(type: WidgetType): WidgetScope[] {
  if (type === 'SINGLE_PRESS_BUTTON') {
    return ['CLIENT_ATTRIBUTE', 'SERVER_ATTRIBUTE', 'SHARED_ATTRIBUTE', 'TELEMETRY', 'RPC']
  }
  if (type === 'SIGNAL_LED' || type === 'VALUE_TABLE') {
    return ['TELEMETRY', 'CLIENT_ATTRIBUTE', 'SERVER_ATTRIBUTE', 'SHARED_ATTRIBUTE']
  }
  return ['CLIENT_ATTRIBUTE', 'SERVER_ATTRIBUTE', 'SHARED_ATTRIBUTE']
}

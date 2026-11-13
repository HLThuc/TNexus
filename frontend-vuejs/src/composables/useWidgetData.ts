import { apiRequest, unwrapData } from '@/services/api'
import {
  attributeApiScope,
  normalizeScope,
  widgetKey,
  type DashboardWidget,
  type LiveValue,
} from '@/types/dashboard'
import { ref, type Ref } from 'vue'

export function useWidgetData(
  widgets: Ref<DashboardWidget[]>,
  currentValues: Ref<Record<string, LiveValue>>,
  isEditing: Ref<boolean>,
  errorMessage: Ref<string>,
  statusMessage: Ref<string>,
) {
  const sendInputs = ref<Record<string, string>>({})
  const pendingPresses = ref(new Set<DashboardWidget>())

  function valueFor(widget: DashboardWidget): unknown {
    return currentValues.value[widgetKey(widget)]?.value
  }

  async function writeAttribute(widget: DashboardWidget, value: unknown): Promise<void> {
    const { deviceId, metricName, scope } = widget.target
    const apiScope = attributeApiScope(scope)
    if (!deviceId || !metricName || !apiScope) {
      errorMessage.value =
        'Configure a device, attribute scope, and metric before using this widget.'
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
          body: JSON.stringify({ timeout: 5, persistent: false, data: actionPressValue }),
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

  return {
    sendInputs,
    pendingPresses,
    valueFor,
    writeAttribute,
    toggleWidget,
    pressWidget,
    submitSendValue,
    loadWidgetValues,
  }
}

import type { CustomLiveValue } from '@/composables/useWebSocket'
import { apiRequest } from '@/services/api'
import { attributeApiScope, normalizeScope } from '@/types/dashboard'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export type CustomDashboardSubscribe = (
  deviceId: string,
  scope: string,
  metricName: string,
  callback: (update: CustomLiveValue) => void,
) => () => void

type CustomFrameMessage = {
  __tnexusDashboard?: unknown
  type?: unknown
  id?: unknown
  endpoint?: unknown
  options?: unknown
  deviceId?: unknown
  scope?: unknown
  metricName?: unknown
  value?: unknown
}

type PendingApiRequest = {
  resolve: (value: unknown) => void
  reject: (reason: Error) => void
  timeoutId: number
}

const API_ORIGIN = 'https://tnexus.invalid'
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function normalizedScope(scope: string): string {
  return normalizeScope(scope.replaceAll('-', '_')) ?? scope.toUpperCase()
}

function subscriptionKey(deviceId: string, scope: string, metricName: string): string {
  return JSON.stringify([deviceId, normalizedScope(scope), metricName])
}

function buildSdkScript(): string {
  return `(() => {
  const callbacks = new Map();
  const pending = new Map();
  let requestId = 0;
  const keyOf = (deviceId, scope, metricName) => JSON.stringify([String(deviceId), String(scope).toUpperCase().replaceAll('-', '_'), String(metricName)]);
  window.on = (deviceId, scope, metricName, callback) => {
    if (typeof callback !== 'function') throw new TypeError('on() requires a callback');
    const key = keyOf(deviceId, scope, metricName);
    const listeners = callbacks.get(key) || [];
    listeners.push(callback);
    callbacks.set(key, listeners);
    window.parent.postMessage({ __tnexusDashboard: true, type: 'SUBSCRIBE', deviceId, scope, metricName }, '*');
    return () => {
      const current = callbacks.get(key) || [];
      const next = current.filter((listener) => listener !== callback);
      if (next.length) callbacks.set(key, next);
      else {
        callbacks.delete(key);
        window.parent.postMessage({ __tnexusDashboard: true, type: 'UNSUBSCRIBE', deviceId, scope, metricName }, '*');
      }
    };
  };
  window.api = (endpoint, options = {}) => new Promise((resolve, reject) => {
    const id = String(++requestId);
    const timeoutId = window.setTimeout(() => {
      const request = pending.get(id);
      if (request) { pending.delete(id); request.reject(new Error('API request timed out')); }
    }, 30000);
    pending.set(id, { resolve, reject, timeoutId });
    window.parent.postMessage({ __tnexusDashboard: true, type: 'API_REQUEST', id, endpoint, options }, '*');
  });
  const requestData = (type, deviceId, scope, metricName, value) => new Promise((resolve, reject) => {
    const id = String(++requestId);
    const timeoutId = window.setTimeout(() => {
      const request = pending.get(id);
      if (request) { pending.delete(id); request.reject(new Error('Data request timed out')); }
    }, 30000);
    pending.set(id, { resolve, reject, timeoutId });
    window.parent.postMessage({ __tnexusDashboard: true, type, id, deviceId, scope, metricName, value }, '*');
  });
  window.getData = (deviceId, scope, metricName) => requestData('DATA_GET', deviceId, scope, metricName);
  window.setData = (deviceId, scope, metricName, value) => requestData('DATA_SET', deviceId, scope, metricName, value);
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || !event.data || event.data.__tnexusDashboard !== true) return;
    const message = event.data;
    if (message.type === 'WS_EVENT') {
      const update = message.data;
      const listeners = callbacks.get(keyOf(update.deviceId, update.scope, update.metricName)) || [];
      listeners.slice().forEach((callback) => callback(update));
    }
    if (message.type === 'API_RESULT') {
      const id = String(message.id);
      const request = pending.get(id);
      if (!request) return;
      pending.delete(id);
      window.clearTimeout(request.timeoutId);
      if (message.error) request.reject(new Error(message.error));
      else request.resolve(message.data);
    }
  });
})();`
}

export function useCustomDashboard(subscribeCustom: CustomDashboardSubscribe) {
  const customHtml = ref('')
  const customFrame = ref<HTMLIFrameElement | null>(null)
  const customUnsubscribers = new Map<string, () => void>()
  const customPreviewSrcdoc = computed(() => {
    const closeScript = '<' + '/script>'
    const policy =
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'"
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${policy}"></head><body><script>${buildSdkScript()}${closeScript}${customHtml.value}</body></html>`
  })

  function sendToCustomFrame(
    message: Record<string, unknown>,
    targetWindow: Window | null = customFrame.value?.contentWindow ?? null,
  ): void {
    targetWindow?.postMessage({ __tnexusDashboard: true, ...message }, '*')
  }

  function clearCustomSubscriptions(): void {
    for (const unsubscribe of customUnsubscribers.values()) unsubscribe()
    customUnsubscribers.clear()
  }

  async function handleApiRequest(
    message: CustomFrameMessage,
    sourceWindow: Window,
  ): Promise<void> {
    const id = String(message.id ?? '')
    const endpoint = typeof message.endpoint === 'string' ? message.endpoint : ''
    const options = asRecord(message.options) ?? {}
    const method = String(options.method ?? 'GET').toUpperCase()
    let parsedEndpoint: URL | null = null

    try {
      parsedEndpoint = new URL(endpoint, API_ORIGIN)
    } catch {
      // Invalid URLs are rejected below.
    }

    if (
      !id ||
      !endpoint.startsWith('/api/v1/') ||
      !parsedEndpoint ||
      parsedEndpoint.origin !== API_ORIGIN ||
      !parsedEndpoint.pathname.startsWith('/api/v1/') ||
      !ALLOWED_METHODS.has(method)
    ) {
      sendToCustomFrame(
        { type: 'API_RESULT', id, error: 'Invalid dashboard API request.' },
        sourceWindow,
      )
      return
    }

    try {
      const body = options.body
      const path = `${parsedEndpoint.pathname.slice('/api/v1'.length)}${parsedEndpoint.search}`
      const response = await apiRequest<unknown>(path, {
        method,
        ...(body === undefined || method === 'GET'
          ? {}
          : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
        headers: { Accept: 'application/json' },
      })
      if (customFrame.value?.contentWindow === sourceWindow) {
        sendToCustomFrame({ type: 'API_RESULT', id, data: response }, sourceWindow)
      }
    } catch (error) {
      if (customFrame.value?.contentWindow === sourceWindow) {
        sendToCustomFrame(
          {
            type: 'API_RESULT',
            id,
            error: error instanceof Error ? error.message : 'Dashboard API request failed.',
          },
          sourceWindow,
        )
      }
    }
  }

  async function handleDataRequest(
    message: CustomFrameMessage,
    sourceWindow: Window,
  ): Promise<void> {
    const id = String(message.id ?? '')
    const deviceId = typeof message.deviceId === 'string' ? message.deviceId.trim() : ''
    const metricName = typeof message.metricName === 'string' ? message.metricName.trim() : ''
    const scope = typeof message.scope === 'string' ? normalizeScope(message.scope) : undefined

    try {
      if (!id || !deviceId || !metricName || !scope || scope === 'RPC') {
        throw new Error('Provide a device, metric, and a telemetry or attribute scope.')
      }

      const encodedDeviceId = encodeURIComponent(deviceId)
      const encodedMetricName = encodeURIComponent(metricName)
      const attributeScope = attributeApiScope(scope)
      if (message.type === 'DATA_GET') {
        const path =
          scope === 'TELEMETRY'
            ? `/telemetry/devices/${encodedDeviceId}/latest?metricName=${encodedMetricName}`
            : `/attributes/${attributeScope}/devices/${encodedDeviceId}?metricName=${encodedMetricName}`
        const response = await apiRequest<Record<string, unknown>>(path)
        const entry = response.data?.[metricName]
        const value =
          entry !== null && typeof entry === 'object' && 'value' in entry
            ? (entry as { value: unknown }).value
            : undefined
        if (customFrame.value?.contentWindow === sourceWindow) {
          sendToCustomFrame({ type: 'API_RESULT', id, data: value }, sourceWindow)
        }
        return
      }

      if (message.type !== 'DATA_SET') throw new Error('Unsupported data operation.')
      if (scope !== 'TELEMETRY' && attributeScope === 'CLIENT') {
        throw new Error('Client attributes are read-only. Choose Server or Shared Attribute.')
      }
      const path =
        scope === 'TELEMETRY'
          ? `/telemetry/devices/${encodedDeviceId}`
          : `/attributes/${attributeScope}/devices/${encodedDeviceId}`
      await apiRequest(path, {
        method: 'POST',
        body: JSON.stringify({ data: { [metricName]: message.value } }),
      })
      if (customFrame.value?.contentWindow === sourceWindow) {
        sendToCustomFrame({ type: 'API_RESULT', id, data: { success: true } }, sourceWindow)
      }
    } catch (error) {
      if (customFrame.value?.contentWindow === sourceWindow) {
        sendToCustomFrame(
          {
            type: 'API_RESULT',
            id,
            error: error instanceof Error ? error.message : 'Dashboard data request failed.',
          },
          sourceWindow,
        )
      }
    }
  }

  function handleCustomFrameMessage(event: MessageEvent<unknown>): void {
    const sourceWindow = customFrame.value?.contentWindow
    if (!sourceWindow || event.source !== sourceWindow) return
    const message = asRecord(event.data) as CustomFrameMessage | null
    if (!message || message.__tnexusDashboard !== true || typeof message.type !== 'string') return

    const deviceId = String(message.deviceId ?? '')
    const scope = String(message.scope ?? '')
    const metricName = String(message.metricName ?? '')
    if (message.type === 'SUBSCRIBE' && deviceId && scope && metricName) {
      const key = subscriptionKey(deviceId, scope, metricName)
      if (customUnsubscribers.has(key)) return
      const unsubscribe = subscribeCustom(deviceId, scope, metricName, (data) => {
        if (customFrame.value?.contentWindow === sourceWindow) {
          sendToCustomFrame({ type: 'WS_EVENT', data }, sourceWindow)
        }
      })
      customUnsubscribers.set(key, unsubscribe)
      return
    }
    if (message.type === 'UNSUBSCRIBE' && deviceId && scope && metricName) {
      const key = subscriptionKey(deviceId, scope, metricName)
      customUnsubscribers.get(key)?.()
      customUnsubscribers.delete(key)
      return
    }
    if (message.type === 'API_REQUEST') void handleApiRequest(message, sourceWindow)
    if (message.type === 'DATA_GET' || message.type === 'DATA_SET') {
      void handleDataRequest(message, sourceWindow)
    }
  }

  onMounted(() => window.addEventListener('message', handleCustomFrameMessage))
  onBeforeUnmount(() => {
    window.removeEventListener('message', handleCustomFrameMessage)
    clearCustomSubscriptions()
  })
  watch(customHtml, clearCustomSubscriptions)

  return {
    customHtml,
    customFrame,
    customPreviewSrcdoc,
    clearCustomSubscriptions,
  }
}

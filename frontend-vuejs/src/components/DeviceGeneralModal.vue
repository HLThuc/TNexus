<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { apiRequest } from '@/services/api'

type DeviceDetails = {
  id: string
  name: string
  status: string
  token: string
  userId: string
}
type Profile = { id: string; name?: string; email?: string; role?: string; status?: string }
type DeviceAttribute = {
  key: string
  value: unknown
  createdAt?: string | number
  updatedAt?: string | number
}
type TelemetryPoint = {
  metricName: string
  value: unknown
  timestamp?: string | number
}
type AttributeScope = 'CLIENT' | 'SERVER' | 'SHARED'

const props = defineProps<{ deviceId: string }>()
const emit = defineEmits<{
  close: []
  saved: [device: Pick<DeviceDetails, 'id' | 'name' | 'status'>]
}>()

const device = ref<DeviceDetails | null>(null)
const currentOwner = ref<Profile | null>(null)
const ownerUsers = ref<Profile[]>([])
const selectedOwnerId = ref('')
const deviceName = ref('')
const isLoading = ref(true)
const isSaving = ref(false)
const isLoadingUsers = ref(false)
const usersLoaded = ref(false)
const isOwnerDropdownOpen = ref(false)
const ownerSearch = ref('')
const isEditingName = ref(false)
const errorMessage = ref('')
const feedback = ref('')
const statusMessage = ref('')
const activeTab = ref<'general' | 'attributes' | 'telemetry'>('general')
const attributeScope = ref<AttributeScope>('CLIENT')
const attributes = ref<DeviceAttribute[]>([])
const isLoadingAttributes = ref(false)
const isSavingAttribute = ref(false)
const attributeError = ref('')
const attributeNotice = ref('')
const attributeFilter = ref('')
const attributePage = ref(1)
const attributePageSize = 4
const attributeDialogMode = ref<'create' | 'edit' | null>(null)
const attributeEditingKey = ref('')
const attributeKeyInput = ref('')
const attributeValueInput = ref('')
const telemetryPoints = ref<TelemetryPoint[]>([])
const isLoadingTelemetry = ref(false)
const telemetryError = ref('')
const telemetryNotice = ref('')
const telemetryFilter = ref('')
const telemetryPage = ref(1)
const telemetryPageSize = 4
const historyPoint = ref<TelemetryPoint | null>(null)
const historyPoints = ref<TelemetryPoint[]>([])
const isLoadingHistory = ref(false)
const historyError = ref('')
const historyStartDate = ref('')
const historyEndDate = ref('')
const dialogElement = ref<HTMLElement | null>(null)
const ownerControlElement = ref<HTMLElement | null>(null)
const hasChanges = computed(
  () =>
    deviceName.value.trim() !== (device.value?.name || '') ||
    selectedOwnerId.value !== (device.value?.userId || ''),
)
const isOnline = computed(() => device.value?.status.toLowerCase() === 'online')
const selectedOwner = computed(
  () =>
    ownerUsers.value.find((user) => user.id === selectedOwnerId.value) ||
    (currentOwner.value?.id === selectedOwnerId.value ? currentOwner.value : null),
)
const ownerName = computed(() => {
  if (!device.value) return 'Loading owner…'
  return selectedOwner.value?.name || `User ${selectedOwnerId.value || device.value.userId}`
})
const ownerEmail = computed(() => selectedOwner.value?.email || 'Owner account')
const filteredOwnerUsers = computed(() => {
  const search = ownerSearch.value.trim().toLowerCase()
  if (!search) return ownerUsers.value
  return ownerUsers.value.filter((user) =>
    `${user.name || ''} ${user.email || ''} ${user.role || ''}`.toLowerCase().includes(search),
  )
})
const filteredAttributes = computed(() => {
  const search = attributeFilter.value.trim().toLowerCase()
  return attributes.value.filter((attribute) => {
    if (!search) return true
    return `${attribute.key} ${formatAttributeValue(attribute.value)}`
      .toLowerCase()
      .includes(search)
  })
})
const visibleAttributes = computed(() => {
  const start = (attributePage.value - 1) * attributePageSize
  return filteredAttributes.value.slice(start, start + attributePageSize)
})
const attributeTotalPages = computed(() =>
  Math.max(1, Math.ceil(filteredAttributes.value.length / attributePageSize)),
)
const attributePageNumbers = computed(() => {
  const start = Math.max(1, Math.min(attributePage.value - 1, attributeTotalPages.value - 2))
  return Array.from({ length: Math.min(attributeTotalPages.value, 3) }, (_, index) => start + index)
})
const attributeRangeStart = computed(() =>
  filteredAttributes.value.length ? (attributePage.value - 1) * attributePageSize + 1 : 0,
)
const attributeRangeEnd = computed(() =>
  Math.min(attributePage.value * attributePageSize, filteredAttributes.value.length),
)
const filteredTelemetry = computed(() => {
  const search = telemetryFilter.value.trim().toLowerCase()
  return telemetryPoints.value.filter((point) => {
    if (!search) return true
    return `${point.metricName} ${formatAttributeValue(point.value)}`.toLowerCase().includes(search)
  })
})
const visibleTelemetry = computed(() => {
  const start = (telemetryPage.value - 1) * telemetryPageSize
  return filteredTelemetry.value.slice(start, start + telemetryPageSize)
})
const telemetryTotalPages = computed(() =>
  Math.max(1, Math.ceil(filteredTelemetry.value.length / telemetryPageSize)),
)
const telemetryPageNumbers = computed(() => {
  const start = Math.max(1, Math.min(telemetryPage.value - 1, telemetryTotalPages.value - 2))
  return Array.from({ length: Math.min(telemetryTotalPages.value, 3) }, (_, index) => start + index)
})
const telemetryRangeStart = computed(() =>
  filteredTelemetry.value.length ? (telemetryPage.value - 1) * telemetryPageSize + 1 : 0,
)
const telemetryRangeEnd = computed(() =>
  Math.min(telemetryPage.value * telemetryPageSize, filteredTelemetry.value.length),
)

function formatAttributeValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function formatAttributeDate(value?: string | number): string {
  if (value === undefined || value === null || value === '') return '—'
  const numericValue = typeof value === 'number' || /^\d+$/.test(value) ? Number(value) : null
  const timestamp =
    numericValue === null
      ? Date.parse(String(value))
      : numericValue < 1e12
        ? numericValue * 1000
        : numericValue
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return String(value)
  const parts = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ]
  const time = [
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0'),
  ]
  return `${parts.join('-')} ${time.join(':')}`
}

function normalizeAttributes(payload: unknown): DeviceAttribute[] {
  if (Array.isArray(payload)) {
    return payload.flatMap((item): DeviceAttribute[] => {
      if (!item || typeof item !== 'object') return []
      const record = item as Record<string, unknown>
      const key = record.key ?? record.name ?? record.attributeName
      if (typeof key !== 'string') return []
      return [
        {
          key,
          value: record.value,
          createdAt: (record.createdAt ?? record.createTime) as string | number | undefined,
          updatedAt: (record.updatedAt ?? record.lastUpdate ?? record.updateTime) as
            | string
            | number
            | undefined,
        },
      ]
    })
  }

  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>
  if (
    Array.isArray(record.attributes) ||
    (record.attributes && typeof record.attributes === 'object')
  ) {
    return normalizeAttributes(record.attributes)
  }
  if (Array.isArray(record.items)) return normalizeAttributes(record.items)
  const singleKey = record.key ?? record.name ?? record.attributeName
  if (typeof singleKey === 'string' && 'value' in record) {
    return [
      {
        key: singleKey,
        value: record.value,
        createdAt: (record.createdAt ?? record.createTime) as string | number | undefined,
        updatedAt: (record.updatedAt ?? record.lastUpdate ?? record.updateTime) as
          | string
          | number
          | undefined,
      },
    ]
  }
  return Object.entries(record).map(([key, value]) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const fields = value as Record<string, unknown>
      if ('value' in fields || 'createdAt' in fields || 'lastUpdate' in fields) {
        return {
          key,
          value: fields.value,
          createdAt: (fields.createdAt ?? fields.createTime) as string | number | undefined,
          updatedAt: (fields.updatedAt ?? fields.lastUpdate ?? fields.updateTime) as
            | string
            | number
            | undefined,
        }
      }
    }
    return { key, value }
  })
}

function normalizeTelemetry(payload: unknown): TelemetryPoint[] {
  if (Array.isArray(payload)) {
    return payload.flatMap((item): TelemetryPoint[] => {
      if (!item || typeof item !== 'object') return []
      const record = item as Record<string, unknown>
      const metricName = record.metricName ?? record.name ?? record.key ?? record.metric
      if (typeof metricName !== 'string') return []
      const timestamp = record.timestamp ?? record.ts ?? record.time ?? record.createdAt
      return [
        {
          metricName,
          value: 'value' in record ? record.value : record.data,
          timestamp:
            typeof timestamp === 'string' || typeof timestamp === 'number' ? timestamp : undefined,
        },
      ]
    })
  }

  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>
  for (const wrapper of ['telemetry', 'latest', 'items', 'data', 'values']) {
    const wrapped = record[wrapper]
    if (wrapped && typeof wrapped === 'object') return normalizeTelemetry(wrapped)
  }

  const metricName = record.metricName ?? record.name ?? record.key ?? record.metric
  if (typeof metricName === 'string' && ('value' in record || 'data' in record)) {
    const timestamp = record.timestamp ?? record.ts ?? record.time ?? record.createdAt
    return [
      {
        metricName,
        value: 'value' in record ? record.value : record.data,
        timestamp:
          typeof timestamp === 'string' || typeof timestamp === 'number' ? timestamp : undefined,
      },
    ]
  }

  return Object.entries(record).map(([name, entry]) => {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const fields = entry as Record<string, unknown>
      const timestamp = fields.timestamp ?? fields.ts ?? fields.time ?? fields.createdAt
      return {
        metricName: name,
        value: 'value' in fields ? fields.value : entry,
        timestamp:
          typeof timestamp === 'string' || typeof timestamp === 'number' ? timestamp : undefined,
      }
    }
    return { metricName: name, value: entry }
  })
}

function normalizeTelemetryHistory(payload: unknown, metricName: string): TelemetryPoint[] {
  if (typeof payload === 'string') {
    try {
      return normalizeTelemetryHistory(JSON.parse(payload), metricName)
    } catch {
      return []
    }
  }

  if (Array.isArray(payload)) {
    return payload.flatMap((item): TelemetryPoint[] => {
      if (Array.isArray(item)) return normalizeTelemetryHistory(item, metricName)
      if (!item || typeof item !== 'object') return []

      const sample = item as Record<string, unknown>
      const timestamp = sample.timestamp ?? sample.ts ?? sample.time ?? sample.createdAt
      if (!('value' in sample) && !('data' in sample)) return []
      return [
        {
          metricName,
          value: 'value' in sample ? sample.value : sample.data,
          timestamp:
            typeof timestamp === 'string' || typeof timestamp === 'number' ? timestamp : undefined,
        },
      ]
    })
  }

  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>
  const timestamp = record.timestamp ?? record.ts ?? record.time ?? record.createdAt
  if ('value' in record || 'data' in record) {
    return [
      {
        metricName,
        value: 'value' in record ? record.value : record.data,
        timestamp:
          typeof timestamp === 'string' || typeof timestamp === 'number' ? timestamp : undefined,
      },
    ]
  }

  if (metricName in record) return normalizeTelemetryHistory(record[metricName], metricName)

  for (const wrapper of ['history', 'items', 'data', 'values', 'telemetry']) {
    const wrapped = record[wrapper]
    if (wrapped !== undefined && wrapped !== payload) {
      const points = normalizeTelemetryHistory(wrapped, metricName)
      if (points.length) return points
    }
  }

  return []
}

function formatTelemetryDate(value?: string | number): string {
  if (value === undefined || value === null || value === '') return '—'
  const numericValue = typeof value === 'number' || /^\d+$/.test(value) ? Number(value) : null
  const timestamp =
    numericValue === null
      ? Date.parse(String(value))
      : numericValue < 1e12
        ? numericValue * 1000
        : numericValue
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return String(value)
  const parts = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ]
  const time = [
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0'),
  ]
  return `${parts.join('-')} ${time.join(':')}`
}

function toDateTimeLocal(date: Date): string {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return offsetDate.toISOString().slice(0, 16)
}

async function loadTelemetry(): Promise<void> {
  if (!device.value) return
  isLoadingTelemetry.value = true
  telemetryError.value = ''
  try {
    const response = await apiRequest<unknown>(
      `/telemetry/devices/${encodeURIComponent(device.value.id)}/latest`,
    )
    telemetryPoints.value = normalizeTelemetry(response.data)
    telemetryPage.value = 1
  } catch (error) {
    telemetryError.value = error instanceof Error ? error.message : 'Unable to load telemetry.'
  } finally {
    isLoadingTelemetry.value = false
  }
}

async function loadTelemetryHistory(): Promise<void> {
  if (!device.value || !historyPoint.value) return
  const startTs = Date.parse(historyStartDate.value)
  const endTs = Date.parse(historyEndDate.value)
  if (!Number.isFinite(startTs) || !Number.isFinite(endTs) || startTs >= endTs) {
    historyError.value = 'Choose a valid time range. The start must be before the end.'
    return
  }

  isLoadingHistory.value = true
  historyError.value = ''
  try {
    const query = new URLSearchParams({
      startTs: String(startTs),
      endTs: String(endTs),
      metricName: historyPoint.value.metricName,
    })
    const response = await apiRequest<unknown>(
      `/telemetry/devices/${encodeURIComponent(device.value.id)}/history?${query.toString()}`,
    )
    historyPoints.value = normalizeTelemetryHistory(response.data, historyPoint.value.metricName)
  } catch (error) {
    historyError.value =
      error instanceof Error ? error.message : 'Unable to load telemetry history.'
  } finally {
    isLoadingHistory.value = false
  }
}

function openTelemetryHistory(point: TelemetryPoint): void {
  historyPoint.value = point
  historyPoints.value = []
  historyError.value = ''
  const end = new Date()
  historyEndDate.value = toDateTimeLocal(end)
  historyStartDate.value = toDateTimeLocal(new Date(end.getTime() - 24 * 60 * 60 * 1000))
  void loadTelemetryHistory()
}

function closeTelemetryHistory(): void {
  if (isLoadingHistory.value) return
  historyPoint.value = null
}

async function copyTelemetryValue(value: unknown): Promise<void> {
  try {
    await navigator.clipboard.writeText(formatAttributeValue(value))
    telemetryNotice.value = 'Telemetry value copied.'
  } catch {
    telemetryError.value = 'Unable to copy the telemetry value.'
  }
  window.setTimeout(() => (telemetryNotice.value = ''), 2600)
}

function explainTelemetryIsReadOnly(): void {
  telemetryNotice.value = 'Telemetry is reported periodically by the physical device.'
  window.setTimeout(() => (telemetryNotice.value = ''), 2600)
}

async function loadAttributes(): Promise<void> {
  if (!device.value) return
  isLoadingAttributes.value = true
  attributeError.value = ''
  try {
    const response = await apiRequest<unknown>(
      `/attributes/${attributeScope.value}/devices/${encodeURIComponent(device.value.id)}`,
    )
    attributes.value = normalizeAttributes(response.data)
    attributePage.value = 1
  } catch (error) {
    attributeError.value = error instanceof Error ? error.message : 'Unable to load attributes.'
  } finally {
    isLoadingAttributes.value = false
  }
}

function selectTab(tab: 'general' | 'attributes' | 'telemetry'): void {
  activeTab.value = tab
  if (tab === 'attributes' && device.value) void loadAttributes()
  if (tab === 'telemetry' && device.value) void loadTelemetry()
}

function changeAttributeScope(event: Event): void {
  attributeScope.value = (event.target as HTMLSelectElement).value as AttributeScope
  attributePage.value = 1
  void loadAttributes()
}

function openAttributeEditor(attribute?: DeviceAttribute): void {
  attributeDialogMode.value = attribute ? 'edit' : 'create'
  attributeEditingKey.value = attribute?.key || ''
  attributeKeyInput.value = attribute?.key || ''
  attributeValueInput.value = attribute ? formatAttributeValue(attribute.value) : ''
  attributeError.value = ''
}

function closeAttributeEditor(): void {
  if (isSavingAttribute.value) return
  attributeDialogMode.value = null
  attributeEditingKey.value = ''
}

async function saveAttribute(): Promise<void> {
  const key = attributeKeyInput.value.trim()
  if (!key) {
    attributeError.value = 'Enter a metric name.'
    return
  }

  let value: unknown = attributeValueInput.value
  if (attributeValueInput.value.trim()) {
    try {
      value = JSON.parse(attributeValueInput.value)
    } catch {
      // Plain text values are valid attribute values too.
    }
  }

  isSavingAttribute.value = true
  attributeError.value = ''
  try {
    const deviceId = encodeURIComponent(device.value?.id || props.deviceId)
    await apiRequest(`/attributes/${attributeScope.value}/devices/${deviceId}`, {
      method: 'POST',
      body: JSON.stringify({ data: { [key]: value } }),
    })
    attributeDialogMode.value = null
    attributeNotice.value = attributeEditingKey.value ? 'Attribute updated.' : 'Attribute added.'
    await loadAttributes()
  } catch (error) {
    attributeError.value = error instanceof Error ? error.message : 'Unable to save this attribute.'
  } finally {
    isSavingAttribute.value = false
    window.setTimeout(() => (attributeNotice.value = ''), 2600)
  }
}

async function deleteAttribute(attribute: DeviceAttribute): Promise<void> {
  if (!window.confirm(`Delete the “${attribute.key}” attribute?`)) return
  attributeError.value = ''
  try {
    const deviceId = encodeURIComponent(device.value?.id || props.deviceId)
    const query = new URLSearchParams({ metricName: attribute.key })
    await apiRequest(
      `/attributes/${attributeScope.value}/devices/${deviceId}?${query.toString()}`,
      { method: 'DELETE' },
    )
    attributeNotice.value = 'Attribute deleted.'
    await loadAttributes()
  } catch (error) {
    attributeError.value =
      error instanceof Error ? error.message : 'Unable to delete this attribute.'
  }
  window.setTimeout(() => (attributeNotice.value = ''), 2600)
}

async function copyAttributeValue(value: unknown): Promise<void> {
  try {
    await navigator.clipboard.writeText(formatAttributeValue(value))
    attributeNotice.value = 'Attribute value copied.'
  } catch {
    attributeError.value = 'Unable to copy the attribute value.'
  }
  window.setTimeout(() => (attributeNotice.value = ''), 2600)
}

const attributeScopeHelp = computed(() => {
  if (attributeScope.value === 'CLIENT') {
    return 'Client attributes are reported directly by the physical device and are read-only from the cloud dashboard. Switch to Shared Attributes to push configuration down to the device.'
  }
  if (attributeScope.value === 'SHARED') {
    return 'Shared attributes can be updated from the cloud dashboard and synchronized with the physical device.'
  }
  return 'Server attributes are managed by the platform and are not pushed to the physical device. Use Shared Attributes for device configuration.'
})

watch(attributeFilter, () => {
  attributePage.value = 1
})

watch(telemetryFilter, () => {
  telemetryPage.value = 1
})

async function loadDevice(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const response = await apiRequest<DeviceDetails>(
      `/devices/${encodeURIComponent(props.deviceId)}`,
    )
    if (!response.data) throw new Error('Device details were not returned by the server.')
    device.value = response.data
    deviceName.value = response.data.name
    selectedOwnerId.value = response.data.userId
    if (activeTab.value === 'attributes') void loadAttributes()
    if (activeTab.value === 'telemetry') void loadTelemetry()

    try {
      const ownerResponse = await apiRequest<Profile>(
        `/users/${encodeURIComponent(response.data.userId)}`,
      )
      currentOwner.value = ownerResponse.data || null
    } catch {
      // Device details remain usable when owner details are unavailable.
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load device details.'
  } finally {
    isLoading.value = false
  }
}

async function loadOwnerUsers(): Promise<void> {
  if (usersLoaded.value || isLoadingUsers.value) return
  isLoadingUsers.value = true
  errorMessage.value = ''
  try {
    const users: Profile[] = []
    let lastId = ''
    let canLoadMore = true

    while (canLoadMore) {
      const query = new URLSearchParams({ limit: '10' })
      if (lastId) query.set('lastId', lastId)
      const response = await apiRequest<Profile[]>(`/users?${query.toString()}`)
      const pageUsers = response.data || []
      users.push(...pageUsers.filter((user) => !users.some((existing) => existing.id === user.id)))

      const nextLastId = pageUsers.at(-1)?.id || ''
      canLoadMore = Boolean(response.pagination?.canNext && nextLastId && nextLastId !== lastId)
      lastId = nextLastId
    }

    ownerUsers.value = users
    if (currentOwner.value && !users.some((user) => user.id === currentOwner.value?.id)) {
      ownerUsers.value.unshift(currentOwner.value)
    }
    usersLoaded.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load users.'
  } finally {
    isLoadingUsers.value = false
  }
}

function toggleOwnerDropdown(): void {
  isOwnerDropdownOpen.value = !isOwnerDropdownOpen.value
  if (isOwnerDropdownOpen.value) void loadOwnerUsers()
}

function chooseOwner(user: Profile): void {
  selectedOwnerId.value = user.id
  isOwnerDropdownOpen.value = false
  ownerSearch.value = ''
}

function formatRole(role?: string): string {
  if (!role) return 'User'
  return role
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function closeOwnerDropdownOnOutsideClick(event: PointerEvent): void {
  if (ownerControlElement.value && !ownerControlElement.value.contains(event.target as Node)) {
    isOwnerDropdownOpen.value = false
  }
}

async function saveChanges(): Promise<void> {
  if (!device.value || !hasChanges.value) return
  const name = deviceName.value.trim()
  if (!name) {
    errorMessage.value = 'Device name cannot be empty.'
    return
  }

  isSaving.value = true
  errorMessage.value = ''
  try {
    await apiRequest(`/devices/${encodeURIComponent(device.value.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name, userId: selectedOwnerId.value }),
    })
    device.value.name = name
    device.value.userId = selectedOwnerId.value
    currentOwner.value = selectedOwner.value
    deviceName.value = name
    isEditingName.value = false
    emit('saved', { id: device.value.id, name, status: device.value.status })
    statusMessage.value = 'Device changes saved.'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to save device changes.'
  } finally {
    isSaving.value = false
  }
}

async function copyValue(value: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
    feedback.value = `${label} copied.`
  } catch {
    feedback.value = `Unable to copy the ${label.toLowerCase()}.`
  }
  window.setTimeout(() => (feedback.value = ''), 2400)
}

function close(): void {
  emit('close')
}

const previousBodyOverflow = document.body.style.overflow
onMounted(() => {
  document.body.style.overflow = 'hidden'
  document.addEventListener('pointerdown', closeOwnerDropdownOnOutsideClick)
  dialogElement.value?.focus()
  void loadDevice()
})
onUnmounted(() => {
  document.body.style.overflow = previousBodyOverflow
  document.removeEventListener('pointerdown', closeOwnerDropdownOnOutsideClick)
})
</script>

<template>
  <Teleport to="body">
    <div class="modal-backdrop" @click.self="close" @keydown.esc="close">
      <section
        ref="dialogElement"
        class="device-modal"
        role="dialog"
        aria-modal="true"
        :aria-label="device ? `Device details: ${device.name}` : 'Device details'"
        tabindex="-1"
      >
        <header class="modal-header">
          <span class="modal-device-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="4.5" width="16" height="6" rx="1.5" />
              <rect x="4" y="13.5" width="16" height="6" rx="1.5" />
              <path d="M7 7.5h.01M7 16.5h.01" />
            </svg>
          </span>
          <div class="modal-heading">
            <div class="title-line">
              <h2>{{ device?.name || 'Device details' }}</h2>
              <span v-if="device" class="device-state" :class="isOnline ? 'online' : 'offline'">
                <i aria-hidden="true"></i>{{ isOnline ? 'Active' : 'Inactive' }}
              </span>
            </div>
            <p>
              Inspect device telemetry, server parameters, and live client telemetry attributes.
            </p>
          </div>
          <button
            class="close-button"
            type="button"
            aria-label="Close device details"
            @click="close"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>

        <nav class="modal-tabs" aria-label="Device detail sections">
          <button
            class="tab-button"
            :class="{ 'is-active': activeTab === 'general' }"
            type="button"
            :aria-current="activeTab === 'general' ? 'page' : undefined"
            @click="selectTab('general')"
          >
            General
          </button>
          <button
            class="tab-button"
            :class="{ 'is-active': activeTab === 'attributes' }"
            type="button"
            :aria-current="activeTab === 'attributes' ? 'page' : undefined"
            @click="selectTab('attributes')"
          >
            Attributes
          </button>
          <button
            class="tab-button"
            :class="{ 'is-active': activeTab === 'telemetry' }"
            type="button"
            :aria-current="activeTab === 'telemetry' ? 'page' : undefined"
            @click="selectTab('telemetry')"
          >
            Telemetry
          </button>
          <button class="tab-button" type="button" disabled title="Coming soon">Alarms</button>
        </nav>

        <div class="modal-content">
          <template v-if="activeTab === 'general'">
            <p v-if="errorMessage" class="modal-error" role="alert">{{ errorMessage }}</p>
            <div v-if="isLoading" class="modal-loading" role="status">
              <span class="spinner" aria-hidden="true"></span>Loading device details…
            </div>
            <div v-else-if="device" class="general-form">
              <div class="form-column">
                <div class="field-group">
                  <label for="device-name">Device name</label>
                  <div class="input-shell">
                    <input
                      id="device-name"
                      v-model="deviceName"
                      :disabled="!isEditingName || isSaving"
                      maxlength="120"
                      autocomplete="off"
                    />
                    <button
                      class="field-action"
                      type="button"
                      :aria-label="isEditingName ? 'Stop editing device name' : 'Edit device name'"
                      @click="isEditingName = !isEditingName"
                    >
                      <svg v-if="!isEditingName" viewBox="0 0 20 20" aria-hidden="true">
                        <path
                          d="m11.5 4.5 4 4M4 16l3.3-.7L16.1 6.5a1.8 1.8 0 0 0-2.6-2.6l-9 9L4 16Z"
                        />
                      </svg>
                      <svg v-else viewBox="0 0 20 20" aria-hidden="true">
                        <path d="m5 10 3.2 3.2L15.5 6" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div class="field-group">
                  <label for="device-id">Device ID</label>
                  <div class="input-shell readonly-shell">
                    <input id="device-id" :value="device.id" readonly />
                    <button
                      class="field-action"
                      type="button"
                      aria-label="Copy device ID"
                      @click="copyValue(device.id, 'Device ID')"
                    >
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                        <path
                          d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                        />
                      </svg>
                    </button>
                  </div>
                </div>

                <div class="field-group token-group">
                  <label for="device-token">Device token</label>
                  <div class="input-shell readonly-shell">
                    <input
                      id="device-token"
                      value="••••••••••••••••••••"
                      readonly
                      aria-label="Device token hidden"
                    />
                    <button
                      class="field-action"
                      type="button"
                      aria-label="Copy device token"
                      @click="copyValue(device.token, 'Device token')"
                    >
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                        <path
                          d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                        />
                      </svg>
                    </button>
                  </div>
                  <small>Keep this token private. Use the copy icon to copy the full token.</small>
                </div>

                <div class="owner-group">
                  <div class="owner-label-line">
                    <label for="device-owner">Owner</label>
                    <span class="admin-badge">
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M8 1.8 13 3.7v3.2c0 3.2-2.1 5.4-5 7.1-2.9-1.7-5-3.9-5-7.1V3.7L8 1.8Z"
                        />
                        <path d="m5.7 7.8 1.5 1.5 3.1-3.1" />
                      </svg>
                      Admins only
                    </span>
                  </div>
                  <div
                    ref="ownerControlElement"
                    class="owner-select-wrap"
                    :class="{ 'is-open': isOwnerDropdownOpen }"
                  >
                    <div v-if="isOwnerDropdownOpen" class="owner-menu" @click.stop>
                      <div class="owner-search-wrap">
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          <circle cx="8.5" cy="8.5" r="5.5" />
                          <path d="m13 13 4 4" />
                        </svg>
                        <input
                          v-model="ownerSearch"
                          type="search"
                          placeholder="Search team members…"
                          aria-label="Search team members"
                        />
                      </div>
                      <div class="owner-options" role="listbox" aria-label="Available owners">
                        <p v-if="isLoadingUsers" class="owner-list-message" role="status">
                          <span class="spinner" aria-hidden="true"></span>Loading users…
                        </p>
                        <p v-else-if="filteredOwnerUsers.length === 0" class="owner-list-message">
                          {{ ownerSearch ? 'No users match your search.' : 'No users available.' }}
                        </p>
                        <button
                          v-for="(user, index) in filteredOwnerUsers"
                          :key="user.id"
                          class="owner-option"
                          :class="[
                            { 'is-selected': user.id === selectedOwnerId },
                            `avatar-tone-${index % 4}`,
                          ]"
                          type="button"
                          role="option"
                          :aria-selected="user.id === selectedOwnerId"
                          @click="chooseOwner(user)"
                        >
                          <span class="owner-avatar" aria-hidden="true">{{
                            (user.name || `User ${user.id}`).slice(0, 2).toUpperCase()
                          }}</span>
                          <span class="owner-copy">
                            <strong>{{ user.name || `User ${user.id}` }}</strong>
                            <small>{{ user.email || 'No email provided' }}</small>
                          </span>
                          <span v-if="user.id === device.userId" class="owner-current-badge"
                            >Current</span
                          >
                          <span v-else class="owner-role-label">{{ formatRole(user.role) }}</span>
                          <svg
                            v-if="user.id === selectedOwnerId"
                            class="owner-option-check"
                            viewBox="0 0 20 20"
                            aria-hidden="true"
                          >
                            <path d="m4 10 4 4 8-8" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <button
                      id="device-owner"
                      class="owner-trigger"
                      type="button"
                      :disabled="isSaving"
                      :aria-label="`Owner: ${ownerName}`"
                      :aria-expanded="isOwnerDropdownOpen"
                      aria-haspopup="listbox"
                      @click="toggleOwnerDropdown"
                    >
                      <span class="owner-avatar" aria-hidden="true">{{
                        ownerName.slice(0, 2).toUpperCase()
                      }}</span>
                      <span class="owner-copy">
                        <strong>{{ ownerName }}</strong>
                        <small>{{ ownerEmail }}</small>
                      </span>
                      <svg class="owner-chevron" viewBox="0 0 20 20" aria-hidden="true">
                        <path :d="isOwnerDropdownOpen ? 'm6 12 4-4 4 4' : 'm6 8 4 4 4-4'" />
                      </svg>
                    </button>
                  </div>
                  <small>Only admins can assign this device to another user.</small>
                </div>
              </div>

              <div class="help-column" aria-hidden="true">
                <p>
                  <span class="info-icon">i</span>Name of the device, can be edited to identify this
                  unit in dashboards.
                </p>
                <p>
                  <span class="info-icon">i</span>Unique device identifier used for API endpoints
                  and MQTT gateway routing.
                </p>
                <p>
                  <span class="info-icon">i</span>Authentication token used by the device to
                  securely connect and push data.
                </p>
                <p class="owner-help">
                  <span class="info-icon">i</span>Designated owner with administration privileges
                  over this device.
                </p>
              </div>
            </div>
          </template>

          <section
            v-else-if="activeTab === 'attributes'"
            class="attributes-panel"
            aria-label="Device attributes"
          >
            <div class="attributes-toolbar">
              <label class="scope-field">
                <span>Attribute scope</span>
                <select :value="attributeScope" @change="changeAttributeScope">
                  <option value="CLIENT">Client Attributes</option>
                  <option value="SERVER">Server Attributes</option>
                  <option value="SHARED">Shared Attributes</option>
                </select>
              </label>
              <div class="attribute-tools">
                <label class="attribute-search">
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <circle cx="8.5" cy="8.5" r="5.5" />
                    <path d="m13 13 4 4" />
                  </svg>
                  <input v-model="attributeFilter" type="search" placeholder="Filter metrics…" />
                </label>
                <button class="attribute-add-button" type="button" @click="openAttributeEditor()">
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
                  Add
                </button>
              </div>
            </div>

            <p
              v-if="attributeError && !attributeDialogMode"
              class="modal-error attribute-error"
              role="alert"
            >
              {{ attributeError }}
            </p>

            <div class="attribute-table-wrap">
              <table class="attribute-table">
                <thead>
                  <tr>
                    <th scope="col">Metric name</th>
                    <th scope="col">Value</th>
                    <th scope="col">Create time</th>
                    <th scope="col">Last update</th>
                    <th scope="col" class="attribute-actions-heading">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="isLoadingAttributes">
                    <td colspan="5">
                      <div class="attribute-state" role="status">
                        <span class="spinner" aria-hidden="true"></span>Loading attributes…
                      </div>
                    </td>
                  </tr>
                  <template v-else>
                    <tr v-for="attribute in visibleAttributes" :key="attribute.key">
                      <td class="attribute-key">{{ attribute.key }}</td>
                      <td class="attribute-value" :title="formatAttributeValue(attribute.value)">
                        {{ formatAttributeValue(attribute.value) || '—' }}
                      </td>
                      <td class="attribute-date">{{ formatAttributeDate(attribute.createdAt) }}</td>
                      <td class="attribute-date">{{ formatAttributeDate(attribute.updatedAt) }}</td>
                      <td>
                        <div class="attribute-row-actions">
                          <button
                            class="attribute-action"
                            type="button"
                            :aria-label="`Copy ${attribute.key} value`"
                            title="Copy value"
                            @click="copyAttributeValue(attribute.value)"
                          >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                              <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                              <path
                                d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                              />
                            </svg>
                          </button>
                          <button
                            class="attribute-action"
                            type="button"
                            :aria-label="`Edit ${attribute.key}`"
                            title="Edit attribute"
                            @click="openAttributeEditor(attribute)"
                          >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                              <path
                                d="M11.5 4.5 15.5 8.5M4 16l3.3-.7L16.1 6.5a1.8 1.8 0 0 0-2.6-2.6l-9 9L4 16Z"
                              />
                            </svg>
                          </button>
                          <button
                            class="attribute-action delete-attribute-action"
                            type="button"
                            :aria-label="`Delete ${attribute.key}`"
                            title="Delete attribute"
                            @click="deleteAttribute(attribute)"
                          >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                              <path d="M4.5 6h11M8 6V4.5h4V6m2.5 0-.7 10H6.2L5.5 6m3 3v4m3-4v4" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  </template>
                  <tr v-if="!isLoadingAttributes && visibleAttributes.length === 0">
                    <td colspan="5">
                      <div class="attribute-empty">
                        <strong>{{
                          attributeFilter ? 'No matching attributes' : 'No attributes yet'
                        }}</strong>
                        <span>{{
                          attributeFilter
                            ? 'Try another metric name or value.'
                            : 'Attributes for this scope will appear here.'
                        }}</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
                <tfoot v-if="!isLoadingAttributes">
                  <tr>
                    <td colspan="5">
                      <div class="attribute-table-footer">
                        <span
                          >Showing
                          <strong>{{ attributeRangeStart }}–{{ attributeRangeEnd }}</strong> of
                          {{ filteredAttributes.length }} attributes</span
                        >
                        <nav class="attribute-pagination" aria-label="Attribute pages">
                          <button
                            type="button"
                            aria-label="Previous page"
                            :disabled="attributePage <= 1"
                            @click="attributePage--"
                          >
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m10 3-5 5 5 5" />
                            </svg>
                          </button>
                          <button
                            v-for="pageNumber in attributePageNumbers"
                            :key="pageNumber"
                            type="button"
                            :class="{ 'is-current': pageNumber === attributePage }"
                            :aria-current="pageNumber === attributePage ? 'page' : undefined"
                            @click="attributePage = pageNumber"
                          >
                            {{ pageNumber }}
                          </button>
                          <button
                            type="button"
                            aria-label="Next page"
                            :disabled="attributePage >= attributeTotalPages"
                            @click="attributePage++"
                          >
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m6 3 5 5-5 5" />
                            </svg>
                          </button>
                        </nav>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div class="attribute-info-banner" role="note">
              <span class="attribute-info-icon" aria-hidden="true">i</span>
              <p>{{ attributeScopeHelp }}</p>
            </div>

            <div
              v-if="attributeDialogMode"
              class="attribute-editor-backdrop"
              @click.self="closeAttributeEditor"
            >
              <form class="attribute-editor" @submit.prevent="saveAttribute">
                <div class="attribute-editor-heading">
                  <div>
                    <h3>
                      {{ attributeDialogMode === 'create' ? 'Add attribute' : 'Edit attribute' }}
                    </h3>
                    <p>
                      {{ attributeScope.toLowerCase() }} attribute for
                      {{ device?.name || 'this device' }}
                    </p>
                  </div>
                  <button type="button" aria-label="Close editor" @click="closeAttributeEditor">
                    ×
                  </button>
                </div>
                <label class="attribute-editor-field">
                  Metric name
                  <input
                    v-model="attributeKeyInput"
                    :disabled="attributeDialogMode === 'edit'"
                    maxlength="120"
                    autocomplete="off"
                  />
                </label>
                <label class="attribute-editor-field">
                  Value <span>JSON or plain text</span>
                  <textarea
                    v-model="attributeValueInput"
                    rows="5"
                    placeholder='e.g. 27 or {"mode":"adaptive"}'
                  />
                </label>
                <p v-if="attributeError" class="modal-error" role="alert">{{ attributeError }}</p>
                <div class="attribute-editor-actions">
                  <button
                    type="button"
                    class="cancel-button"
                    :disabled="isSavingAttribute"
                    @click="closeAttributeEditor"
                  >
                    Cancel
                  </button>
                  <button type="submit" class="save-button" :disabled="isSavingAttribute">
                    {{ isSavingAttribute ? 'Saving…' : 'Save attribute' }}
                  </button>
                </div>
              </form>
            </div>
          </section>
          <section v-else class="telemetry-panel" aria-label="Device telemetry">
            <div class="telemetry-toolbar">
              <label class="telemetry-view-field">
                <span>Telemetry view</span>
                <select aria-label="Telemetry view">
                  <option>Latest Telemetry</option>
                </select>
              </label>
              <div class="attribute-tools telemetry-tools">
                <label class="attribute-search">
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <circle cx="8.5" cy="8.5" r="5.5" />
                    <path d="m13 13 4 4" />
                  </svg>
                  <input
                    v-model="telemetryFilter"
                    type="search"
                    placeholder="Filter telemetry…"
                    aria-label="Filter telemetry"
                  />
                </label>
                <button
                  class="attribute-add-button"
                  type="button"
                  title="Telemetry is reported by the device"
                  @click="explainTelemetryIsReadOnly"
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
                  Add
                </button>
              </div>
            </div>

            <p v-if="telemetryError" class="modal-error telemetry-error" role="alert">
              {{ telemetryError }}
            </p>

            <div class="attribute-table-wrap telemetry-table-wrap">
              <table class="attribute-table telemetry-table">
                <thead>
                  <tr>
                    <th scope="col">Metric name</th>
                    <th scope="col">Value</th>
                    <th scope="col">Timestamp</th>
                    <th scope="col">Date time</th>
                    <th scope="col" class="attribute-actions-heading">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="isLoadingTelemetry">
                    <td colspan="5">
                      <div class="attribute-state" role="status">
                        <span class="spinner" aria-hidden="true"></span>Loading telemetry…
                      </div>
                    </td>
                  </tr>
                  <template v-else>
                    <tr v-for="point in visibleTelemetry" :key="point.metricName">
                      <td class="telemetry-metric">{{ point.metricName }}</td>
                      <td class="attribute-value" :title="formatAttributeValue(point.value)">
                        {{ formatAttributeValue(point.value) || '—' }}
                      </td>
                      <td class="attribute-date">{{ point.timestamp ?? '—' }}</td>
                      <td class="attribute-date">{{ formatTelemetryDate(point.timestamp) }}</td>
                      <td>
                        <div class="attribute-row-actions">
                          <button
                            class="attribute-action"
                            type="button"
                            :aria-label="`View ${point.metricName} history`"
                            title="View history"
                            @click="openTelemetryHistory(point)"
                          >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                              <circle cx="10" cy="10" r="7" />
                              <path d="M10 6v4l2.7 1.6" />
                            </svg>
                          </button>
                          <button
                            class="attribute-action"
                            type="button"
                            :aria-label="`Copy ${point.metricName} value`"
                            title="Copy value"
                            @click="copyTelemetryValue(point.value)"
                          >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                              <rect x="6.5" y="6.5" width="9" height="10" rx="1.5" />
                              <path
                                d="M13.5 6.5V5A1.5 1.5 0 0 0 12 3.5H5A1.5 1.5 0 0 0 3.5 5v8A1.5 1.5 0 0 0 5 14.5h1.5"
                              />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  </template>
                  <tr v-if="!isLoadingTelemetry && visibleTelemetry.length === 0">
                    <td colspan="5">
                      <div class="attribute-empty">
                        <strong>{{
                          telemetryFilter ? 'No matching telemetry' : 'No telemetry yet'
                        }}</strong>
                        <span>{{
                          telemetryFilter
                            ? 'Try another metric name or value.'
                            : 'Telemetry points reported by this device will appear here.'
                        }}</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
                <tfoot v-if="!isLoadingTelemetry">
                  <tr>
                    <td colspan="5">
                      <div class="attribute-table-footer">
                        <span>
                          Showing
                          <strong>{{ telemetryRangeStart }}–{{ telemetryRangeEnd }}</strong> of
                          {{ filteredTelemetry.length }} telemetry points
                        </span>
                        <nav class="attribute-pagination" aria-label="Telemetry pages">
                          <button
                            type="button"
                            aria-label="Previous page"
                            :disabled="telemetryPage <= 1"
                            @click="telemetryPage--"
                          >
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m10 3-5 5 5 5" />
                            </svg>
                          </button>
                          <button
                            v-for="pageNumber in telemetryPageNumbers"
                            :key="pageNumber"
                            type="button"
                            :class="{ 'is-current': pageNumber === telemetryPage }"
                            :aria-current="pageNumber === telemetryPage ? 'page' : undefined"
                            @click="telemetryPage = pageNumber"
                          >
                            {{ pageNumber }}
                          </button>
                          <button
                            type="button"
                            aria-label="Next page"
                            :disabled="telemetryPage >= telemetryTotalPages"
                            @click="telemetryPage++"
                          >
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m6 3 5 5-5 5" />
                            </svg>
                          </button>
                        </nav>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div class="attribute-info-banner" role="note">
              <span class="attribute-info-icon" aria-hidden="true">i</span>
              <p>
                Telemetry data is reported periodically by the physical device and represents live
                time-series values. Click the history icon to view time-series history.
              </p>
            </div>

            <div
              v-if="historyPoint"
              class="attribute-editor-backdrop telemetry-history-backdrop"
              @click.self="closeTelemetryHistory"
            >
              <section
                class="telemetry-history-dialog"
                role="dialog"
                aria-modal="true"
                :aria-label="`${historyPoint.metricName} telemetry history`"
              >
                <div class="attribute-editor-heading">
                  <div>
                    <h3>{{ historyPoint.metricName }} history</h3>
                    <p>Telemetry samples for {{ device?.name || 'this device' }}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close history"
                    :disabled="isLoadingHistory"
                    @click="closeTelemetryHistory"
                  >
                    ×
                  </button>
                </div>
                <form class="history-range" @submit.prevent="loadTelemetryHistory">
                  <label>
                    Start
                    <input v-model="historyStartDate" type="datetime-local" />
                  </label>
                  <label>
                    End
                    <input v-model="historyEndDate" type="datetime-local" />
                  </label>
                  <button class="save-button" type="submit" :disabled="isLoadingHistory">
                    {{ isLoadingHistory ? 'Loading…' : 'Apply range' }}
                  </button>
                </form>
                <p v-if="historyError" class="modal-error" role="alert">{{ historyError }}</p>
                <div class="history-table-wrap">
                  <table class="history-table">
                    <thead>
                      <tr>
                        <th scope="col">Value</th>
                        <th scope="col">Timestamp</th>
                        <th scope="col">Date time</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-if="isLoadingHistory">
                        <td colspan="3">
                          <div class="attribute-state" role="status">
                            <span class="spinner" aria-hidden="true"></span>Loading history…
                          </div>
                        </td>
                      </tr>
                      <tr
                        v-for="(point, index) in historyPoints"
                        v-else
                        :key="`${point.timestamp}-${index}`"
                      >
                        <td>{{ formatAttributeValue(point.value) || '—' }}</td>
                        <td>{{ point.timestamp ?? '—' }}</td>
                        <td>{{ formatTelemetryDate(point.timestamp) }}</td>
                      </tr>
                      <tr v-if="!isLoadingHistory && historyPoints.length === 0">
                        <td colspan="3" class="history-empty">
                          No history points in this time range.
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div class="attribute-editor-actions">
                  <button
                    class="cancel-button"
                    type="button"
                    :disabled="isLoadingHistory"
                    @click="closeTelemetryHistory"
                  >
                    Close
                  </button>
                </div>
              </section>
            </div>
          </section>
        </div>

        <footer v-if="activeTab === 'general'" class="modal-footer">
          <span class="feedback-message" role="status">{{ feedback || statusMessage }}</span>
          <div class="footer-actions">
            <button class="cancel-button" type="button" @click="close">Cancel</button>
            <button
              class="save-button"
              type="button"
              :disabled="isLoading || isSaving || !hasChanges"
              @click="saveChanges"
            >
              {{ isSaving ? 'Saving…' : 'Save changes' }}
            </button>
          </div>
        </footer>
        <footer v-else-if="activeTab === 'attributes'" class="modal-footer attributes-footer">
          <span class="feedback-message" role="status">{{ attributeNotice }}</span>
          <div class="footer-actions">
            <button class="cancel-button" type="button" @click="close">Close</button>
            <button
              class="save-button"
              type="button"
              :disabled="isLoadingAttributes"
              @click="loadAttributes"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M16 8a6 6 0 0 0-10-3L4 7m0-4v4h4M4 12a6 6 0 0 0 10 3l2-2m0 4v-4h-4" />
              </svg>
              {{ isLoadingAttributes ? 'Refreshing…' : 'Refresh Data' }}
            </button>
          </div>
        </footer>
        <footer v-else class="modal-footer attributes-footer">
          <span class="feedback-message" role="status">{{ telemetryNotice }}</span>
          <div class="footer-actions">
            <button class="cancel-button" type="button" @click="close">Close</button>
            <button
              class="save-button"
              type="button"
              :disabled="isLoadingTelemetry"
              @click="loadTelemetry"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M16 8a6 6 0 0 0-10-3L4 7m0-4v4h4M4 12a6 6 0 0 0 10 3l2-2m0 4v-4h-4" />
              </svg>
              {{ isLoadingTelemetry ? 'Refreshing…' : 'Refresh Data' }}
            </button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  overflow-y: auto;
  place-items: center;
  padding: 28px;
  background: rgb(25 28 42 / 42%);
  backdrop-filter: blur(2px);
}
.device-modal {
  display: flex;
  width: min(960px, 100%);
  height: min(774px, calc(100vh - 56px));
  max-height: calc(100vh - 56px);
  box-sizing: border-box;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #dde0e7;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(22 24 38 / 22%);
}
.modal-header {
  display: flex;
  min-height: 88px;
  align-items: center;
  gap: 18px;
  padding: 22px 28px;
}
.modal-device-icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 8px;
  background: #f0effb;
  color: #4f46c7;
}
.modal-device-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}
.modal-heading {
  min-width: 0;
  flex: 1;
}
.title-line {
  display: flex;
  align-items: center;
  gap: 12px;
}
.title-line h2 {
  overflow: hidden;
  margin: 0;
  color: #202233;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.35px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.device-state {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 7px;
  padding: 4px 10px;
  border-radius: 12px;
  background: #f3f4f7;
  color: #727787;
  font-size: 12px;
}
.device-state i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #727787;
}
.device-state.online {
  background: #edf8f2;
  color: #557366;
}
.device-state.online i {
  background: #10b981;
}
.modal-heading p {
  margin: 5px 0 0;
  color: #727787;
  font-size: 14px;
}
.close-button,
.field-action {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  border: 0;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.close-button {
  width: 32px;
  height: 32px;
  margin-left: auto;
}
.close-button:hover,
.field-action:hover {
  color: #4f46c7;
}
.close-button svg {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}
.modal-tabs {
  display: flex;
  min-height: 59px;
  align-items: stretch;
  gap: 8px;
  padding: 0 28px;
  border-bottom: 1px solid #edeef3;
}
.tab-button {
  position: relative;
  min-width: 84px;
  padding: 0 14px;
  border: 0;
  background: transparent;
  color: #727787;
  font-size: 14px;
  font-weight: 500;
}
.tab-button.is-active {
  color: #4f46c7;
  font-weight: 600;
}
.tab-button.is-active::after {
  position: absolute;
  right: 0;
  bottom: -1px;
  left: 0;
  height: 2px;
  background: #4f46c7;
  content: '';
}
.tab-button:disabled {
  cursor: not-allowed;
  opacity: 1;
}
.modal-content {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  padding: 28px;
}
.general-form {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(250px, 0.9fr);
  gap: 28px;
}
.attributes-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 22px;
}
.telemetry-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 22px;
}
.telemetry-toolbar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}
.telemetry-view-field {
  display: grid;
  width: min(256px, 100%);
  gap: 7px;
  color: #727787;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.45px;
  text-transform: uppercase;
}
.telemetry-view-field select {
  width: 100%;
  height: 44px;
  padding: 0 14px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 14px;
  font-weight: 400;
  letter-spacing: normal;
  text-transform: none;
  box-shadow: 0 1px 2px rgb(22 24 38 / 5%);
}
.telemetry-view-field select:focus {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.telemetry-tools {
  align-items: center;
}
.telemetry-error {
  margin: -7px 0 -7px;
}
.telemetry-table-wrap {
  height: 310px;
}
.telemetry-table tbody {
  height: 217px;
}
.telemetry-table .telemetry-metric {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.telemetry-table td:nth-child(3),
.telemetry-table td:nth-child(4) {
  color: #727787;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  white-space: nowrap;
}
.telemetry-history-dialog {
  width: min(720px, 100%);
  max-height: min(640px, calc(100vh - 40px));
  overflow-y: auto;
  padding: 24px;
  border: 1px solid #dde0e7;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(22 24 38 / 22%);
}
.history-range {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  margin-bottom: 16px;
}
.history-range label {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 6px;
  color: #727787;
  font-size: 12px;
  font-weight: 600;
}
.history-range input {
  width: 100%;
  min-width: 0;
  height: 40px;
  box-sizing: border-box;
  padding: 0 9px;
  border: 1px solid #d5dae5;
  border-radius: 7px;
  color: #202233;
  font: inherit;
  font-size: 12px;
}
.history-range input:focus {
  border-color: #645ce0;
  outline: 0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.history-range .save-button {
  min-height: 40px;
  padding: 0 14px;
  white-space: nowrap;
}
.history-table-wrap {
  max-height: 310px;
  overflow: auto;
  border: 1px solid #d5dae5;
  border-radius: 8px;
}
.history-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
.history-table th {
  position: sticky;
  top: 0;
  height: 40px;
  padding: 0 12px;
  background: #f8fafc;
  color: #727787;
  font-size: 11px;
  letter-spacing: 0.4px;
  text-transform: uppercase;
}
.history-table td {
  height: 44px;
  padding: 0 12px;
  border-top: 1px solid #edeef3;
  color: #596078;
  font-size: 12px;
}
.history-table td:nth-child(2),
.history-table td:nth-child(3) {
  color: #727787;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}
.history-table .history-empty {
  height: 100px;
  color: #727787;
  text-align: center;
}
.telemetry-history-dialog .attribute-editor-actions {
  margin-top: 16px;
}
.attributes-toolbar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}
.scope-field {
  display: grid;
  width: min(256px, 100%);
  gap: 7px;
  color: #727787;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.45px;
  text-transform: uppercase;
}
.scope-field select {
  width: 100%;
  height: 44px;
  padding: 0 14px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 14px;
  font-weight: 400;
  letter-spacing: normal;
  text-transform: none;
  box-shadow: 0 1px 2px rgb(22 24 38 / 5%);
}
.scope-field select:focus,
.attribute-search:focus-within {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.attribute-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.attribute-search {
  display: flex;
  width: 256px;
  height: 44px;
  align-items: center;
  gap: 9px;
  padding: 0 12px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #f7f8ff;
}
.attribute-search svg {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.attribute-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #202233;
  font: inherit;
  font-size: 12px;
}
.attribute-search input::placeholder {
  color: #8d98ad;
}
.attribute-add-button {
  display: inline-flex;
  min-width: 76px;
  height: 44px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 12px;
  border: 1px solid rgb(79 70 199 / 20%);
  border-radius: 8px;
  background: #f0effb;
  color: #4f46c7;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.attribute-add-button:hover {
  background: #e8e6fb;
}
.attribute-add-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.6;
}
.attribute-error {
  margin: -7px 0 -7px;
}
.attribute-table-wrap {
  height: 310px;
  overflow: hidden;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #fff;
}
.attribute-table {
  display: block;
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.attribute-table thead,
.attribute-table tfoot {
  display: table;
  width: 100%;
  table-layout: fixed;
}
.attribute-table tbody {
  display: block;
  height: 217px;
  overflow: hidden;
}
.attribute-table tbody tr {
  display: table;
  width: 100%;
  table-layout: fixed;
}
.attribute-table th {
  height: 42px;
  padding: 0 16px;
  background: #f8fafc;
  color: #727787;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.45px;
  text-align: left;
  text-transform: uppercase;
}
.attribute-table td {
  height: 53px;
  box-sizing: border-box;
  max-width: 0;
  padding: 10px 16px;
  border-top: 1px solid #edeef3;
  color: #596078;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.attribute-table th:nth-child(1),
.attribute-table tbody td:nth-child(1) {
  width: 17%;
}
.attribute-table th:nth-child(2),
.attribute-table tbody td:nth-child(2) {
  width: 33%;
}
.attribute-table th:nth-child(3),
.attribute-table th:nth-child(4),
.attribute-table tbody td:nth-child(3),
.attribute-table tbody td:nth-child(4) {
  width: 20%;
}
.attribute-table th:nth-child(5),
.attribute-table tbody td:nth-child(5) {
  width: 10%;
}
.attribute-table th:nth-child(5) {
  text-align: center;
}
.attribute-table .attribute-key {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.attribute-table .attribute-value {
  overflow: hidden;
  color: #171b2b;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.attribute-table .attribute-date {
  color: #727787;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  white-space: nowrap;
}
.attribute-actions-heading {
  text-align: center;
}
.attribute-row-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}
.attribute-action {
  display: grid;
  width: 25px;
  height: 28px;
  place-items: center;
  border: 0;
  background: transparent;
  color: #727787;
  cursor: pointer;
}
.attribute-action:hover {
  color: #4f46c7;
}
.attribute-action svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.4;
}
.attribute-action.delete-attribute-action:hover {
  color: #b42318;
}
.attribute-table tfoot td {
  height: 49px;
  padding: 0 16px;
  background: #fafafc;
  color: #727787;
  font-size: 12px;
}
.attribute-table-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.attribute-table-footer strong {
  color: #202233;
  font-weight: 600;
}
.attribute-pagination {
  display: flex;
  align-items: center;
  gap: 4px;
}
.attribute-pagination button {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: #596078;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.attribute-pagination button:hover:not(:disabled),
.attribute-pagination button.is-current {
  border-color: rgb(79 70 199 / 22%);
  background: #f0effb;
  color: #4f46c7;
}
.attribute-pagination button:disabled {
  color: #a4a8b4;
  cursor: not-allowed;
}
.attribute-pagination svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.4;
}
.attribute-state,
.attribute-empty {
  display: flex;
  min-height: 170px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #727787;
  font-size: 13px;
}
.attribute-empty {
  flex-direction: column;
  gap: 6px;
}
.attribute-empty strong {
  color: #202233;
  font-size: 14px;
}
.attribute-empty span {
  color: #727787;
  font-size: 12px;
}
.attribute-info-banner {
  display: flex;
  min-height: 65px;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid rgb(79 70 199 / 15%);
  border-radius: 8px;
  background: rgb(240 239 251 / 60%);
  color: #596078;
}
.attribute-info-icon {
  display: grid;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  place-items: center;
  border: 1.4px solid #4f46c7;
  border-radius: 50%;
  color: #4f46c7;
  font-family: Georgia, serif;
  font-size: 11px;
  font-weight: 600;
}
.attribute-info-banner p {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
}
.attribute-editor-backdrop {
  position: fixed;
  z-index: 40;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgb(25 28 42 / 42%);
  backdrop-filter: blur(2px);
}
.attribute-editor {
  width: min(480px, 100%);
  padding: 24px;
  border: 1px solid #dde0e7;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 24px 60px rgb(22 24 38 / 22%);
}
.attribute-editor-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 22px;
}
.attribute-editor-heading h3 {
  margin: 0;
  color: #202233;
  font-size: 18px;
}
.attribute-editor-heading p {
  margin: 5px 0 0;
  color: #727787;
  font-size: 12px;
  text-transform: capitalize;
}
.attribute-editor-heading > button {
  width: 28px;
  height: 28px;
  border: 0;
  background: transparent;
  color: #727787;
  font-size: 23px;
  cursor: pointer;
}
.attribute-editor-field {
  display: grid;
  gap: 8px;
  margin-top: 16px;
  color: #202233;
  font-size: 13px;
  font-weight: 600;
}
.attribute-editor-field > span {
  display: inline;
  color: #727787;
  font-size: 11px;
  font-weight: 400;
}
.attribute-editor-field input,
.attribute-editor-field textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 11px 12px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 13px;
}
.attribute-editor-field input:focus,
.attribute-editor-field textarea:focus {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.attribute-editor-field input:disabled {
  background: #f8fafc;
  color: #727787;
}
.attribute-editor-field textarea {
  min-height: 112px;
  resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.attribute-editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 22px;
}
.attribute-editor-actions button:disabled {
  cursor: not-allowed;
  opacity: 0.7;
}
.attributes-footer .save-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.attributes-footer .save-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}
.form-column {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.field-group label,
.owner-label-line > label {
  display: block;
  margin-bottom: 9px;
  color: #202233;
  font-size: 14px;
  font-weight: 600;
}
.input-shell {
  display: flex;
  height: 48px;
  align-items: center;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #f8fafc;
}
.input-shell:focus-within {
  border-color: #645ce0;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 12%);
}
.input-shell input {
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0 16px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #202233;
  font-size: 14px;
}
.input-shell input:disabled {
  opacity: 1;
  color: #202233;
  -webkit-text-fill-color: #202233;
}
.readonly-shell input {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
}
.field-action {
  width: 44px;
  height: 42px;
}
.field-action svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.55;
}
.token-group small,
.owner-group > small {
  display: block;
  margin-top: 8px;
  color: #727787;
  font-size: 12px;
}
.owner-group {
  margin-top: 1px;
  padding-top: 24px;
  border-top: 1px solid #edeef3;
}
.owner-label-line {
  display: flex;
  min-height: 20px;
  align-items: center;
  gap: 10px;
  margin-bottom: 9px;
}
.owner-label-line > label {
  margin: 0;
}
.admin-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 4px;
  background: #f0effb;
  color: #4f46c7;
  font-size: 12px;
}
.admin-badge svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.3;
}
.owner-select-wrap {
  position: relative;
  min-height: 66px;
  border: 1px solid #d5dae5;
  border-radius: 8px;
  background: #fff;
}
.owner-select-wrap.is-open {
  border-color: #4f46c7;
  box-shadow: 0 0 0 3px rgb(79 70 199 / 14%);
}
.owner-trigger {
  display: flex;
  width: 100%;
  min-height: 64px;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.owner-trigger:disabled {
  cursor: not-allowed;
}
.owner-menu {
  position: absolute;
  z-index: 8;
  right: -1px;
  bottom: calc(100% + 8px);
  left: -1px;
  overflow: hidden;
  border: 1px solid #d5dae5;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 18px 34px rgb(22 24 38 / 18%);
}
.owner-search-wrap {
  display: flex;
  height: 54px;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  border-bottom: 1px solid #edeef3;
  background: #fcfcfd;
}
.owner-search-wrap svg {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-width: 1.5;
}
.owner-search-wrap input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: 1px solid #4f46c7;
  border-radius: 7px;
  outline: 0;
  background: #fff;
  color: #202233;
  font: inherit;
  font-size: 12px;
}
.owner-search-wrap input::placeholder {
  color: #727787;
}
.owner-options {
  display: grid;
  max-height: 225px;
  gap: 2px;
  overflow-y: auto;
  padding: 6px;
}
.owner-option {
  display: flex;
  min-width: 0;
  min-height: 54px;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #202233;
  text-align: left;
  cursor: pointer;
}
.owner-option:hover,
.owner-option.is-selected {
  background: #f0effb;
}
.owner-option .owner-avatar {
  width: 32px;
  height: 32px;
  background: #f0effb;
  color: #4f46c7;
}
.owner-option.avatar-tone-1 .owner-avatar {
  background: #f3e8ff;
  color: #9333ea;
}
.owner-option.avatar-tone-2 .owner-avatar {
  background: #d1fae5;
  color: #047857;
}
.owner-option.avatar-tone-3 .owner-avatar {
  background: #fef3c7;
  color: #b45309;
}
.owner-option .owner-copy {
  flex: 1;
}
.owner-option .owner-copy strong {
  font-size: 12px;
  font-weight: 600;
}
.owner-option .owner-copy small {
  font-size: 11px;
}
.owner-current-badge {
  padding: 3px 6px;
  border: 1px solid rgb(79 70 199 / 18%);
  border-radius: 4px;
  background: #fff;
  color: #4f46c7;
  font-size: 10px;
}
.owner-role-label {
  color: #727787;
  font-size: 11px;
}
.owner-option-check {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: #4f46c7;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.owner-list-message {
  display: flex;
  min-height: 72px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  color: #727787;
  font-size: 12px;
}
.owner-list-message .spinner {
  width: 14px;
  height: 14px;
}
.owner-avatar {
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
  background: #f0effb;
  color: #4f46c7;
  font-size: 12px;
  font-weight: 600;
}
.owner-copy {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.owner-copy strong {
  overflow: hidden;
  color: #202233;
  font-size: 14px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.owner-copy small {
  color: #727787;
  font-size: 12px;
}
.owner-chevron {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  margin-left: auto;
  fill: none;
  stroke: #727787;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}
.help-column {
  display: flex;
  flex-direction: column;
  gap: 49px;
  padding-top: 25px;
}
.help-column p {
  display: flex;
  box-sizing: border-box;
  min-height: 48px;
  align-items: center;
  gap: 12px;
  margin: 0;
  color: #727787;
  font-size: 14px;
  line-height: 1.6;
}
.help-column .owner-help {
  min-height: 141px;
  margin-top: 6px;
  padding-top: 30px;
  border-top: 1px solid #edeef3;
}
.info-icon {
  display: inline-grid;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  place-items: center;
  border: 1.5px solid #727787;
  border-radius: 50%;
  color: #727787;
  font-family: Georgia, serif;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}
.modal-loading {
  display: flex;
  min-height: 300px;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #727787;
  font-size: 14px;
}
.spinner {
  width: 18px;
  height: 18px;
  border: 2px solid #e4e3f3;
  border-top-color: #4f46c7;
  border-radius: 50%;
  animation: spin 0.75s linear infinite;
}
.modal-error {
  margin: 0 0 18px;
  padding: 10px 12px;
  border-radius: 6px;
  background: #fff2f0;
  color: #b42318;
  font-size: 13px;
}
.modal-footer {
  display: flex;
  min-height: 82px;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 28px;
  border-top: 1px solid #edeef3;
  background: #fcfcfe;
}
.feedback-message {
  color: #23845b;
  font-size: 13px;
}
.footer-actions {
  display: flex;
  gap: 12px;
  margin-left: auto;
}
.cancel-button,
.save-button {
  min-height: 42px;
  padding: 0 20px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.cancel-button {
  border: 1px solid #d5dae5;
  background: #fff;
  color: #202233;
}
.save-button {
  border: 1px solid #4f46c7;
  background: #4f46c7;
  color: #fff;
  font-weight: 600;
}
.save-button:disabled {
  border-color: #aaa6e6;
  background: #aaa6e6;
  cursor: not-allowed;
}
.cancel-button:hover {
  border-color: #aaa6e6;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 700px) {
  .modal-backdrop {
    place-items: start center;
    padding: 14px;
  }
  .device-modal {
    height: calc(100vh - 28px);
    max-height: calc(100vh - 28px);
  }
  .modal-header {
    gap: 12px;
    padding: 18px;
  }
  .title-line h2 {
    font-size: 17px;
  }
  .modal-heading p {
    font-size: 12px;
  }
  .modal-tabs {
    gap: 0;
    overflow-x: auto;
    padding: 0 14px;
  }
  .tab-button {
    min-width: 76px;
    padding: 0 10px;
    font-size: 13px;
  }
  .modal-content {
    padding: 20px 18px;
  }
  .attributes-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 14px;
  }
  .telemetry-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 14px;
  }
  .scope-field {
    width: 100%;
  }
  .telemetry-view-field {
    width: 100%;
  }
  .attribute-tools {
    width: 100%;
  }
  .attribute-search {
    width: auto;
    flex: 1;
  }
  .attribute-table-wrap {
    overflow-x: auto;
  }
  .attribute-table {
    min-width: 760px;
  }
  .attribute-info-banner {
    align-items: flex-start;
  }
  .history-range {
    flex-wrap: wrap;
  }
  .history-range label {
    flex-basis: calc(50% - 6px);
  }
  .general-form {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .help-column {
    display: none;
  }
  .modal-footer {
    min-height: 70px;
    padding: 12px 18px;
  }
}
@media (max-width: 420px) {
  .modal-device-icon {
    width: 38px;
    height: 38px;
  }
  .device-state {
    padding: 3px 7px;
    font-size: 11px;
  }
  .footer-actions {
    gap: 8px;
  }
  .cancel-button,
  .save-button {
    padding: 0 12px;
    font-size: 13px;
  }
  .attribute-table-footer {
    align-items: flex-start;
    flex-direction: column;
    padding: 10px 0;
  }
  .attribute-editor {
    padding: 18px;
  }
  .telemetry-history-dialog {
    padding: 18px;
  }
  .history-range label {
    flex-basis: 100%;
  }
  .history-range .save-button {
    width: 100%;
  }
}
</style>

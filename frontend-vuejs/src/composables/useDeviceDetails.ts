import { apiRequest } from '@/services/api'
import type { AttributeScope, DeviceAttribute, DeviceDetails, TelemetryPoint } from '@/types/device'
import type { UserProfile } from '@/types/user'
import { computed, reactive, watch } from 'vue'

type DeviceTab = 'general' | 'attributes' | 'telemetry'

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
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
            string | number | undefined,
        },
      ]
    })
  }

  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>
  if (record.attributes && typeof record.attributes === 'object') {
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
          string | number | undefined,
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
            string | number | undefined,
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
      return normalizeTelemetryHistory(JSON.parse(payload) as unknown, metricName)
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

function toDateTimeLocal(date: Date): string {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return offsetDate.toISOString().slice(0, 16)
}

export function useDeviceDetails(deviceId: string) {
  const state = reactive({
    device: null as DeviceDetails | null,
    currentOwner: null as UserProfile | null,
    ownerUsers: [] as UserProfile[],
    selectedOwnerId: '',
    deviceName: '',
    isLoading: true,
    isSaving: false,
    isLoadingUsers: false,
    usersLoaded: false,
    isEditingName: false,
    errorMessage: '',
    ownerError: '',
    feedback: '',
    statusMessage: '',
    attributeScope: 'CLIENT' as AttributeScope,
    attributes: [] as DeviceAttribute[],
    isLoadingAttributes: false,
    isSavingAttribute: false,
    isDeletingAttribute: false,
    attributeError: '',
    attributeNotice: '',
    attributeFilter: '',
    attributePage: 1,
    attributePageSize: 4,
    attributeDialogMode: null as 'create' | 'edit' | null,
    attributeEditingKey: '',
    attributeKeyInput: '',
    attributeValueInput: '',
    telemetryPoints: [] as TelemetryPoint[],
    isLoadingTelemetry: false,
    isSavingTelemetry: false,
    telemetryError: '',
    telemetryNotice: '',
    telemetryDialogOpen: false,
    telemetryKeyInput: '',
    telemetryValueInput: '',
    telemetryFilter: '',
    telemetryPage: 1,
    telemetryPageSize: 4,
    historyPoint: null as TelemetryPoint | null,
    historyPoints: [] as TelemetryPoint[],
    isLoadingHistory: false,
    historyError: '',
    historyStartDate: '',
    historyEndDate: '',
  })

  const hasChanges = computed(
    () =>
      state.deviceName.trim() !== (state.device?.name || '') ||
      state.selectedOwnerId !== (state.device?.userId || ''),
  )
  const isOnline = computed(() => state.device?.status.toLowerCase() === 'online')
  const selectedOwner = computed(
    () =>
      state.ownerUsers.find((user) => user.id === state.selectedOwnerId) ||
      (state.currentOwner?.id === state.selectedOwnerId ? state.currentOwner : null),
  )
  const ownerName = computed(() => {
    if (!state.device) return 'Loading owner…'
    return selectedOwner.value?.name || `User ${state.selectedOwnerId || state.device.userId}`
  })
  const ownerEmail = computed(() => selectedOwner.value?.email || 'Owner account')
  const filteredAttributes = computed(() => {
    const search = state.attributeFilter.trim().toLowerCase()
    return state.attributes.filter(
      (attribute) =>
        !search ||
        `${attribute.key} ${formatValue(attribute.value)}`.toLowerCase().includes(search),
    )
  })
  const visibleAttributes = computed(() => {
    const start = (state.attributePage - 1) * state.attributePageSize
    return filteredAttributes.value.slice(start, start + state.attributePageSize)
  })
  const attributeTotalPages = computed(() =>
    Math.max(1, Math.ceil(filteredAttributes.value.length / state.attributePageSize)),
  )
  const attributePageNumbers = computed(() => {
    const start = Math.max(1, Math.min(state.attributePage - 1, attributeTotalPages.value - 2))
    return Array.from(
      { length: Math.min(attributeTotalPages.value, 3) },
      (_, index) => start + index,
    )
  })
  const attributeRangeStart = computed(() =>
    filteredAttributes.value.length ? (state.attributePage - 1) * state.attributePageSize + 1 : 0,
  )
  const attributeRangeEnd = computed(() =>
    Math.min(state.attributePage * state.attributePageSize, filteredAttributes.value.length),
  )
  const filteredTelemetry = computed(() => {
    const search = state.telemetryFilter.trim().toLowerCase()
    return state.telemetryPoints.filter(
      (point) =>
        !search || `${point.metricName} ${formatValue(point.value)}`.toLowerCase().includes(search),
    )
  })
  const visibleTelemetry = computed(() => {
    const start = (state.telemetryPage - 1) * state.telemetryPageSize
    return filteredTelemetry.value.slice(start, start + state.telemetryPageSize)
  })
  const telemetryTotalPages = computed(() =>
    Math.max(1, Math.ceil(filteredTelemetry.value.length / state.telemetryPageSize)),
  )
  const telemetryPageNumbers = computed(() => {
    const start = Math.max(1, Math.min(state.telemetryPage - 1, telemetryTotalPages.value - 2))
    return Array.from(
      { length: Math.min(telemetryTotalPages.value, 3) },
      (_, index) => start + index,
    )
  })
  const telemetryRangeStart = computed(() =>
    filteredTelemetry.value.length ? (state.telemetryPage - 1) * state.telemetryPageSize + 1 : 0,
  )
  const telemetryRangeEnd = computed(() =>
    Math.min(state.telemetryPage * state.telemetryPageSize, filteredTelemetry.value.length),
  )
  const attributeScopeHelp = computed(() => {
    if (state.attributeScope === 'CLIENT') {
      return 'Client attributes are reported directly by the physical device and are read-only from the cloud dashboard. Switch to Shared Attributes to push configuration down to the device.'
    }
    if (state.attributeScope === 'SHARED') {
      return 'Shared attributes can be updated from the cloud dashboard and synchronized with the physical device.'
    }
    return 'Server attributes are managed by the platform and are not pushed to the physical device. Use Shared Attributes for device configuration.'
  })

  function formatDate(value?: string | number): string {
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
    const dateParts = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ]
    const timeParts = [
      String(date.getHours()).padStart(2, '0'),
      String(date.getMinutes()).padStart(2, '0'),
      String(date.getSeconds()).padStart(2, '0'),
    ]
    return `${dateParts.join('-')} ${timeParts.join(':')}`
  }

  async function loadDevice(): Promise<void> {
    state.isLoading = true
    state.errorMessage = ''
    try {
      const response = await apiRequest<DeviceDetails>(`/devices/${encodeURIComponent(deviceId)}`)
      if (!response.data) throw new Error('Device details were not returned by the server.')
      state.device = response.data
      state.deviceName = response.data.name
      state.selectedOwnerId = response.data.userId
      try {
        const ownerResponse = await apiRequest<UserProfile>(
          `/users/${encodeURIComponent(response.data.userId)}`,
        )
        state.currentOwner = ownerResponse.data || null
        if (state.currentOwner) state.ownerUsers = [state.currentOwner]
      } catch {
        // Device details remain usable when owner details are unavailable.
      }
    } catch (error) {
      state.errorMessage = error instanceof Error ? error.message : 'Unable to load device details.'
    } finally {
      state.isLoading = false
    }
  }

  async function loadOwnerUsers(): Promise<void> {
    if (state.usersLoaded || state.isLoadingUsers) return
    state.isLoadingUsers = true
    state.ownerError = ''
    try {
      const users: UserProfile[] = []
      const loadedIds = new Set<string>()
      let lastId = ''
      let canLoadMore = true
      while (canLoadMore) {
        const query = new URLSearchParams({ limit: '10' })
        if (lastId) query.set('lastId', lastId)
        const response = await apiRequest<UserProfile[]>(`/users?${query.toString()}`)
        const pageUsers = response.data || []
        for (const user of pageUsers) {
          if (!loadedIds.has(user.id)) {
            users.push(user)
            loadedIds.add(user.id)
          }
        }
        const nextLastId = pageUsers.at(-1)?.id || ''
        canLoadMore = Boolean(response.pagination?.canNext && nextLastId && nextLastId !== lastId)
        lastId = nextLastId
      }
      state.ownerUsers = users
      if (state.currentOwner && !users.some((user) => user.id === state.currentOwner?.id)) {
        state.ownerUsers.unshift(state.currentOwner)
      }
      state.usersLoaded = true
    } catch (error) {
      state.ownerError = error instanceof Error ? error.message : 'Unable to load users.'
    } finally {
      state.isLoadingUsers = false
    }
  }

  async function loadAttributes(): Promise<void> {
    if (!state.device) return
    state.isLoadingAttributes = true
    state.attributeError = ''
    try {
      const response = await apiRequest<unknown>(
        `/attributes/${state.attributeScope}/devices/${encodeURIComponent(state.device.id)}`,
      )
      state.attributes = normalizeAttributes(response.data)
      state.attributePage = 1
    } catch (error) {
      state.attributeError = error instanceof Error ? error.message : 'Unable to load attributes.'
    } finally {
      state.isLoadingAttributes = false
    }
  }

  async function loadTelemetry(): Promise<void> {
    if (!state.device) return
    state.isLoadingTelemetry = true
    state.telemetryError = ''
    try {
      const response = await apiRequest<unknown>(
        `/telemetry/devices/${encodeURIComponent(state.device.id)}/latest`,
      )
      state.telemetryPoints = normalizeTelemetry(response.data)
      state.telemetryPage = 1
    } catch (error) {
      state.telemetryError = error instanceof Error ? error.message : 'Unable to load telemetry.'
    } finally {
      state.isLoadingTelemetry = false
    }
  }

  async function loadTelemetryHistory(): Promise<void> {
    if (!state.device || !state.historyPoint) return
    const startTs = Date.parse(state.historyStartDate)
    const endTs = Date.parse(state.historyEndDate)
    if (!Number.isFinite(startTs) || !Number.isFinite(endTs) || startTs >= endTs) {
      state.historyError = 'Choose a valid time range. The start must be before the end.'
      return
    }
    state.isLoadingHistory = true
    state.historyError = ''
    try {
      const query = new URLSearchParams({
        startTs: String(startTs),
        endTs: String(endTs),
        metricName: state.historyPoint.metricName,
      })
      const response = await apiRequest<unknown>(
        `/telemetry/devices/${encodeURIComponent(state.device.id)}/history?${query.toString()}`,
      )
      state.historyPoints = normalizeTelemetryHistory(response.data, state.historyPoint.metricName)
    } catch (error) {
      state.historyError =
        error instanceof Error ? error.message : 'Unable to load telemetry history.'
    } finally {
      state.isLoadingHistory = false
    }
  }

  function openTelemetryHistory(point: TelemetryPoint): void {
    state.historyPoint = point
    state.historyPoints = []
    state.historyError = ''
    const end = new Date()
    state.historyEndDate = toDateTimeLocal(end)
    state.historyStartDate = toDateTimeLocal(new Date(end.getTime() - 24 * 60 * 60 * 1000))
    void loadTelemetryHistory()
  }

  function closeTelemetryHistory(): void {
    if (!state.isLoadingHistory) state.historyPoint = null
  }

  function selectTab(tab: DeviceTab): void {
    if (tab === 'attributes' && state.device) void loadAttributes()
    if (tab === 'telemetry' && state.device) void loadTelemetry()
  }

  function changeAttributeScope(scope: string): void {
    state.attributeScope = scope as AttributeScope
    state.attributePage = 1
    void loadAttributes()
  }

  function openAttributeEditor(attribute?: DeviceAttribute): void {
    state.attributeDialogMode = attribute ? 'edit' : 'create'
    state.attributeEditingKey = attribute?.key || ''
    state.attributeKeyInput = attribute?.key || ''
    state.attributeValueInput = attribute ? formatValue(attribute.value) : ''
    state.attributeError = ''
  }

  function closeAttributeEditor(): void {
    if (state.isSavingAttribute) return
    state.attributeDialogMode = null
    state.attributeEditingKey = ''
  }

  async function saveAttribute(): Promise<void> {
    const key = state.attributeKeyInput.trim()
    if (!key) {
      state.attributeError = 'Enter a metric name.'
      return
    }
    let value: unknown = state.attributeValueInput
    if (state.attributeValueInput.trim()) {
      try {
        value = JSON.parse(state.attributeValueInput) as unknown
      } catch {
        // Plain text values are valid attribute values too.
      }
    }
    state.isSavingAttribute = true
    state.attributeError = ''
    try {
      await apiRequest(
        `/attributes/${state.attributeScope}/devices/${encodeURIComponent(state.device?.id || deviceId)}`,
        {
          method: 'POST',
          body: JSON.stringify({ data: { [key]: value } }),
        },
      )
      state.attributeDialogMode = null
      state.attributeNotice = state.attributeEditingKey ? 'Attribute updated.' : 'Attribute added.'
      await loadAttributes()
    } catch (error) {
      state.attributeError =
        error instanceof Error ? error.message : 'Unable to save this attribute.'
    } finally {
      state.isSavingAttribute = false
      window.setTimeout(() => (state.attributeNotice = ''), 2600)
    }
  }

  async function deleteAttribute(attribute: DeviceAttribute): Promise<boolean> {
    state.isDeletingAttribute = true
    state.attributeError = ''
    try {
      const query = new URLSearchParams({ metricName: attribute.key })
      await apiRequest(
        `/attributes/${state.attributeScope}/devices/${encodeURIComponent(state.device?.id || deviceId)}?${query.toString()}`,
        { method: 'DELETE' },
      )
      state.attributeNotice = 'Attribute deleted.'
      await loadAttributes()
      window.setTimeout(() => (state.attributeNotice = ''), 2600)
      return true
    } catch (error) {
      state.attributeError =
        error instanceof Error ? error.message : 'Unable to delete this attribute.'
      return false
    } finally {
      state.isDeletingAttribute = false
    }
  }

  async function copyAttributeValue(value: unknown): Promise<void> {
    try {
      await navigator.clipboard.writeText(formatValue(value))
      state.attributeNotice = 'Attribute value copied.'
    } catch {
      state.attributeError = 'Unable to copy the attribute value.'
    }
    window.setTimeout(() => (state.attributeNotice = ''), 2600)
  }

  async function copyTelemetryValue(value: unknown): Promise<void> {
    try {
      await navigator.clipboard.writeText(formatValue(value))
      state.telemetryNotice = 'Telemetry value copied.'
    } catch {
      state.telemetryError = 'Unable to copy the telemetry value.'
    }
    window.setTimeout(() => (state.telemetryNotice = ''), 2600)
  }

  function openTelemetryEditor(): void {
    state.telemetryDialogOpen = true
    state.telemetryKeyInput = ''
    state.telemetryValueInput = ''
    state.telemetryError = ''
  }

  function setTelemetryKeyInput(value: string): void {
    state.telemetryKeyInput = value
  }

  function setTelemetryValueInput(value: string): void {
    state.telemetryValueInput = value
  }

  function closeTelemetryEditor(): void {
    if (state.isSavingTelemetry) return
    state.telemetryDialogOpen = false
  }

  async function saveTelemetry(): Promise<void> {
    const key = state.telemetryKeyInput.trim()
    if (!key) {
      state.telemetryError = 'Enter a metric name.'
      return
    }

    let value: unknown = state.telemetryValueInput
    if (state.telemetryValueInput.trim()) {
      try {
        value = JSON.parse(state.telemetryValueInput) as unknown
      } catch {
        // Plain text values are valid telemetry values too.
      }
    }

    state.isSavingTelemetry = true
    state.telemetryError = ''
    try {
      await apiRequest(`/telemetry/devices/${encodeURIComponent(state.device?.id || deviceId)}`, {
        method: 'POST',
        body: JSON.stringify({ data: { [key]: value } }),
      })
      state.telemetryDialogOpen = false
      state.telemetryNotice = 'Telemetry sample added.'
      await loadTelemetry()
    } catch (error) {
      state.telemetryError = error instanceof Error ? error.message : 'Unable to add telemetry.'
    } finally {
      state.isSavingTelemetry = false
      window.setTimeout(() => (state.telemetryNotice = ''), 2600)
    }
  }

  async function saveChanges(): Promise<Pick<DeviceDetails, 'id' | 'name' | 'status'> | null> {
    if (!state.device || !hasChanges.value) return null
    const name = state.deviceName.trim()
    if (!name) {
      state.errorMessage = 'Device name cannot be empty.'
      return null
    }
    state.isSaving = true
    state.errorMessage = ''
    try {
      await apiRequest(`/devices/${encodeURIComponent(state.device.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, userId: state.selectedOwnerId }),
      })
      state.device.name = name
      state.device.userId = state.selectedOwnerId
      state.currentOwner = selectedOwner.value
      state.deviceName = name
      state.isEditingName = false
      state.statusMessage = 'Device changes saved.'
      return { id: state.device.id, name, status: state.device.status }
    } catch (error) {
      state.errorMessage = error instanceof Error ? error.message : 'Unable to save device changes.'
      return null
    } finally {
      state.isSaving = false
    }
  }

  watch(
    () => state.attributeFilter,
    () => {
      state.attributePage = 1
    },
  )
  watch(
    () => state.telemetryFilter,
    () => {
      state.telemetryPage = 1
    },
  )

  void loadDevice()

  return reactive(
    Object.assign(state, {
      hasChanges,
      isOnline,
      selectedOwner,
      ownerName,
      ownerEmail,
      filteredAttributes,
      visibleAttributes,
      attributeTotalPages,
      attributePageNumbers,
      attributeRangeStart,
      attributeRangeEnd,
      filteredTelemetry,
      visibleTelemetry,
      telemetryTotalPages,
      telemetryPageNumbers,
      telemetryRangeStart,
      telemetryRangeEnd,
      attributeScopeHelp,
      formatValue,
      formatDate,
      loadDevice,
      loadOwnerUsers,
      loadAttributes,
      loadTelemetry,
      loadTelemetryHistory,
      openTelemetryHistory,
      closeTelemetryHistory,
      selectTab,
      changeAttributeScope,
      openAttributeEditor,
      closeAttributeEditor,
      saveAttribute,
      deleteAttribute,
      copyAttributeValue,
      copyTelemetryValue,
      openTelemetryEditor,
      setTelemetryKeyInput,
      setTelemetryValueInput,
      closeTelemetryEditor,
      saveTelemetry,
      saveChanges,
    }),
  )
}

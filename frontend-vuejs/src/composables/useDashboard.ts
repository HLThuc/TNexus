import { apiRequest, unwrapData } from '@/services/api'
import { getDashboard, getDashboards, updateDashboard } from '@/services/dashboards'
import {
  WIDGET_LIBRARY,
  defaultScope,
  normalizeScope,
  scopesForWidget,
  type DashboardConfig,
  type DashboardSummary,
  type DashboardWidget,
  type DashboardWidgetConfig,
  type DeviceOption,
  type GridLayoutItem,
  type WidgetScope,
  type WidgetTarget,
  type WidgetType,
} from '@/types/dashboard'
import { computed, ref } from 'vue'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function useDashboard() {
  const widgets = ref<DashboardWidget[]>([])
  const dashboard = ref<DashboardConfig | null>(null)
  const dashboards = ref<DashboardSummary[]>([])
  const dashboardKeyword = ref('')
  const isLoadingDashboardList = ref(false)
  const isLoadingMoreDashboards = ref(false)
  const hasMoreDashboards = ref(false)
  const devices = ref<DeviceOption[]>([])
  const gridLayout = ref<GridLayoutItem[]>([])
  const gridInstance = ref(0)
  const isLoading = ref(true)
  const isSaving = ref(false)
  const isEditing = ref(false)
  const isPreviewing = ref(false)
  const isConfigOpen = ref(false)
  const selectedWidget = ref<DashboardWidget | null>(null)
  const errorMessage = ref('')
  const statusMessage = ref('')
  const isEmpty = computed(() => widgets.value.length === 0)
  let nextWidgetId = 1
  let dashboardListRequestId = 0
  let dashboardSnapshot: { widgets: DashboardWidget[]; config: DashboardConfig | null } | null =
    null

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
    // Avoid replacing reactive layout objects on each WebSocket-driven render outside edit mode.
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

  function makeWidget(type: WidgetType, x?: number, y?: number): DashboardWidget {
    const definition = WIDGET_LIBRARY.find((item) => item.type === type) ?? WIDGET_LIBRARY[0]!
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

  function addWidget(type: WidgetType): void {
    const widget = makeWidget(type)
    widgets.value.push(widget)
    gridLayout.value = [...gridLayout.value, ...layoutFromWidgets([widget])]
  }

  function addWidgetAt(type: WidgetType, x: number, y: number): void {
    const definition = WIDGET_LIBRARY.find((item) => item.type === type) ?? WIDGET_LIBRARY[0]!
    const widget = makeWidget(type, Math.max(0, Math.min(x, 12 - definition.width)), Math.max(0, y))
    widget.layout.width = Math.min(widget.layout.width, 12 - widget.layout.x)
    widgets.value.push(widget)
    gridLayout.value = [...gridLayout.value, ...layoutFromWidgets([widget])]
  }

  function removeWidget(widget: DashboardWidget): void {
    widgets.value = widgets.value.filter((candidate) => candidate !== widget)
    gridLayout.value = gridLayout.value.filter((item) => item.i !== widget.id)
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

  function syncDashboardSummary(): void {
    const saved = dashboard.value
    if (!saved?.id) return
    const summary = dashboards.value.find((item) => item.id === saved.id)
    if (summary) {
      summary.userId = saved.userId ?? summary.userId
      summary.name = saved.name ?? summary.name
      summary.isDefault = saved.isDefault ?? summary.isDefault
    }
  }

  async function loadDashboardList(keyword = '', append = false): Promise<void> {
    if (append && (isLoadingMoreDashboards.value || !hasMoreDashboards.value)) return
    const requestId = ++dashboardListRequestId
    const cursor = append ? (dashboards.value.at(-1)?.id ?? '') : ''
    dashboardKeyword.value = keyword
    if (append) isLoadingMoreDashboards.value = true
    else {
      isLoadingDashboardList.value = true
      dashboards.value = []
      hasMoreDashboards.value = false
    }
    try {
      const page = await getDashboards(keyword, cursor)
      if (requestId !== dashboardListRequestId) return
      const fetchedIds = new Set(dashboards.value.map((item) => item.id))
      const nextDashboards = append ? [...dashboards.value] : []
      for (const item of page.dashboards) {
        if (!fetchedIds.has(item.id)) nextDashboards.push(item)
      }
      dashboards.value = nextDashboards
      hasMoreDashboards.value = Boolean(page.pagination.hasNextPage)
    } catch (error) {
      if (requestId === dashboardListRequestId) {
        errorMessage.value = error instanceof Error ? error.message : 'Unable to load dashboards.'
      }
    } finally {
      if (requestId === dashboardListRequestId) {
        isLoadingDashboardList.value = false
        isLoadingMoreDashboards.value = false
      }
    }
  }

  async function applyDashboardDetail(
    detail: DashboardConfig,
    loadWidgetValues: () => Promise<void>,
  ): Promise<void> {
    dashboard.value = detail
    const summary = detail.id ? dashboards.value.find((item) => item.id === detail.id) : undefined
    if (summary) summary.isDefault = detail.isDefault ?? summary.isDefault
    nextWidgetId = 1
    widgets.value = Array.isArray(detail.presetConfig)
      ? clone(detail.presetConfig).map((widget) => {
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
    if (!detail.isCustom) await loadWidgetValues()
  }

  async function selectDashboard(
    id: string,
    loadWidgetValues: () => Promise<void> = async () => {},
  ): Promise<void> {
    isLoading.value = true
    errorMessage.value = ''
    isPreviewing.value = false
    isEditing.value = false
    statusMessage.value = ''
    try {
      await applyDashboardDetail(await getDashboard(id), loadWidgetValues)
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : 'Unable to load the dashboard.'
    } finally {
      isLoading.value = false
    }
  }

  async function loadDashboard(
    loadWidgetValues: () => Promise<void> = async () => {},
  ): Promise<void> {
    isLoading.value = true
    errorMessage.value = ''
    try {
      await loadDashboardList('', false)
      const preferredDashboard =
        dashboards.value.find((item) => item.isDefault) ?? dashboards.value[0]
      if (preferredDashboard) await selectDashboard(preferredDashboard.id, loadWidgetValues)
      else {
        dashboard.value = null
        widgets.value = []
        gridLayout.value = []
      }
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
        userId: dashboard.value?.userId,
        name: dashboard.value?.name || 'My dashboard',
        isCustom: false,
        isDefault: dashboard.value?.isDefault ?? false,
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
        customHtml: dashboard.value?.customHtml ?? null,
      }
      const dashboardId = dashboard.value?.id
      if (!dashboardId) throw new Error('Save this dashboard after selecting a dashboard ID.')
      await updateDashboard(dashboardId, payload)
      dashboard.value = { ...dashboard.value, ...payload }
      syncDashboardSummary()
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

  async function saveCustomDashboard(customHtml: string): Promise<void> {
    if (isSaving.value) return
    isSaving.value = true
    errorMessage.value = ''
    try {
      const payload: DashboardConfig = {
        userId: dashboard.value?.userId,
        name: dashboard.value?.name || 'My dashboard',
        isCustom: true,
        isDefault: dashboard.value?.isDefault ?? false,
        presetConfig: dashboard.value?.presetConfig
          ? clone(dashboard.value.presetConfig)
          : (dashboard.value?.presetConfig ?? null),
        customHtml,
      }
      const dashboardId = dashboard.value?.id
      if (!dashboardId) throw new Error('Save this dashboard after selecting a dashboard ID.')
      await updateDashboard(dashboardId, payload)
      dashboard.value = { ...dashboard.value, ...payload }
      syncDashboardSummary()
      dashboardSnapshot = null
      isEditing.value = false
      isPreviewing.value = false
      statusMessage.value = 'Custom dashboard saved.'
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

  return {
    widgets,
    dashboard,
    dashboards,
    dashboardKeyword,
    isLoadingDashboardList,
    isLoadingMoreDashboards,
    hasMoreDashboards,
    devices: devices,
    gridLayout,
    gridInstance,
    isLoading,
    isSaving,
    isEditing,
    isPreviewing,
    isConfigOpen,
    selectedWidget,
    errorMessage,
    statusMessage,
    isEmpty,
    layoutFromWidgets,
    syncGridLayout,
    makeWidget,
    addWidget,
    addWidgetAt,
    removeWidget,
    beginEdit,
    cancelEdit,
    showPreview,
    backToEdit,
    loadDashboard,
    loadDashboardList,
    selectDashboard,
    saveDashboard,
    saveCustomDashboard,
    openConfig,
    closeConfig,
  }
}

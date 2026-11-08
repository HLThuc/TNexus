import {
  EDITOR_WIDGET_LIBRARY,
  type DashboardEditorMode,
  type DashboardEditorWidget,
  type EditorWidgetType,
} from '@/types/dashboardEditor'
import { computed, ref } from 'vue'

type DashboardSnapshot = {
  mode: DashboardEditorMode
  widgets: DashboardEditorWidget[]
  customHtml: string
  nextWidgetId: number
}

export function useDashboardEditor() {
  const widgets = ref<DashboardEditorWidget[]>([])
  const dashboardMode = ref<DashboardEditorMode>('preset')
  const editingMode = ref<DashboardEditorMode | null>(null)
  const previewMode = ref<DashboardEditorMode>('preset')
  const customHtml = ref('')
  const isPreviewing = ref(false)
  const nextWidgetId = ref(1)
  const saveNotice = ref('')
  const isCancelDialogOpen = ref(false)
  const isEditing = computed(() => editingMode.value !== null)
  const activeViewMode = computed(() =>
    isPreviewing.value ? previewMode.value : dashboardMode.value,
  )
  const sandboxedHtml = computed(
    () =>
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">${customHtml.value}`,
  )

  function addWidget(type: EditorWidgetType): void {
    if (editingMode.value !== 'preset') return
    widgets.value.push({
      id: nextWidgetId.value++,
      type,
      enabled: false,
      value: '',
    })
  }

  function removeWidget(widgetId: number): void {
    widgets.value = widgets.value.filter((widget) => widget.id !== widgetId)
  }

  function startDragging(event: DragEvent, type: EditorWidgetType): void {
    if (editingMode.value !== 'preset') return
    event.dataTransfer?.setData('application/tnexus-widget', type)
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
  }

  function dropWidget(event: DragEvent): void {
    if (editingMode.value !== 'preset') return
    const type = event.dataTransfer?.getData('application/tnexus-widget') as EditorWidgetType
    if (EDITOR_WIDGET_LIBRARY.some((widget) => widget.type === type)) addWidget(type)
  }

  function saveDashboard(): void {
    if (editingMode.value) dashboardMode.value = editingMode.value
    editingMode.value = null
    isPreviewing.value = false
    editSnapshot = null
    saveNotice.value = `${dashboardMode.value === 'custom' ? 'Custom' : 'Preset'} dashboard saved in this session.`
  }

  function showDashboardPreview(): void {
    previewMode.value = editingMode.value ?? dashboardMode.value
    editingMode.value = null
    isPreviewing.value = true
    saveNotice.value = ''
  }

  function editDashboard(): void {
    if (!editSnapshot) {
      editSnapshot = {
        mode: dashboardMode.value,
        widgets: widgets.value.map((widget) => ({ ...widget })),
        customHtml: customHtml.value,
        nextWidgetId: nextWidgetId.value,
      }
    }
    editingMode.value = activeViewMode.value
    isPreviewing.value = false
    saveNotice.value = ''
  }

  function cancelDashboardEdit(): void {
    if (!editSnapshot) {
      isCancelDialogOpen.value = false
      editingMode.value = null
      isPreviewing.value = false
      return
    }

    dashboardMode.value = editSnapshot.mode
    widgets.value = editSnapshot.widgets.map((widget) => ({ ...widget }))
    customHtml.value = editSnapshot.customHtml
    nextWidgetId.value = editSnapshot.nextWidgetId
    editingMode.value = null
    isPreviewing.value = false
    previewMode.value = dashboardMode.value
    editSnapshot = null
    saveNotice.value = ''
    isCancelDialogOpen.value = false
  }

  function toggleEditingMode(): void {
    if (!editingMode.value) return
    editingMode.value = editingMode.value === 'preset' ? 'custom' : 'preset'
  }

  let editSnapshot: DashboardSnapshot | null = null

  return {
    widgets,
    dashboardMode,
    editingMode,
    previewMode,
    customHtml,
    isPreviewing,
    saveNotice,
    isCancelDialogOpen,
    isEditing,
    activeViewMode,
    sandboxedHtml,
    widgetLibrary: EDITOR_WIDGET_LIBRARY,
    addWidget,
    removeWidget,
    startDragging,
    dropWidget,
    saveDashboard,
    showDashboardPreview,
    editDashboard,
    cancelDashboardEdit,
    toggleEditingMode,
  }
}

export type EditorWidgetType =
  'action' | 'switch' | 'signal' | 'text-switch' | 'value' | 'send-value'
export type DashboardEditorMode = 'preset' | 'custom'
export type DashboardEditorWidget = {
  id: number
  type: EditorWidgetType
  enabled: boolean
  value: string
}
export type EditorWidgetDefinition = {
  type: EditorWidgetType
  label: string
  description: string
}

export const EDITOR_WIDGET_LIBRARY: EditorWidgetDefinition[] = [
  { type: 'action', label: 'Action Button', description: 'Trigger an action on a device' },
  { type: 'switch', label: 'Switch Button', description: 'Toggle a device attribute' },
  { type: 'signal', label: 'Signal LED', description: 'Show an attribute status' },
  { type: 'text-switch', label: 'Text Switch', description: 'Toggle with ON and OFF labels' },
  { type: 'value', label: 'Value', description: 'Display a telemetry value' },
  { type: 'send-value', label: 'Send Value', description: 'Send a value to a device' },
]

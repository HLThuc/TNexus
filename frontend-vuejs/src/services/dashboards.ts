import { apiRequest } from '@/services/api'
import type {
  DashboardConfig,
  DashboardCursorPagination,
  DashboardSummary,
} from '@/types/dashboard'

export type DashboardListPage = {
  dashboards: DashboardSummary[]
  pagination: DashboardCursorPagination
}

export async function getDashboards(
  keyword = '',
  lastId = '',
  limit = 10,
): Promise<DashboardListPage> {
  const query = new URLSearchParams({ limit: String(limit) })
  if (keyword.trim()) query.set('keyword', keyword.trim())
  if (lastId) query.set('lastId', lastId)

  const response = await apiRequest<DashboardSummary[]>(`/dashboards?${query.toString()}`)
  const dashboards = response.data ?? []
  const pagination = response.pagination as
    (typeof response.pagination & DashboardCursorPagination) | undefined

  return {
    dashboards,
    pagination: {
      limit: pagination?.limit ?? limit,
      lastId: pagination?.lastId ?? dashboards.at(-1)?.id ?? '',
      hasNextPage: pagination?.hasNextPage ?? dashboards.length === limit,
    },
  }
}

export async function getDashboard(id: string): Promise<DashboardConfig> {
  const response = await apiRequest<DashboardConfig>(`/dashboards/${encodeURIComponent(id)}`)
  return { ...(response.data ?? {}), id }
}

export async function createDashboard(payload: DashboardConfig): Promise<DashboardSummary> {
  const response = await apiRequest<DashboardSummary>('/dashboards', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return response.data as DashboardSummary
}

export async function updateDashboard(id: string, payload: DashboardConfig): Promise<void> {
  await apiRequest(`/dashboards/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export async function deleteDashboard(id: string): Promise<void> {
  await apiRequest(`/dashboards/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

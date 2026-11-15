import type { ApiResponse } from '@/services/api'
import { apiRequest, unwrapData } from '@/services/api'
import type { Rule, RulePayload } from '@/types/rule'

export async function getRules(): Promise<Rule[]> {
  const response = await apiRequest<Rule[]>('/rules')
  return Array.isArray(response.data) ? response.data : []
}

export async function getRule(id: string): Promise<Rule> {
  return unwrapData(await apiRequest<Rule>(`/rules/${encodeURIComponent(id)}`))
}

export async function createRule(payload: RulePayload): Promise<Rule> {
  return unwrapData(
    await apiRequest<Rule>('/rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  )
}

export async function updateRule(id: string, payload: RulePayload): Promise<Rule> {
  const response = (await apiRequest<Rule>(`/rules/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })) as ApiResponse<Rule>
  return response.data as Rule
}

export async function deleteRule(id: string): Promise<void> {
  await apiRequest(`/rules/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

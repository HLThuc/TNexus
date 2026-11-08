import { apiRequest } from '@/services/api'

export async function createDevice(name: string, userId?: string): Promise<void> {
  const payload: { name: string; userId?: string } = { name }
  if (userId) payload.userId = userId

  await apiRequest('/devices', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

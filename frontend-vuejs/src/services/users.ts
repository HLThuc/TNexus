import { apiRequest } from '@/services/api'
import type { UserProfile } from '@/types/user'

export async function getCurrentUser(): Promise<UserProfile | null> {
  const response = await apiRequest<UserProfile>('/users/me')
  return response.data || null
}

export async function getAllUsers(): Promise<UserProfile[]> {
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
    const pagination = response.pagination as
      (typeof response.pagination & { hasNextPage?: boolean }) | undefined
    canLoadMore = Boolean(
      (pagination?.canNext || pagination?.hasNextPage) && nextLastId && nextLastId !== lastId,
    )
    lastId = nextLastId
  }

  return users
}

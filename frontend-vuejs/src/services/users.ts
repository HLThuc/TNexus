import { apiRequest } from '@/services/api'
import type { UserListPagination, UserProfile, UserRole } from '@/types/user'

let currentUserRequest: Promise<UserProfile | null> | null = null

export type UsersPage = {
  users: UserProfile[]
  pagination: UserListPagination
}

export async function getUsersPage(
  page: number,
  limit: number,
  keyword: string,
  role: string,
): Promise<UsersPage> {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (keyword.trim()) query.set('keyword', keyword.trim())
  if (role !== 'ALL') query.set('role', role)

  const response = await apiRequest<UserProfile[]>(`/users?${query.toString()}`)
  return {
    users: response.data || [],
    pagination: (response.pagination || {
      page,
      limit,
      totalPage: 1,
      totalItem: response.data?.length || 0,
      canNext: false,
      canPrev: false,
    }) as UserListPagination,
  }
}

export async function createUser(input: {
  email: string
  name: string
  password: string
  role: UserRole
}): Promise<UserProfile> {
  const response = await apiRequest<UserProfile>('/users', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  return response.data as UserProfile
}

export async function getUserById(id: string): Promise<UserProfile> {
  const response = await apiRequest<UserProfile>(`/users/${encodeURIComponent(id)}`)
  return response.data as UserProfile
}

export async function renameUser(id: string, name: string): Promise<UserProfile> {
  const response = await apiRequest<UserProfile>(`/users/${encodeURIComponent(id)}/rename`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  })
  return response.data as UserProfile
}

export async function getUserPasswordUrl(id: string): Promise<string> {
  const response = await apiRequest<{ url: string }>(
    `/users/${encodeURIComponent(id)}/set-password-url`,
  )
  return response.data?.url || ''
}

export async function deleteUser(id: string): Promise<void> {
  await apiRequest<unknown>(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function getCurrentUser(): Promise<UserProfile | null> {
  if (!currentUserRequest) {
    currentUserRequest = apiRequest<UserProfile>('/users/me')
      .then((response) => response.data || null)
      .finally(() => {
        currentUserRequest = null
      })
  }
  return currentUserRequest
}

export async function changeCurrentUserPassword(
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  await apiRequest<unknown>('/users/change-password', {
    method: 'PATCH',
    body: JSON.stringify({ oldPassword, newPassword }),
  })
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

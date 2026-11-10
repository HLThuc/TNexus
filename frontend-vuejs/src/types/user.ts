export type UserProfile = {
  id: string
  parentId?: string | null
  name?: string
  email?: string
  role?: string
  status?: string
  createdAt?: string
}

export type UserRole = 'ADMIN' | 'USER'

export type UserListPagination = {
  page: number
  limit: number
  totalPage: number
  totalItem: number
  canNext: boolean
  canPrev: boolean
}

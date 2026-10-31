import { getApiBaseUrl } from '@/services/auth'

export type ApiResponse<T> = {
  success?: boolean
  data?: T
  message?: string | string[]
  pagination?: {
    page: number
    limit: number
    totalPage: number
    totalItem: number
    canNext: boolean
    canPrev: boolean
  }
}

export class AuthenticatedApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'AuthenticatedApiError'
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<ApiResponse<T>> {
  const accessToken = sessionStorage.getItem('tnexus_access_token')
  if (!accessToken) throw new AuthenticatedApiError('Please sign in to continue.', 401)

  let response: Response
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch {
    throw new Error('Could not reach the server. Check your connection and API URL.')
  }

  const payload = (await response.json().catch(() => ({}))) as ApiResponse<T>
  if (!response.ok) {
    const message = Array.isArray(payload.message) ? payload.message.join(' ') : payload.message
    throw new AuthenticatedApiError(
      message || 'The request could not be completed.',
      response.status,
    )
  }
  return payload
}

export function unwrapData<T>(response: ApiResponse<T>): T {
  return response.data as T
}

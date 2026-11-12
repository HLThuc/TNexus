export type ApiPayload = {
  success?: boolean
  message?: string | string[]
  accessToken?: string
  refreshToken?: string
  token?: string
  data?: ApiPayload & { remainTime?: number }
  [key: string]: unknown
}

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'https://api.thuchl.io.vn/api/v1').replace(
  /\/$/,
  '',
)

export class ApiError extends Error {
  readonly status: number
  readonly payload: ApiPayload

  constructor(message: string, status: number, payload: ApiPayload) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

function responseMessage(payload: ApiPayload, status: number): string {
  const message = payload.message ?? payload.data?.message
  const text = Array.isArray(message) ? message.join(' ') : message
  const remainTime = payload.data?.remainTime

  if (status === 429 && typeof remainTime === 'number') {
    return `Please try again in ${Math.ceil(remainTime)}s.`
  }

  return text || 'Something went wrong. Please try again.'
}

export async function postAuth<T extends ApiPayload = ApiPayload>(
  endpoint: string,
  body: Record<string, string>,
): Promise<T> {
  let response: Response

  try {
    response = await fetch(`${apiBaseUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Could not reach the server. Check your connection and API URL.')
  }

  const payload = (await response.json().catch(() => ({}))) as ApiPayload
  if (!response.ok) {
    throw new ApiError(responseMessage(payload, response.status), response.status, payload)
  }

  return payload as T
}

const ACCESS_TOKEN_KEY = 'tnexus_access_token'
const REFRESH_TOKEN_KEY = 'tnexus_refresh_token'
const REMEMBER_ME_KEY = 'tnexus_remember_me'
export const AUTH_CHANGE_EVENT = 'tnexus-auth-changed'

function notifyAuthChange(): void {
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT))
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY) || sessionStorage.getItem(ACCESS_TOKEN_KEY)
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(REFRESH_TOKEN_KEY)
}

export function updateAuthTokens(tokens: { accessToken?: string; refreshToken?: string }): void {
  const storage = localStorage.getItem(REMEMBER_ME_KEY) === 'true' ? localStorage : sessionStorage
  if (tokens.accessToken) storage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken)
  if (tokens.refreshToken) storage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken)
}

export function clearAuthTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  sessionStorage.removeItem(ACCESS_TOKEN_KEY)
  sessionStorage.removeItem(REFRESH_TOKEN_KEY)
  notifyAuthChange()
}

export function saveAuthTokens(payload: ApiPayload, rememberMe = false): void {
  const result = payload.data ?? payload
  clearAuthTokens()
  localStorage.setItem(REMEMBER_ME_KEY, String(rememberMe))
  const storage = rememberMe ? localStorage : sessionStorage
  if (typeof result.accessToken === 'string') {
    storage.setItem(ACCESS_TOKEN_KEY, result.accessToken)
  }
  if (typeof result.refreshToken === 'string') {
    storage.setItem(REFRESH_TOKEN_KEY, result.refreshToken)
  }
  notifyAuthChange()
}

export function getApiBaseUrl(): string {
  return apiBaseUrl
}

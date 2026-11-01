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

export function saveAuthTokens(payload: ApiPayload): void {
  const result = payload.data ?? payload
  if (typeof result.accessToken === 'string') {
    sessionStorage.setItem('tnexus_access_token', result.accessToken)
  }
  if (typeof result.refreshToken === 'string') {
    sessionStorage.setItem('tnexus_refresh_token', result.refreshToken)
  }
}

export function getApiBaseUrl(): string {
  return apiBaseUrl
}

import type { UserProfile } from '@/types/user'

export type DeviceDetails = {
  id: string
  name: string
  status: string
  token: string
  userId: string
  user?: UserProfile | null
}

export type DeviceAttribute = {
  key: string
  value: unknown
  createdAt?: string | number
  updatedAt?: string | number
}

export type TelemetryPoint = {
  metricName: string
  value: unknown
  timestamp?: string | number
}

export type AttributeScope = 'CLIENT' | 'SERVER' | 'SHARED'
export type DeviceProfile = UserProfile

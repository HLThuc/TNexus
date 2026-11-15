import type { UserProfile } from '@/types/user'

export type RuleConditionType =
  | 'THRESHOLD'
  | 'ONCE'
  | 'SCHEDULE_DAILY'
  | 'SCHEDULE_WEEKLY'
  | 'SCHEDULE_MONTHLY'
  | 'SCHEDULE'
  | 'NONE'

export type RuleCondition = {
  type: RuleConditionType | string
  deviceId?: string
  metricName?: string
  scope?: string
  operator?: string
  value?: unknown
  startTime?: string
  days?: Array<string | number>
  timeZone?: string
  from?: string
  to?: string
  tzOffset?: number
}

export type RuleSubCondition = RuleCondition | null

export type RuleActionConfig = {
  channel?: string
  target?: string
  content?: string
  delayTime?: number
  deviceId?: string
  scope?: string
  metricName?: string
  value?: unknown
  [key: string]: unknown
}

export type RuleAction = {
  id?: string
  ruleId?: string
  actionType: 'DELAY' | 'NOTIFICATION' | 'SET_DATA' | 'NONE' | string
  actionConfig: RuleActionConfig | null
  subCondition: RuleSubCondition
  executionOrder: number
}

export type Rule = {
  id: string
  userId?: string
  user?: UserProfile | null
  name: string
  isActive: boolean
  condition: RuleCondition
  minInterval: number
  ruleActions: RuleAction[]
  createdAt?: string | null
  updatedAt?: string | null
}

export type RulePayload = Omit<Rule, 'id' | 'user' | 'createdAt' | 'updatedAt' | 'ruleActions'> & {
  userId?: string
  ruleActions: RuleAction[]
}

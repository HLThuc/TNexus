import { WeekDay } from '@/rules/constants/rule.data';

export const WEEKDAY_MAP: Record<WeekDay, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
  SUNDAY: 0,
};

export enum ExceptionMessages {
  // Users
  SUPER_ADMIN_NOT_FOUND = 'Super Admin not found',
  NO_PERMISSION = 'You do not have permission to perform this action.',
  EMAIL_ALREADY_USED = 'this email has been used, please use other email',
  USER_ID_AVAILABLE = 'user id is now available',
  NO_AUTHORITY_FOR_USER = 'You do not have the authority to perform this action for this userId.',
  UPDATE_USER_NAME_FAILED = 'update user name failed',
  PAGE_OUT_OF_RANGE = 'Page {page} is out of range. Total pages: {totalPage}',
  USER_ID_NOT_AVAILABLE = 'user id is not available',
  DELETE_USER_FAILED = 'delete user failed',
  PASSWORD_MUST_DIFFER = 'old password and new password must be different',
  WRONG_OLD_PASSWORD = 'wrong old password',
  EMAIL_NOT_FOUND = 'email not found!',
  USER_ID_NOT_EXIST = 'user id does not exist',
  USER_NOT_FOUND = 'user not found',
  USER_DATA_HAS_CHANGED = 'User data has changed',
  REQUEST_OTP_TOO_RECENTLY = 'You have requested an OTP too recently. Please try again later.',

  // Seed
  CANNOT_CREATE_SUPERADMIN = 'cannot create superadmin',

  // Redis
  INVALID_INPUT_DATA_TYPE = 'invalid input data type: {type}',
  SUBSCRIBE_FAILED = 'subscribe to {channel} failed with reason: {err}',
  REDIS_HSETEX_ERROR = 'redis hsetex error',

  // WebSocket
  DUPLICATE_WS_SUBSCRIPTION = 'duplicate websocket channel subscription',
  WS_CHANNEL_NOT_FOUND = 'websocket channel not found',
  DUPLICATE_WS_UNSUBSCRIPTION = 'duplicate websocket channel unsubscription',

  // MQTT worker
  USERNAME_MUST_MATCH_CLIENTID = 'username must be identical to clientid',
  INVALID_DEVICE_TOKEN = 'invalid Device Token',
  INVALID_USERNAME = 'invalid user name',
  FORBIDDEN_TOPIC = 'Forbidden Topic',

  // Telemetry flush
  FLUSH_TELEMETRY_FAILED = 'flush telemetry failed at step get data from pipeline',

  // Email
  EMAIL_TEMPLATE_KEY_MUST_BE_STRING = 'type of key in email template must be string',

  // Rules
  EXECUTION_ORDER_INVALID = 'executionOrder must start at 0 and increment.',
  MAX_RULE_PER_USER = 'Device has reached the maximum limit of {max} rules',
  RULE_NOT_FOUND = 'rule not found',
  DELETE_RULE_FAILED = 'delete rule failed',
  RULE_ACTION_NOT_FOUND = 'rule action {ruleId}:{executionOrder} not found',
  REDIS_KEY_NULL_DATA = 'Redis: existing key but data is null',
  RULE_IN_REDIS_NOT_IN_DB = 'rule existing in redis but not found in DB',
  RULE_ACTION_NOT_FOUND_SHORT = 'ruleAction not found',
  INVALID_RULE_CONDITION_TYPE = 'invalid rule condition type',

  // Queue
  TEMPLATE_PATH_NOT_FOUND = 'Template path not found for type: {templateType}',

  // Attributes
  DEVICE_TOKEN_NOT_FOUND = 'invalid device token',
  METRIC_NAME_NOT_FOUND = 'metricName not found',
  CHECK_FIELD_LIMIT_FAILED = 'check field limit failed',
  MAX_FIELD_NUMBER = 'The number of data fields in your {scope} has exceeded {max}',
  SAVE_ATTRIBUTE_FAILED = 'save attribute to DB failed: {err}',

  // Telemetry
  SYSTEM_BUSY_BUFFER_FAILED = 'System busy, failed to buffer data',
  DATA_INPUT_MUST_BE_OBJECT = 'data input must be object type',
  MAX_FIELD_NUMBER_EXCEEDED = 'The number of data fields has exceeded {max}',
  END_TS_MUST_GREATER = 'endTs must greater than startTs',

  // Shared utils
  SCOPE_MISSING_TELEMETRY = 'attribute scope not including "telemetry"',
  INVALID_OPERATOR_TYPE = 'invalid operator type: {operator}',
  INVALID_DATA_TYPE = 'invalid data type: {data}',
  PLAIN_MUST_BE_OBJECT = 'plain must be object type',
  INVALID_INSTANCE_DATA = 'invalid instance data: {data}',
  GET_LOCAL_TIME_ERROR = 'get local time error',
  FIELD_CANNOT_BE_EMPTY = '{field} cannot be empty',

  // RPC
  DEVICE_COMMAND_QUEUE_FULL = 'The device command queue is full; please wait for the device to respond.',
  RPC_PERSISTENT_ID_NOT_AVAILABLE = 'rpc persistent id is not available!',

  // Devices
  MAX_DEVICES_REACHED = 'You have reached the maximum allowed devices for your account.',
  CREATE_DEVICE_FAILED = 'create new device failed',
  UPDATE_FIELDS_REQUIRED = 'At least one field must be provided to update',
  DELETE_DEVICE_FAILED = 'delete device failed',
  ROLE_NO_PERMISSION_FOR_OTHERS = 'The user role does not have permission to perform this action for other users.',
  DEVICE_NOT_FOUND = 'device not found',
  DEVICE_TOKEN_NOT_AVAILABLE = 'device token is not available',
  INVALID_DATA_TYPE_SHORT = 'invalid data type',
  INVALID_DEVICE_OWNER = 'invalid device owner',
  DEVICE_DATA_HAS_CHANGED = 'Device data has changed, please try again.',

  // Rate limit
  TOO_MANY_REQUESTS = 'Too Many Requests',

  // Auth / roles
  NO_AUTHORITY = 'You do not have the authority to perform this action.',
  USER_HAS_BEEN_DELETED = 'user has been deleted',
  WRONG_EMAIL_PASSWORD = 'wrong email or password',
  MUST_CHANGE_PASSWORD_FIRST = 'You should change your password after the account is initialized for the first time.',
  INVALID_REFRESH_TOKEN = 'invalid refresh token',
  REFRESH_TOKEN_REVOKED = 'refresh token revoked',
  EMAIL_ALREADY_IN_USE = 'This email is already in use.',
  OTP_EXPIRED = 'The OTP has expired or does not exist!',
  OTP_INCORRECT = 'Incorrect OTP!',
  TOKEN_EXPIRED = 'The token has expired or does not exist!',
  TOKEN_INCORRECT = 'Incorrect token!',

  // Dashboard
  DASHBOARD_NOT_FOUND = 'dashboard not found',
  MAX_DASHBOARDS_REACHED = 'You have reached the maximum allowed dashboards for your account.',
}

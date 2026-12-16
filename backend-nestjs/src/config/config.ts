// src/config/config.ts
import { RateLimitKey } from '@/rate-limit/constants/rate-limit-key';
import { AppConfig } from './config.type';

export const appConfig: AppConfig = {
  rateLimit: {
    entries: {
      // ─── Auth (IP) ────────────────────────────────────────
      [RateLimitKey.AuthLogin]: { ip: { limit: 10, windowSec: 60 } },
      [RateLimitKey.AuthRefresh]: { ip: { limit: 10, windowSec: 50 } },
      [RateLimitKey.AuthLogout]: { ip: { limit: 10, windowSec: 60 } },
      [RateLimitKey.AuthSendOtp]: { ip: { limit: 20, windowSec: 30 } },
      [RateLimitKey.AuthRegisterUser]: { ip: { limit: 10, windowSec: 60 } },
      [RateLimitKey.AuthForgotPassword]: { ip: { limit: 20, windowSec: 30 } },
      [RateLimitKey.AuthResetPassword]: { ip: { limit: 10, windowSec: 60 } },

      // ─── User ─────────────────────────────────────────────
      [RateLimitKey.UserGetMe]: { user: { limit: 10, windowSec: 30 } },
      [RateLimitKey.UserList]: { user: { limit: 5, windowSec: 30 } },
      [RateLimitKey.UserGetById]: { user: { limit: 5, windowSec: 30 } },
      [RateLimitKey.UserRename]: { user: { limit: 1, windowSec: 30 } },
      [RateLimitKey.UserDelete]: { user: { limit: 2, windowSec: 30 } },
      [RateLimitKey.UserChangePassword]: { user: { limit: 10, windowSec: 30 } },

      // ─── Dashboard ────────────────────────────────────────
      [RateLimitKey.DashboardCreate]: { user: { limit: 4, windowSec: 5 } },
      [RateLimitKey.DashboardList]: { user: { limit: 20, windowSec: 20 } },
      [RateLimitKey.DashboardGetById]: { user: { limit: 20, windowSec: 20 } },
      [RateLimitKey.DashboardUpdate]: { user: { limit: 4, windowSec: 5 } },
      [RateLimitKey.DashboardDelete]: { user: { limit: 4, windowSec: 5 } },

      // ─── Rule ─────────────────────────────────────────────
      [RateLimitKey.RuleCreate]: { user: { limit: 5, windowSec: 60 } },
      [RateLimitKey.RuleList]: { user: { limit: 20, windowSec: 60 } },
      [RateLimitKey.RuleGetById]: { user: { limit: 20, windowSec: 60 } },
      [RateLimitKey.RuleUpdate]: { user: { limit: 15, windowSec: 60 } },
      [RateLimitKey.RuleDelete]: { user: { limit: 5, windowSec: 60 } },

      // ─── Attribute (device) ─────────────────────────────────
      // Real per-device limits. Transport endpoints below accumulate
      // into these SAME device windows (see service logic).
      [RateLimitKey.AttributeSet]: { device: { limit: 5, windowSec: 5 } },
      [RateLimitKey.AttributeGet]: { device: { limit: 10, windowSec: 10 } },
      [RateLimitKey.AttributeDelete]: { device: { limit: 10, windowSec: 10 } },

      // ─── Attribute transport (IP, static extraKey) ──────────
      // IP limit is only a coarse abuse guard.
      // On success, service resolves deviceToken → deviceId and
      // increments the SAME device windows as AttributeSet/Get above.
      // Auth failure triggers heavy IP punishment separately.
      // Do NOT lower these — it will throttle legit devices behind NAT.
      [RateLimitKey.AttributeTransportSet]: { ip: { limit: 50, windowSec: 2 } },
      [RateLimitKey.AttributeTransportGet]: { ip: { limit: 50, windowSec: 2 } },
      [RateLimitKey.AttributeTransportGetValue]: { ip: { limit: 50, windowSec: 2 } },

      // ─── Telemetry (device) ─────────────────────────────────
      // Real per-device limits. Transport endpoints below accumulate
      // into these SAME device windows (see service logic).
      [RateLimitKey.TelemetrySave]: { device: { limit: 900000000, windowSec: 2 } },
      [RateLimitKey.TelemetryHistory]: { device: { limit: 15, windowSec: 60 } },
      [RateLimitKey.TelemetryLatest]: { device: { limit: 100, windowSec: 20 } },
      [RateLimitKey.TelemetryDelete]: { device: { limit: 10, windowSec: 10 } },

      // ─── Telemetry transport (IP, static extraKey) ──────────
      // Same as attribute transport: IP guard is coarse only;
      // per-device counting happens in service against the SAME
      // TelemetrySave/History/Latest/Delete windows above.
      // Telemetry is high-frequency ingest → higher cap.
      [RateLimitKey.TelemetryTransportSet]: { ip: { limit: 300, windowSec: 2 } },
      [RateLimitKey.TelemetryTransportGet]: { ip: { limit: 300, windowSec: 2 } },
      [RateLimitKey.TelemetryTransportGetValue]: { ip: { limit: 300, windowSec: 2 } },

      // ─── Event ────────────────────────────────────────────
      [RateLimitKey.EventCount]: { user: { limit: 3, windowSec: 5 } },
      [RateLimitKey.EventList]: { user: { limit: 3, windowSec: 5 } },
      [RateLimitKey.EventMarkAsReadById]: { user: { limit: 15, windowSec: 10 } },
      [RateLimitKey.EventMarkAllAsRead]: { user: { limit: 15, windowSec: 10 } },

      // ─── Device ───────────────────────────────────────────
      [RateLimitKey.DeviceCreate]: { user: { limit: 4, windowSec: 60 } },
      [RateLimitKey.DeviceList]: { user: { limit: 10, windowSec: 60 } },
      [RateLimitKey.DeviceGetById]: { user: { limit: 10, windowSec: 60 } },
      [RateLimitKey.DeviceUpdate]: { user: { limit: 5, windowSec: 60 } },
      [RateLimitKey.DeviceDelete]: { user: { limit: 8, windowSec: 60 } },

      // ─── RPC ──────────────────────────────────────────────
      [RateLimitKey.RpcOneway]: {
        user: { limit: 60, windowSec: 60 },
        device: { limit: 10, windowSec: 10 },
      },
      [RateLimitKey.RpcTwoway]: {
        user: { limit: 20, windowSec: 10 },
        device: { limit: 10, windowSec: 10 },
      },
      [RateLimitKey.RpcPersistentList]: {
        user: { limit: 20, windowSec: 10 },
        device: { limit: 10, windowSec: 10 },
      },
      [RateLimitKey.RpcPersistentGetById]: {
        user: { limit: 10, windowSec: 30 },
      },
      [RateLimitKey.RpcPersistentDelete]: {
        user: { limit: 10, windowSec: 30 },
      },

      // ─── MQTT worker / Telemetry internal ─────────────────
    },

    default: {
      user: { limit: 60, windowSec: 60 },
      device: { limit: 60, windowSec: 60 },
      ip: { limit: 60, windowSec: 60 },
    },
  },
};

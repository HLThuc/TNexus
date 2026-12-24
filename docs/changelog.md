# Changelog

All notable changes to TNexus are documented here.

## [0.9.0] - 2026-12-24

### Added

- Core application features for authentication, authorization, users, dashboards, notifications, and events.
- IoT device management, telemetry ingestion and querying, and device attributes.
- MQTT communication and RPC, with authentication handled by the Mosquitto plugin through the backend auth endpoint.
- WebSocket real-time updates for events, telemetry, and attributes.
- Redis-backed telemetry buffering, caching, and rate limiting.
- Production deployment infrastructure for the backend, worker, frontend, PostgreSQL/TimescaleDB, Redis, MQTT broker, and Caddy reverse proxy.

### Testing

- End-to-end testing for backend modules, including MQTT and WebSocket flows.
- k6 load testing for HTTP and MQTT workloads.

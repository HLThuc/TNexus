<!-- source: backend-nestjs/src/** | backend-nestjs/test/k6/** | last-verified: unverified -->

# Changelog

All notable changes to TNexus are documented here. This changelog follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The repository has no release tags yet, so the first beta is recorded under **Unreleased** rather than assigned an invented version or release date. When the beta is published, move these notes to a versioned heading such as `0.x.y-beta.1` and add its release date.

## [Unreleased]

### Added

- Initial beta backend feature set: account authentication and authorization, user/device management, dashboards, and notifications/events. See [Features](features.md).
- IoT data features: telemetry ingestion and querying, device attributes, MQTT integration, and RPC.
- Automation and operations: rules, background jobs/workers, Redis-backed caching and rate limiting, WebSocket updates, and liveness/readiness checks.
- Unit tests and optional k6 load/stress test scenarios. See [Testing](testing.md).

## Open Questions

- TODO: Confirm the beta version number and release date before publishing; the backend/frontend package versions are not established as the TNexus release version.

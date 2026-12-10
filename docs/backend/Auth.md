<!-- source: src/auth/**/*.ts | last-verified: b52babb -->

# Auth

## Overview

The Auth module authenticates users, issues and rotates access/refresh tokens, handles logout and password recovery, and verifies JWT bearer credentials. It also provides current-user and role decorators plus a role authorization guard.

## Public API

Exports `AuthService`.

### Public authentication routes — IP rate-limit on every route

- `POST /api/v1/auth/login` — `AuthController.login` accepts `LoginDto` (`email`, `password`) and returns access/refresh tokens plus safe user data.
- `POST /api/v1/auth/refresh` — `AuthController.refresh` accepts `RefreshDto` (`refreshToken`) and rotates the refresh JTI, returning a new access token and refresh token.
- `POST /api/v1/auth/logout` — `AuthController.logout` accepts `LogoutDto` (`refreshToken`) and revokes the matching refresh JTI.
- `POST /api/v1/auth/send-otp` — `AuthController.sendOtp` accepts `sendOtpDto` (`email`) and sends a registration OTP for an unused email.
- `POST /api/v1/auth/register` — `AuthController.register` accepts `RegisterUserDto` (`email`, `name`, `password`, `otp`, optional `role`) and creates a normal user after OTP verification.
- `POST /api/v1/auth/forgot-password` — `AuthController.forgotPassword` accepts `sendOtpDto` (`email`) and sends a password-reset link for an existing user.
- `POST /api/v1/auth/reset-password` — `AuthController.resetPassword` accepts `resetPasswordDto` (`email`, `newPassword`, `token`) and resets the password using the Redis-backed token.

### DTOs

`LoginDto`, `RefreshDto`, `LogoutDto`, `sendOtpDto`, `RegisterUserDto`, and `resetPasswordDto` validate authentication and password-recovery requests.

### Authorization helpers

- `CurrentUser` extracts the JWT user or a requested JWT property from `request.user`.
- `Roles(...roles)` declares required roles on a controller or route.
- `RolesGuard` allows access only when the authenticated user's string role is included in route metadata.

## Dependencies

- **Internal**: [Users](./Users.md), [Redis](./Redis.md), [RateLimit](./RateLimit.md).
- **External**: bcrypt, Passport JWT, Nest JWT, Nest Config, Redis, and the shared email utility.
- **Injected providers**: `UserService`, `JwtService`, `RedisService`, `ConfigService`, `EventEmitter2`, and `RateLimitService`.
- **JWT strategy**: `JwtStrategy` is a Passport provider but is not constructor-injected into `AuthService`.

## Data Model

- `LoginDto`, `RefreshDto`, `LogoutDto`, `sendOtpDto`, `RegisterUserDto`, and `resetPasswordDto` are the request DTOs; `SafeUser` is a password-free projection of user fields.
- Access JWT payloads contain `email`, `id`, `role`, `status`, `iat`, and `exp` after verification.
- Refresh JWT payloads contain `id` and a random `jti`.
- `refresh:<jti>` stores the refresh JWT's user ID with the refresh-token lifetime TTL.
- `otp:<email>` is a Redis hash containing `otp` and `remainRetry`, with a registration OTP TTL.
- `token:<email>` stores the forgot-password reset token with a reset-token TTL.
- `JwtFullData` and registration data shapes are declared in `src/auth/constants/auth.data.ts`.

## Environment Variables

| Name                             | Required | Default | Purpose                                |
| -------------------------------- | -------- | ------- | -------------------------------------- |
| `JWT_ACCESS_SECRET`              | yes      | none    | Signs and verifies access JWTs.        |
| `JWT_ACCESS_EXPIRES_IN`          | yes      | none    | Access-token lifetime in seconds.      |
| `JWT_REFRESH_SECRET`             | yes      | none    | Signs and verifies refresh JWTs.       |
| `JWT_REFRESH_EXPIRES_IN`         | yes      | none    | Refresh-token lifetime and Redis TTL.  |
| `FRONTEND_URL`                   | yes      | none    | Base URL for password-reset links.     |
| `RESISTER_OTP_TTL`               | no       | `900`   | Registration OTP Redis TTL in seconds. |
| `EMAIL_TOKEN_RESET_PASSWORD_TTL` | no       | `1800`  | Forgot-password Redis TTL in seconds.  |

## Gotchas

- Login rejects passwords longer than 64 characters and disallows `FORCE_CHANGE` users before issuing tokens.
- Refresh operations delete the old JTI before looking up the user and creating replacement tokens.
- Refresh verification is limited to five attempts per user within 60 seconds in addition to the controller IP limit.
- The logout DTO field and implementation are named `refreshToken`; the controller description mentioning an access token is inconsistent with the implementation.
- Registration passwords require 8–64 characters, while login passwords are only rejected above 64 characters.
- OTP keys initialize with three retries and expire after `RESISTER_OTP_TTL`; each incorrect OTP decrements `remainRetry`, and the key is deleted when the count reaches zero.
- Forgot-password and registration OTP resend checks use the Redis expiration timestamp to block repeated requests for approximately 60 seconds.
- `sendOtp` and `forgotPassword` send emails after Redis state is written, and do not expose the OTP or reset token in HTTP responses.

## File Map

- `src/auth/auth.module.ts` — registers JWT, Passport, Redis, users, controllers, and providers.
- `src/auth/auth.controller.ts` — exposes authentication and password recovery routes.
- `src/auth/auth.service.ts` — implements authentication, token rotation, OTP, registration, and recovery.
- `src/auth/auth.strategy.ts` — verifies bearer JWTs and rejects soft-deleted users.
- `src/auth/constants/auth.data.ts` — defines JWT, login, refresh, and registration data types.
- `src/auth/dto/auth.dto.ts` — defines authentication requests and the safe-user projection.
- `src/auth/decorators/current-user.decorator.ts` — extracts the complete JWT user or a requested property.
- `src/auth/decorators/roles.decorator.ts` — declares route-required roles.
- `src/auth/guards/roles.guard.ts` — enforces required-role metadata.
- `src/auth/auth.service.spec.ts` — unit tests authentication workflows.

## Open Questions

_None._

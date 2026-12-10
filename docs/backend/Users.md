<!-- source: src/users/**/*.ts | last-verified: e06950b -->

# Users

## Overview

The Users module manages account identity, role and status, parent-child account hierarchy, account lookup, password changes, soft deletion, reset-password URL generation, and optional startup super-admin seeding. It provides the account APIs consumed by authentication and authorization and exposes safe user representations that exclude password hashes.

## Public API

Exports `UserService`.

### Authenticated routes — JWT + role/user guards

- `POST /api/v1/users` — `UserController.createUser` creates a child account; requires `SUPER_ADMIN` or `ADMIN` and creates the account under the authenticated user.
- `GET /api/v1/users/me` — `UserController.getCurrentUserInfo` returns the authenticated user's safe account information.
- `GET /api/v1/users` — `UserController.getUsers` lists users with offset or cursor pagination, keyword search, and optional role filtering.
- `GET /api/v1/users/:id` — `UserController.getUserInfo` retrieves a user subject to hierarchy/self-management checks.
- `GET /api/v1/users/:id/set-password-url` — `UserController.getResetPasswordUrl` generates a reset-password URL for a user; requires `SUPER_ADMIN`.
- `PATCH /api/v1/users/:id/rename` — `UserController.renameUser` renames a user subject to hierarchy/self-management checks.
- `DELETE /api/v1/users/:id` — `UserController.deleteUser` soft-deletes a user subject to hierarchy/self-management checks.
- `PATCH /api/v1/users/change-password` — `UserController.changePassword` changes the authenticated user's password after validating the old password.

### DTOs

`CreateUserDto`, `CurrentUserDto`, `RenameDto`, `ChangePasswordDto`, and `GetUserDto` validate account fields, roles/statuses, names, passwords, pagination, keyword search, and role filters.

## Dependencies

- **Internal**: [Auth](./Auth.md), [Redis](./Redis.md), and [Events](./Events.md).
- **External**: PostgreSQL/TypeORM, bcrypt, Redis, Nest Config, Nest JWT, Swagger, and Node `crypto.randomBytes`.
- **Injected providers**: `User` repository, `RedisService`, `ConfigService`, `EventEmitter2`, JWT module registration, and `SuperAdminSeed`.

## Data Model

- `User` owns the PostgreSQL `users` entity.
- The primary key is a generated bigint ID represented as a string; `parentId` models a parent/child account hierarchy.
- The email column is unique and indexed, names have a maximum database length, and password hashes are excluded from serialized/safe representations.
- Supported roles are `SUPER_ADMIN`, `ADMIN`, and `USER`, ordered hierarchically with a numeric role rank.
- Supported statuses are `ACTIVE`, `INACTIVE`, `SUSPENDED`, and `FORCE_CHANGE`.
- The entity tracks creation, update, and soft-deletion timestamps and has relationships to devices, rules, dashboards, user events, and event pointers.
- `SafeUser` contains ID, parent ID, email, name, role, and status, and may include creation data, but never password-hash data.
- Redis caches soft-deletion state for user IDs and stores one-time reset-password tokens by email.

## Environment Variables

| Name                              | Required | Default | Purpose                                                   |
| --------------------------------- | -------- | ------- | --------------------------------------------------------- |
| `FRONTEND_URL`                    | yes      | none    | Base URL used to build reset-password URLs.               |
| `SADMIN_TOKEN_RESET_PASSWORD_TTL` | no       | `900`   | Lifetime for super-admin-generated reset-password tokens. |
| `SUPERADMIN_EMAIL`                | no       | none    | Email used by the optional startup super-admin seed.      |
| `SUPERADMIN_PASSWORD`             | no       | none    | Password used by the optional startup super-admin seed.   |

Both `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` must be present to enable startup super-admin seeding.

## Gotchas

- Account creation is hierarchy-aware: the creator becomes the new account's parent, a lower role rank is required to create a higher-privileged account, and an account cannot create one with equal or higher privileges.
- The `User` role hierarchy is `SUPER_ADMIN` above `ADMIN` above `USER`.
- Email uniqueness is checked before bcrypt hashing and persistence.
- Password hashes are generated with bcrypt and are never returned through user lookup/create APIs.
- Changing a password requires the old password to differ from the new password and to compare successfully against the stored hash.
- The create, rename, delete, and hierarchy lookup APIs reject access when the current user is neither self nor an authorized manager/super admin.
- `SUPER_ADMIN` may inspect or manage all users; `ADMIN` may manage direct children and may inspect itself; `USER` may inspect or manage itself but is not allowed to manage another account.
- Offset pagination is selected when a page is provided or when no cursor ID is supplied. Cursor pagination is used only when `lastId` is supplied and `page` is not.
- Non-super-admin listings include the current user and direct children; super admins may list all users.
- Listing supports case-insensitive email/name keyword search and optional role filtering.
- Soft deletion updates the PostgreSQL row and emits a `USER_DELETED` event. The service also removes the user's WebSocket topic and cleans Redis deletion-cache state.
- `isDeleted` checks Redis first, falls back to the soft-deletion state in PostgreSQL with `withDeleted()`, and caches the result.
- Reset-password URLs are available only to super admins, contain a cryptographically random token, and store the token in Redis under a key derived from the user's email.
- User creation emits a `USER_CREATED` event for authenticated account creation.
- The startup super-admin seed is active only when both seed environment variables are present. It checks for an existing email and retries setup on database/seeding failures.
- `FRONTEND_URL` is required at module initialization and is normalized to end with a slash before building reset-password URLs.

## File Map

- `src/users/user.module.ts` — registers the user entity, controllers, service, seed provider, Redis, JWT, and TypeORM modules.
- `src/users/user.controller.ts` — exposes authenticated account creation, lookup, listing, rename, delete, reset-password, and password-change routes.
- `src/users/user.service.ts` — implements hierarchy checks, pagination, account operations, password changes, reset URLs, soft-deletion cache state, and manager-ID resolution.
- `src/users/seeds/super-admin.seed.ts` — creates the configured startup super admin with forced password-change status.
- `src/users/constants/user.data.ts` — defines user roles, role ranks, statuses, and create-payload types.
- `src/users/dto/user.dto.ts` — validates account creation, current-user context, rename, password, listing, keyword, and role inputs.
- `src/users/entities/user.entity.ts` — defines the `users` TypeORM entity and relationships.

## Open Questions

None.

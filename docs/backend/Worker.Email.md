<!-- source: src/worker/email/**/*.ts | last-verified: e06950b -->

# Worker Email

## Overview

The Worker Email submodule renders template variables and sends messages through Resend. Email delivery is consumed by BullMQ email jobs and is configured through worker environment variables.

## Public API

This submodule exposes no HTTP routes. It exports `EmailService` for worker consumers and processes email jobs from the email BullMQ queue.

## Dependencies

- **Internal**: [Worker Queue](./Worker.Queue.md) and shared email constants/templates.
- **External**: Resend API.
- **Injected providers**: `EmailService`, `EmailQueueWorker`, and `SendEmailListener` registration through the queue module.

## Data Model

- Email context is a string-keyed record used to replace `{{key}}` placeholders in HTML templates.
- Email jobs include template type, subject, recipient, and template context.
- Template paths are resolved through shared email template mappings.

## Environment Variables

| Name              | Required | Default | Purpose                                |
| ----------------- | -------- | ------- | -------------------------------------- |
| `RESEND_API_KEY`  | no       | none    | Resend API credential.                 |
| `EMAIL_FROM_TEXT` | no       | none    | Sender identity text passed to Resend. |

## Gotchas

- If no template string is supplied, rendering returns an empty string.
- Placeholder keys must resolve to string-compatible context values; unknown placeholders remain unchanged.
- `renderTemplate` throws if a template placeholder key is not a string.
- `sendEmail` returns whether Resend returned no error; provider rejection/error responses do not become an HTTP exception in this service.
- Missing template mappings throw a worker error before delivery.

## File Map

- `src/worker/email/email.module.ts` — registers and exports `EmailService`.
- `src/worker/email/email.service.ts` — renders templates and calls Resend.
- `src/worker/queue/email-queues/email-queue.worker.ts` — reads templates and processes BullMQ email jobs.

## Open Questions

None.

# Docs Conventions

> Contract for all files under `docs/`. AI agents MUST read this file before generating or editing any doc.

---

## 1. Directory Layout

```
docs/
├── README.md                 # entry point, list all module docs
├── CONVENTIONS.md            # this file
├── spec.md                   # system spec
├── ERD.drawio                # data model diagram
├── dashboard-custom-html.md  # standalone feature doc
└── backend-modules/
    ├── Attributes.md
    ├── Auth.md
    ├── Dashboard.md
    ├── Devices.md
    ├── Events.md
    ├── Mqtt.md
    ├── Queue.md
    ├── RateLimit.md
    ├── Redis.md
    ├── Rpc.md
    ├── Rules.md
    ├── Telemetry.md
    ├── Users.md
    └── Worker.md
```

Rules:

- One file per NestJS module in `src/`. File name = module name in `PascalCase` (e.g. `Rules.md`, `RateLimit.md`), matching the module folder name.
- New module → add one file under `backend-modules/` + one line in `README.md`.
- Do not create subfolders inside `backend-modules/`. Flat list only.
- Do not add `groups/`, `_meta/`, or generated files. This repo does not use them.

---

## 2. Required Structure of a Module File

Every `docs/backend-modules/<Module>.md` MUST contain these sections **in this order**. If a section has no content, write `_None._` on one line.

```markdown
# <Module Name>

<!-- source: <glob> | last-verified: <commit-sha> -->

## Overview

One paragraph, ≤ 5 sentences. What the module does, why it exists.

## Public API

Exported services, controllers, DTOs. HTTP routes for controllers
(method + path + handler). No private methods.

## Dependencies

- **Internal**: other modules in this repo. Relative link, e.g. `[Redis](./Redis.md)`.
- **External**: third-party packages and infra (Postgres, Redis, BullMQ, MQTT, ...).
- **Injected providers**: NestJS providers injected via constructor.

## Data Model

Entities, DTOs, Redis keys, and queue names owned by this module.
Link to entity file; do not duplicate field lists.

## Environment Variables

| Name                | Required | Default | Purpose            |
| ------------------- | -------- | ------- | ------------------ |
| `MAX_RULE_PER_USER` | no       | `10`    | Max rules per user |

Write `_None._` if the module reads no env var.

## Gotchas

Non-obvious behavior, ordering constraints, race conditions, known bugs.
≤ 10 bullets, each ≤ 2 sentences. Write `_None known._` if empty.

## File Map

- `src/<module>/<file>.ts` — one-line purpose.

One bullet per source file in the module. No code blocks.

## Open Questions

- `TODO: <question>`

Write `_None._` if everything is verified.
```

---

## 3. Writing Rules

### 3.1 Facts only

- Every sentence MUST be traceable to a file in the module's `source` glob.
- Cannot verify → put it under **Open Questions** as `TODO:`. Never guess.
- Describe what the code _does_, not what it _should_ do.

### 3.2 No code dumps

- No function bodies, class bodies, or snippets > 5 lines.
- Allowed inline: single-token signatures, HTTP method + path, env var names, Redis key patterns, queue names.

### 3.3 No secrets

- Never include real env values, tokens, passwords, emails, or user data.
- Use `<redacted>`.

### 3.4 Cross-references

- Internal links MUST be relative and point to an existing file in `backend-modules/`.
- Format: `[Display](./<Module>.md)` or `[Display](./<Module>.md#<anchor>)`.
- Do not link by absolute path to source files; use **File Map** instead.

### 3.5 Length limits

| File                   | Soft limit | Hard limit |
| ---------------------- | ---------- | ---------- |
| `backend-modules/*.md` | 200 lines  | 300 lines  |

Exceed hard limit → split the module in `src/` first, then split the doc.

### 3.6 Naming

- File name = module folder name in `src/`, `PascalCase` (`RateLimit.md`, not `rate-limit.md`).
- Headings: one `#` for the title, `##` for sections, `###` for sub-sections. Never skip levels.

---

## 4. Front-Matter

Every module file starts with an HTML comment (not YAML):

```
<!-- source: src/rules/**/*.ts | last-verified: abc123f -->
```

- `source`: glob relative to repo root. Must match ≥ 1 file.
- `last-verified`: short commit SHA at the time the doc was last confirmed against source.
- Set by whoever edits the doc. Not edited by CI (no CI drift check in this repo yet).

---

## 5. README.md

`docs/README.md` is hand-maintained. Structure:

```markdown
# TNexus Backend Docs

## Start Here

- [System spec](./spec.md)
- [Conventions](./CONVENTIONS.md)

## Modules

- [Attributes](./backend-modules/Attributes.md) — one-line purpose.
- [Auth](./backend-modules/Auth.md) — one-line purpose.
- ...

## Standalone

- [Dashboard custom HTML](./dashboard-custom-html.md)
```

Rules:

- One line per module. Purpose ≤ 8 words.
- Keep the list sorted alphabetically.
- Update `README.md` in the same commit that adds or removes a module doc.

---

## 6. Review Checklist

Before merging a doc change:

- [ ] File follows §2 structure.
- [ ] Front-matter `source` glob matches existing files.
- [ ] No secret, token, email, or real env value.
- [ ] No code block > 5 lines.
- [ ] All relative links resolve.
- [ ] No content duplicated from another module doc — link instead.
- [ ] `TODO:` items live under **Open Questions**.
- [ ] Length within §3.5.
- [ ] `README.md` updated if module added/removed.

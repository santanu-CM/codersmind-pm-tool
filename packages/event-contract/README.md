# Event contract (Node producer, Go consumers)

Redis Stream: `pm.events` (at-least-once, Section 3a).

Each stream entry has one field `data` (JSON).

## password_reset_requested (v1)

Published by the Node API after a password-reset token is persisted. Go notification-service will email the reset link. `resetToken` is the raw single-use token (hashed at rest in Postgres); do not log it.

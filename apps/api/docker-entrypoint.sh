#!/bin/sh
# Apply pending Prisma migrations, then start the API.
set -e
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  npx prisma migrate deploy
fi
exec "$@"

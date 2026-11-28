# Node API image. Build context is the repo root (needs packages/event-contract).
# Runs TypeScript via tsx: @codersmind/event-contract ships raw .ts that tsc
# cannot emit from outside apps/api's rootDir (see DECISIONS.md, Section 6).
FROM node:22-alpine
ENV TZ=UTC NODE_ENV=development
RUN apk add --no-cache openssl tzdata wget
WORKDIR /app
COPY packages/event-contract ./packages/event-contract
COPY apps/api/package.json apps/api/package-lock.json ./apps/api/
WORKDIR /app/apps/api
RUN npm ci --no-audit --no-fund
COPY apps/api/ ./
RUN npx prisma generate
COPY apps/api/docker-entrypoint.sh /usr/local/bin/api-entrypoint
RUN chmod +x /usr/local/bin/api-entrypoint
EXPOSE 3000
ENTRYPOINT ["api-entrypoint"]
CMD ["npx", "tsx", "src/server.ts"]

# Web image: Vite build served by Nginx, which also reverse-proxies /api to the
# Node API and /events (SSE) to realtime-service. Build context is the repo root.
FROM node:22-alpine AS build
WORKDIR /app/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/web/ ./
RUN npm run build

FROM nginx:1.27-alpine
ENV TZ=UTC
RUN apk add --no-cache tzdata
COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80

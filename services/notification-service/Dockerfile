FROM golang:1.22-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 TZ=UTC
COPY packages/redisutil ./packages/redisutil
COPY services/notification-service/go.mod services/notification-service/go.sum ./services/notification-service/
WORKDIR /src/services/notification-service
RUN go mod download
COPY services/notification-service/ ./
# Set by scripts/go-services.mjs; reported on /version.
ARG GIT_COMMIT=unknown
ARG SOURCE_HASH=unknown
RUN go build -ldflags "-X main.commit=$GIT_COMMIT -X main.source=$SOURCE_HASH" -o /notification ./cmd/notification

FROM alpine:3.20
WORKDIR /app
ENV TZ=UTC
RUN apk add --no-cache ca-certificates tzdata
COPY --from=build /notification /notification
COPY services/notification-service/templates /app/templates
EXPOSE 8081
CMD ["/notification"]

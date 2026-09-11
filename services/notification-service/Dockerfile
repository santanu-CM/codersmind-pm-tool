FROM golang:1.22-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 TZ=UTC
COPY go.mod ./
COPY go.sum* ./
RUN go mod download
COPY . .
RUN go build -o /notification ./cmd/notification

FROM alpine:3.20
WORKDIR /app
ENV TZ=UTC
RUN apk add --no-cache ca-certificates tzdata
COPY --from=build /notification /notification
COPY templates /app/templates
EXPOSE 8081
CMD ["/notification"]

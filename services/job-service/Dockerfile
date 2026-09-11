FROM golang:1.22-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 TZ=UTC
COPY go.mod ./
COPY go.sum* ./
RUN go mod download
COPY . .
RUN go build -o /job ./cmd/job

FROM alpine:3.20
WORKDIR /app
ENV TZ=UTC
RUN apk add --no-cache ca-certificates tzdata
COPY --from=build /job /job
EXPOSE 8082
CMD ["/job"]

module github.com/codersmind/realtime-service

go 1.22

require (
	github.com/codersmind/redisutil v0.0.0
	github.com/golang-jwt/jwt/v5 v5.2.1
	github.com/redis/go-redis/v9 v9.7.3
)

replace github.com/codersmind/redisutil => ../../packages/redisutil

require (
	github.com/cespare/xxhash/v2 v2.2.0 // indirect
	github.com/dgryski/go-rendezvous v0.0.0-20200823014737-9f7001d12a5f // indirect
)

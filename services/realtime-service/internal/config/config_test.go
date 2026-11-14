package config

import (
	"strings"
	"testing"
)

func TestValidateJWTSecret(t *testing.T) {
	long := strings.Repeat("k", 48)
	cases := []struct {
		name    string
		secret  string
		appEnv  string
		wantErr bool
	}{
		{"empty is rejected in development", "", "development", true},
		{"empty is rejected in production", "", "production", true},
		{"compose placeholder allowed in development", "replace-me-before-running-api", "development", false},
		{"compose placeholder rejected in production", "replace-me-before-running-api", "production", true},
		{"api placeholder rejected in production", "dev-only-change-me", "production", true},
		{"short secret rejected in production", "short-secret", "production", true},
		{"long secret accepted in production", long, "production", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := validateJWTSecret(tc.secret, tc.appEnv)
			if (err != nil) != tc.wantErr {
				t.Fatalf("validateJWTSecret(%q, %q) error = %v, wantErr %v", tc.secret, tc.appEnv, err, tc.wantErr)
			}
		})
	}
}

func TestLoadRequiresJWTSecret(t *testing.T) {
	t.Setenv("JWT_SECRET", "")
	t.Setenv("APP_ENV", "")
	if _, err := Load(); err == nil {
		t.Fatal("Load() should fail when JWT_SECRET is unset")
	}

	t.Setenv("JWT_SECRET", "replace-me-before-running-api")
	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() in development with the compose default: %v", err)
	}
	if cfg.JWTSecret != "replace-me-before-running-api" {
		t.Fatalf("JWTSecret = %q", cfg.JWTSecret)
	}

	t.Setenv("APP_ENV", "production")
	if _, err := Load(); err == nil {
		t.Fatal("Load() should reject the placeholder secret in production")
	}
}

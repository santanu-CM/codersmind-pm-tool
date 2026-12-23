// Package objectstore adapts an S3-compatible bucket (MinIO locally, R2 in
// production) to cleanup.Objects.
package objectstore

import (
	"context"
	"fmt"
	"net/url"

	"github.com/codersmind/job-service/internal/jobs/cleanup"
	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

type Config struct {
	Endpoint       string // e.g. http://minio:9000 or https://<account>.r2.cloudflarestorage.com
	AccessKeyID    string
	SecretKey      string
	Bucket         string
	Region         string
	ForcePathStyle bool
}

type Store struct {
	Client *minio.Client
	Bucket string
}

func New(cfg Config) (*Store, error) {
	u, err := url.Parse(cfg.Endpoint)
	if err != nil || u.Host == "" {
		return nil, fmt.Errorf("R2_ENDPOINT must be an absolute http(s) URL")
	}
	lookup := minio.BucketLookupAuto
	if cfg.ForcePathStyle {
		lookup = minio.BucketLookupPath
	}
	client, err := minio.New(u.Host, &minio.Options{
		Creds:        credentials.NewStaticV4(cfg.AccessKeyID, cfg.SecretKey, ""),
		Secure:       u.Scheme == "https",
		Region:       cfg.Region,
		BucketLookup: lookup,
	})
	if err != nil {
		return nil, err
	}
	return &Store{Client: client, Bucket: cfg.Bucket}, nil
}

func (s *Store) List(ctx context.Context, prefix string, fn func(cleanup.Object) error) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	for obj := range s.Client.ListObjects(ctx, s.Bucket, minio.ListObjectsOptions{Prefix: prefix, Recursive: true}) {
		if obj.Err != nil {
			return obj.Err
		}
		if err := fn(cleanup.Object{Key: obj.Key, LastModified: obj.LastModified}); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) Delete(ctx context.Context, key string) error {
	return s.Client.RemoveObject(ctx, s.Bucket, key, minio.RemoveObjectOptions{})
}

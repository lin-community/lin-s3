# lin-s3

Production-grade, 100% pure-Lin S3-compatible object storage daemon rivaling RustFS and MinIO, featuring `k=4, m=2` Reed-Solomon erasure coding, SHA-256 bit-rot auto-healing, AWS SigV4 + Presigned URLs, Multipart Uploads, WORM Object Lock, Argon2id/TOTP IAM, Prometheus metrics, and a built-in `loom-ui` Web Admin Console.

## Features (v0.1.0)

- **Reed-Solomon `k=4, m=2` Erasure Coding & Self-Healing (`src/erasure_store.lin`)**:
  - Splits objects into 4 data + 2 parity shards across 6 disk directories (`d0..d5`) using `lin-community/erasure` (`GF(2^8)` SIMD Reed-Solomon).
  - Stores independent per-shard SHA-256 digests and `storage-kit` CRC32C checksums with atomic `temp + rename` persistence.
  - Automatically detects missing or bit-rotted shards (up to 2 simultaneous faults), reconstructs byte-identical payloads on read, and supports on-demand/auto self-healing (`HealObject`, `HealBucket`).
- **AWS SigV4 & Presigned URLs (`src/sigv4.lin`)**:
  - Full canonical request, `x-amz-content-sha256` / `UNSIGNED-PAYLOAD` verification, ±15 minute clock-skew enforcement, `X-Amz-Expires` (`1..604800s`) bounds, and constant-time signature comparison (`std.crypto.ConstantTimeEq`).
- **S3 HTTP API & Multipart Upload (`src/s3_api.lin`, `src/multipart.lin`)**:
  - Buckets: `ListBuckets`, `CreateBucket`, `HeadBucket`, `DeleteBucket` (`409 BucketNotEmpty`), `ListObjectsV2` (`prefix`, `delimiter`, `continuation-token`, `max-keys`).
  - Objects: `PutObject` (`magic-mime` sniffing, ETag, `x-amz-meta-*`, Object Lock WORM `COMPLIANCE`/`GOVERNANCE`), `GetObject` (`Range` `206`/`416`, `If-None-Match` `304`), `HeadObject`, `DeleteObject` (WORM `403 AccessDenied`).
  - Multipart: `POST ?uploads` (UUIDv7 `uploadId`), `PUT ?partNumber&uploadId`, `POST ?uploadId` (`<CompleteMultipartUpload>` parsed via `xml`), `DELETE ?uploadId`.
  - All XML emitted strictly via `lin-community/xml` (`XmlWriter`).
- **IAM, Argon2id + TOTP & WAL Audit (`src/iam.lin`)**:
  - Multi-AccessKey scoped bucket roles (`read` / `write` / `admin`), enable/disable/revoke, and bucket visibility (`private` / `public-read`).
  - Zero hardcoded default passwords: `prod` mode fails closed unless `LIN_S3_ROOT_USER` and `LIN_S3_ROOT_PASSWORD` (`>=12` chars) are provided; `dev` mode generates CSPRNG credentials.
  - Console login hashed with Argon2id (`lin-community/argon2`) + optional RFC 6238 TOTP (`lin-community/auth-extra`).
  - Append-only CRC32C WAL audit log backed by `lin-community/storage-kit`.
- **Built-in `loom-ui` Web Console (`/_console/*`) & Ops Endpoints**:
  - Per-response CSPRNG CSP nonce, `HttpOnly; SameSite=Strict` cookies, and constant-time CSRF tokens on all mutating POST actions.
  - Disk health (`d0..d5`) dashboard, bucket/object browser with WORM status & presigned links, IAM key manager, one-click self-heal, and audit log viewer.
  - Operational endpoints: `/healthz`, `/readyz`, `/metrics` (Prometheus text exposition via `lin-community/prometheus`).

## Quick Start

```bash
export LIN_S3_ROOT_USER=adminroot
export LIN_S3_ROOT_PASSWORD="StrongProductionPassword!2026"
lin run ./cmd/lin-s3 -- --listen 127.0.0.1:9000 --data-dir ./data --mode prod
```

## Roadmap & v0.1 Scope

- **v0.1.0**: Pure-Lin HTTP/1.1 S3 server, `k=4, m=2` Reed-Solomon erasure coding, bit-rot auto-healing, SigV4 + Presigned URLs, Multipart Upload, WORM Object Lock, Argon2id/TOTP IAM, `loom-ui` Console, and Prometheus metrics (zero `tls`/`tlcp` dependencies).
- **v0.2.0 (Planned)**: Native TLS 1.3 & GM TLCP termination via `lin-community/tls` once mTLS / server termination is integrated, plus distributed multi-node erasure sets.

## License

Apache-2.0. See [LICENSE](LICENSE).

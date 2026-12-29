# lin-s3

Production-grade, 100% pure-Lin S3-compatible object storage daemon rivaling RustFS and MinIO, featuring `k=4, m=2` Reed-Solomon erasure coding, SHA-256 bit-rot auto-healing, AWS SigV4 + Presigned URLs, Multipart Uploads, WORM Object Lock, native TLS 1.3 (+ optional mTLS) & GM/T 0024 TLCP 1.1 termination, WAL-persisted Argon2id/TOTP IAM, Prometheus metrics, and a built-in `loom-ui` Web Admin Console.

## Features (v0.2.0)

- **Native TLS 1.3 (+ mTLS) & GM/T 0024 TLCP 1.1 Termination (`src/tls_listener.lin`)**:
  - Real encrypted socket listeners backed by `lin-community/tls` (`>=0.5.0`) and `lin-community/tlcp` (`>=0.1.4`).
  - Zero-downtime certificate hot-swap snapshots via `S3TlsManager` (`Epoch()` versioning); fail-closed validation on missing/partial credentials, invalid PEM/DER, or `requireClientAuth` without CA roots.
  - Strict anti-smuggling HTTP/1.1 framing (rejects obs-fold, CTL/CRLF injection, duplicate `Host`, `Content-Length` + `Transfer-Encoding` conflicts) and automatic stripping of untrusted client-spoofed `x-tls-client-cn` headers.
  - Automatically appends `Secure` to `/_console` `HttpOnly; SameSite=Strict` session cookies on TLS/TLCP connections.
- **Durable WAL-Persisted Sub-IAM AccessKeys (`src/iam.lin`)**:
  - Every `CreateAccessKey`, `SetAccessKeyEnabled`, and `RevokeAccessKey` mutation is fsynced to `<dataDir>/iam.wal` using `storage_kit.WalWriter` before updating in-memory state.
  - Sub-IAM secret keys are encrypted at rest via AES-256-GCM with random 12-byte nonces and `op|accessKey` AAD (keyed from `LIN_S3_IAM_WAL_KEY` / `--iam-wal-key` when provided, or derived from the root password otherwise). Never logged in plaintext.
  - Fail-closed startup replay verifies CRC32C framing, rejects truncated tails or corrupt records, rejects wrong decryption keys, and permanently prevents resurrection of revoked keys.
- **Reed-Solomon `k=4, m=2` Erasure Coding & Self-Healing (`src/erasure_store.lin`)**:
  - Splits objects into 4 data + 2 parity shards across `d0..d5` using `lin-community/erasure` (`GF(2^8)` SIMD Reed-Solomon).
  - Stores per-shard SHA-256 digests and `storage-kit` CRC32C checksums with atomic `temp + rename` writes.
  - Tolerates up to 2 simultaneous faults (missing or bit-rotted shards) with transparent reconstruction and on-demand/auto self-healing (`HealObject`, `HealBucket`).
- **AWS SigV4, Presigned URLs, S3 HTTP API & Multipart Upload (`src/sigv4.lin`, `src/s3_api.lin`, `src/multipart.lin`)**:
  - Full canonical request, `x-amz-content-sha256` / `UNSIGNED-PAYLOAD`, ±15 minute clock-skew window, `X-Amz-Expires` (`1..604800s`), constant-time signature verification.
  - Buckets (`ListBuckets`, `CreateBucket`, `HeadBucket`, `DeleteBucket` `409`, `ListObjectsV2`), Objects (`PutObject` with `magic-mime` & WORM `COMPLIANCE`/`GOVERNANCE` immutability on `PUT`/`DELETE`/`Multipart`, `GetObject` with `Range` `206`/`416` & `If-None-Match` `304`, `HeadObject`, `DeleteObject`), and UUIDv7 Multipart Upload.
  - All XML emitted strictly via `lin-community/xml` (`XmlWriter`).
- **IAM Security, `loom-ui` Web Console (`/_console/*`) & Ops Endpoints**:
  - Zero hardcoded default passwords (`prod` mode fails closed without `LIN_S3_ROOT_USER` and `LIN_S3_ROOT_PASSWORD` ≥ 12 chars).
  - Argon2id password hashing, optional RFC 6238 TOTP with atomic replay protection (`lastTotpStep`), bounded console sessions (`MAX_CONSOLE_SESSIONS = 1024`), per-response CSPRNG CSP nonce (fail-closed `500`), constant-time CSRF checks, and CRC32C `audit.wal`.
  - Operational endpoints: `/healthz`, `/readyz`, `/metrics`.

## Quick Start

### Plain HTTP (local/internal)

```bash
export LIN_S3_ROOT_USER=adminroot
export LIN_S3_ROOT_PASSWORD="StrongProductionPassword!2026"
lin run ./cmd/lin-s3 -- --listen 127.0.0.1:9000 --data-dir ./data --mode prod
```

### HTTPS (TLS 1.3 + optional mTLS) & Persistent IAM WAL Key

```bash
export LIN_S3_ROOT_USER=adminroot
export LIN_S3_ROOT_PASSWORD="StrongProductionPassword!2026"
export LIN_S3_IAM_WAL_KEY="IndependentMasterKeyForIamWal!2026"
lin run ./cmd/lin-s3 -- \
  --listen 0.0.0.0:9443 \
  --data-dir ./data \
  --mode prod \
  --tls-cert ./certs/server.pem \
  --tls-key ./certs/server-key.pem \
  --tls-client-ca ./certs/client-ca.pem \
  --tls-require-client-auth
```

### GM/T 0024 Dual-Certificate TLCP 1.1

```bash
lin run ./cmd/lin-s3 -- \
  --listen 0.0.0.0:9443 \
  --tlcp-listen 0.0.0.0:9444 \
  --tls-cert ./certs/server.pem --tls-key ./certs/server-key.pem \
  --tlcp-sign-cert ./gm/sign.der --tlcp-sign-key ./gm/sign.key \
  --tlcp-enc-cert ./gm/enc.der --tlcp-enc-key ./gm/enc.key
```

> Note: TLCP SM2 private keys (`--tlcp-sign-key` / `--tlcp-enc-key`) expect 32 raw scalar bytes; certificates accept DER or single-block PEM.

## License

Apache-2.0. See [LICENSE](LICENSE).

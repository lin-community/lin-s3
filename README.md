English | [简体中文](README.zh-CN.md)

# lin-s3

Production-grade, 100% pure-Lin S3-compatible object storage daemon (`v0.3.10`), powered by `smart-http ^0.2.0` L7 ingress (RFC 9112 request-smuggling defense, bounded streaming multipart uploads, unlimited keep-alive, and zero-leak `RequestCtxPool` SigV4 header zeroization), `k=4, m=2` Reed-Solomon erasure coding with SHA-256 bit-rot auto-healing and `fsync + rename` atomic durability, AWS SigV4 + Presigned URLs, Multipart Uploads, WORM Object Lock, TLS 1.3 (+ optional mTLS) & GM/T 0024 SM2 dual-certificate TLCP 1.1 termination, WAL-persisted encrypted Argon2id/TOTP IAM, Prometheus metrics, and a zero-CDN `svg`/`icons`/`chart`/`loom-ui` Web Admin Console.

## Installation

Requires **Lin `>=0.22.0`**.

```toml
[dependencies]
lin_s3 = { pkg = "lin-community/lin-s3", version = "^0.3.10" }
```

## Architecture & Directory Layout (`src/` Acyclic DAG)

```text
lin-s3/
├── cmd/lin-s3/main.lin          # Standalone CLI binary wired to SmartS3Server (HTTP/TLS/TLCP)
└── src/
    ├── lin_s3.lin               # Root facade re-exporting public APIs
    ├── core/errors.lin          # Typed S3/storage error hierarchy
    ├── auth/                    # IAM (encrypted iam.wal) & AWS SigV4 / Presigned URLs
    │   ├── iam.lin
    │   └── sigv4.lin
    ├── storage/                 # RS(4+2) erasure coding & UUIDv7 multipart uploads
    │   ├── erasure_store.lin
    │   └── multipart.lin
    ├── console/console.lin      # Zero-CDN Web Admin Console (loom-ui + svg + icons + chart)
    ├── api/s3_api.lin           # S3 HTTP API, WORM Object Lock, Range/ETag, XmlWriter
    ├── tls/tls_listener.lin     # Certificate snapshot manager (TLS 1.3/mTLS & TLCP KeyUsage) + legacy listeners
    └── ingress/smart_ingress.lin # smart-http ^0.2.0 S3 HTTP/TLS/TLCP streaming ingress adapter
```

## Features (v0.3.10)

- **High-Performance `smart-http ^0.2.0` S3 Ingress (`src/ingress/smart_ingress.lin`)**:
  - `SmartS3Server` (`BindHttp`, `BindTls`, `BindTlcp`), `SmartS3Handler` (`smart_http.HttpHandler`), and `S3StreamUploadDispatcher` (`smart_http.StreamBodyHandlerFn`).
  - Strict RFC 9112 request-smuggling defense (`HttpLimits` rejecting `CL+TE`, duplicate `Host`, obs-fold, CTL/CRLF injection).
  - Bounded streaming request bodies (`PutObject` & Multipart `UploadPart` including `Transfer-Encoding: chunked`) enforcing `maxBodyBytes` with fail-closed `413 EntityTooLarge` and post-request buffer zeroization.
  - Unlimited keep-alive (`maxKeepAliveRequests = 0`), `TCP_NODELAY`, coalesced pipelined batching, and zero-leak `RequestCtxPool` explicitly zeroizing SigV4 `Authorization` headers and console session cookies before context reuse (`PoolStats()`).
  - Native TLS 1.3 (+ optional mTLS) via `.WithTls(...)` and GM/T 0024-2014 SM2 dual-certificate `tlcp ^0.1.4` listener mode via `.WithTlcp(...)` (`ECC_SM4_GCM_SM3` & `ECC_SM4_CBC_SM3`, automatic stripping of untrusted `x-tls-client-cn` and stamping of verified `PeerSubject()`, plus automatic `Secure` cookies on `/_console`).
- **Zero-CDN Embedded Web Admin Console (`src/console/console.lin`)**:
  - Combines `loom-ui`, `svg ^0.1.0` (`svg.SanitizeSvg`), `icons ^0.1.0` (`DefaultIconSet`), and `chart ^0.2.1` (`chart.RenderSvg`) with zero external CDNs.
  - Strict per-response CSPRNG `Content-Security-Policy` nonce (`default-src 'none'; style-src 'self' 'nonce-...'`, no `'unsafe-inline'` or `'unsafe-eval'`), `X-Frame-Options: DENY`, `HttpOnly; SameSite=Strict` (+ `Secure` on TLS/TLCP) cookies, and constant-time CSRF verification.
  - Renders XSS-safe inline vector SVG charts for `RS(4+2)` disk health (`d0..d5`), erasure fault-tolerance budget & inventory, and live S3 request/throughput/self-heal telemetry alongside sanitized geometric vector icons.
- **TLS 1.3 (+ mTLS) & GM/T 0024 SM2 Dual-Certificate TLCP 1.1 Management (`src/tls/tls_listener.lin`)**:
  - `S3TlsManager` enforces fail-closed X.509 validation including GM/T 0024 dual-certificate KeyUsage separation (`tlcp.VerifyDualCertChainAt`: `digitalSignature` on signing cert; `keyEncipherment`/`dataEncipherment` on encryption cert) and zero-downtime certificate hot-swap snapshots.
- **Durable Encrypted WAL-Persisted Sub-IAM AccessKeys (`src/auth/iam.lin`)**:
  - Every `CreateAccessKey`, `SetAccessKeyEnabled`, and `RevokeAccessKey` mutation is fsynced to `<dataDir>/iam.wal` via `storage.WalWriter` before mutating memory, encrypted at rest with AES-256-GCM (random 12-byte nonce + `op|accessKey` AAD, key zeroized immediately via `cipher.Zeroize()`).
  - Zero hardcoded default passwords (`prod` mode fails closed without `LIN_S3_ROOT_USER` and `LIN_S3_ROOT_PASSWORD` >= 12 chars), Argon2id password hashing, optional RFC 6238 TOTP with atomic replay protection (`lastTotpStep`), bounded console sessions (`MAX_CONSOLE_SESSIONS = 1024`), and CRC32C `audit.wal`.
- **Reed-Solomon `k=4, m=2` Erasure Coding & Self-Healing (`src/storage/erasure_store.lin`)**:
  - Splits objects into 4 data + 2 parity shards across `d0..d5` using `lin-community/erasure` (`GF(2^8)` SIMD Reed-Solomon) with per-shard SHA-256 digests, `storage` CRC32C checksums, crash-safe `fsync + rename` atomic writes, and startup orphan `.tmp.*` purge.
  - Tolerates up to 2 simultaneous faults (missing or bit-rotted shards) with transparent reconstruction and on-demand/auto self-healing (`HealObject`, `HealBucket`).
- **AWS SigV4, Presigned URLs, S3 HTTP API, WORM & Multipart Upload (`src/auth/sigv4.lin`, `src/auth/redact.lin`, `src/api/s3_api.lin`, `src/storage/multipart.lin`)**:
  - Full canonical request, `x-amz-content-sha256` / `UNSIGNED-PAYLOAD`, ±15 minute clock-skew window, `X-Amz-Expires` (`1..604800s`), constant-time signature verification, and automatic SigV4 credential/signature/cookie/secret redaction (`RedactSigV4Secrets`) applied to all `audit.wal` & in-memory audit events.
  - Buckets (`ListBuckets`, `CreateBucket`, `HeadBucket`, `DeleteBucket` `409`, `ListObjectsV2`), Objects (`PutObject` with `magic-mime` & WORM `COMPLIANCE`/`GOVERNANCE` immutability on `PUT`/`DELETE`/`Multipart`, `GetObject` with `Range` `206`/`416` & `If-None-Match` `304`, `HeadObject`, `DeleteObject`), UUIDv7 Multipart Upload with startup orphan-staging purge and per-part on-disk SHA-256 verification on `Complete`, and `/healthz`, `/readyz` (RS quorum-aware `200`/`503`), `/metrics` (Prometheus).

## Quick Start

### Plain HTTP (`smart-http` L7 Ingress)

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

## Verification & Benchmarks (v0.3.10)

Verified on `aarch64-macos` with `lin 0.22.0`:

- **Static Checks**: `lin fmt --check .` OK; `lin check --deny-warnings --include-tests .`, `lin check --target x86_64-linux --deny-warnings .`, and `lin check --deny-warnings cmd/lin-s3` all `0` warnings; `lin semver-check --rev 0.3.9 .` reports `0 breaking`.
- **Test Matrix (`lin test --no-cache`)**: `32/32` passing across default, `--opt speed`, and `--race` — covering concurrent keep-alive `smart-http` S3 CRUD, bounded streaming/chunked Multipart Upload, corrupt-ETag / mismatched-part-ETag / on-disk bit-rotted staged-part rejection, partial/aborted multipart cleanup & crash-restart orphan purge, `/healthz` & `/readyz` quorum `200`/`503` transitions, SigV4/secret `audit.wal` redaction (`RedactSigV4Secrets`), path-traversal/invalid-bucket-key fail-closed rejection, RS(4+2) physical bit-rot auto-healing and crash-recovery tests, RFC 9112 smuggling & `413` caps, SigV4 `Authorization` pool zeroization, TLS 1.3 + mTLS, real SM2 dual-certificate TLCP 1.1 (`ECC_SM4_GCM_SM3` & `ECC_SM4_CBC_SM3` + mTLS + KeyUsage enforcement), and zero-CDN CSP-nonce console SVG/icon/chart rendering.
- **Micro-Benchmarks (`lin bench --opt speed --samples 3 --time 100ms .`, Lin 0.22.0)**:
  - `BenchSigV4SignAndVerify`: `8.5 us` median (`4.9 MB/s`, `45 B / 1 alloc`)
  - `BenchConsoleInlineSvgChartsAndIcons`: `34.2 us` median (`14.9 KB / 35 allocs`)
  - `BenchSmartHttpS3IngressConnEngineZeroize`: `5.9 us` median (`24.6 MB/s`, `1.4 KB / 14 allocs`)
  - `BenchErasure4_2EncodeAndCrc32c1MB`: `213.1 us` median (`4.58 GB/s`, `0 B / 0 allocs`)
- **Concurrent Stress & Fault-Injection Soak (`63.07s`, 8 concurrent TCP keep-alive workers, `--opt speed`, `aarch64-macos`)**:
  - `76,284` live SigV4 S3 requests (`1,209 ops/sec`, `231.11 MiB` payload transferred), `p50=1.37 ms`, `p95=27.70 ms`, `p99=48.10 ms`, peak RSS `49.05 MiB`, `0` unexpected errors/panics/leaks; verified `2,378` corrupt-ETag rejections + recoveries, `2,378` missing-part rejections, `2,378` partial-upload abort cleanups, `598` live RS(4+2) shard-loss + bit-rot auto-heals, `1,192` path-traversal blocks, `2,384` `/healthz`+`/readyz` checks + degraded `503->200` transition, and `0` `audit.wal` secret leaks. (24h `x86_64-linux` soak not run in this release.)

## Notes

- Console sessions are bounded in memory (`MAX_CONSOLE_SESSIONS = 1024`).

## License

Apache-2.0. See [LICENSE](LICENSE).

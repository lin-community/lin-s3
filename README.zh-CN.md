# lin-s3

生产级 100% 纯 Lin S3 兼容对象存储系统（对标 RustFS / MinIO），内置 `k=4, m=2` Reed-Solomon 纠删码、SHA-256 Bit-rot 自动检测与自愈、AWS SigV4 与预签名 URL、分段上传、WORM 对象锁、原生 TLS 1.3（含可选 mTLS）与国密 GM/T 0024 TLCP 1.1 终结、WAL 持久化 Argon2id/TOTP IAM、Prometheus 指标与 `loom-ui` Web 管理后台。

## 核心能力（v0.2.0）

- **原生 TLS 1.3（含 mTLS）与国密 TLCP 1.1 终结（`src/tls_listener.lin`）**：
  - 接入纯 Lin `lin-community/tls`（`>=0.5.0`）与 `lin-community/tlcp`（`>=0.1.4`）真实加密监听。
  - 通过 `S3TlsManager` 实现每连接配置快照零停机证书热切；半套凭据、无效 PEM/DER、`requireClientAuth` 缺少 CA 均在启动前 fail-closed 拒启。
  - 内置严格反走私 HTTP/1.1 解析器（拦截 obs-fold、CTL/CRLF 注入、重复 `Host` 与 `CL/TE` 冲突），并剥离客户端伪造的 `x-tls-client-cn` 头。
  - 在 TLS/TLCP 监听下自动为 `/_console` 会话 Cookie 附加 `Secure` 属性。
- **动态子 IAM AccessKey WAL 持久化（`src/iam.lin`）**：
  - 子 AccessKey 的创建、启停与吊销均通过 `storage_kit.WalWriter` 先落盘 `sync` 至 `<dataDir>/iam.wal` 再更新内存状态。
  - 子密钥在落盘时使用 AES-256-GCM（12B 随机 nonce + `op|accessKey` AAD）加密存储（支持独立主密钥 `LIN_S3_IAM_WAL_KEY` / `--iam-wal-key`，未设置时由 root 密码派生），绝不写入普通日志或明文落盘。
  - 重启回放严格校验 CRC32C、拒绝截断尾部或篡改记录、拒绝错误密钥，并永久防止已吊销密钥复活。
- **`k=4, m=2` Reed-Solomon 纠删码与 Bit-rot 自愈**：将对象切分为 4 数据片 + 2 校验片原子落盘至 `d0..d5`，容忍任意 2 盘缺片或静默字节翻转并支持读取自动重建与按需自愈。
- **AWS SigV4、预签名 URL、S3 HTTP API 与分段上传**：完整覆盖桶/对象/分段上传、`Range` 206/416、`If-None-Match` 304 与 WORM（`PUT`/`DELETE`/`Multipart` 均防覆盖），所有 XML 经 `xml.XmlWriter` 严格转义输出。
- **IAM 安全与 `loom-ui` Web 管理后台（`/_console/*`）**：零硬编码密码（`prod` 模式 fail-closed）、Argon2id + 原子防重放 TOTP（`lastTotpStep`）、有界会话（`MAX_CONSOLE_SESSIONS = 1024`）、CSPRNG CSP Nonce（失败 `500`）、全量 POST CSRF 防护、CRC32C `audit.wal` 以及 `/healthz`、`/readyz`、`/metrics`。

## 快速启动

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

如需同时启用国密 TLCP 1.1 监听，可额外指定 `--tlcp-listen 0.0.0.0:9444` 及 `--tlcp-sign-cert`/`--tlcp-sign-key`/`--tlcp-enc-cert`/`--tlcp-enc-key`（私钥为 32 字节原始 SM2 标量）。

## 许可证

[Apache-2.0](LICENSE)

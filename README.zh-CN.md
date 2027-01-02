[English](README.md) | 简体中文

# lin-s3

生产级 100% 纯 Lin S3 兼容对象存储系统（`v0.3.8`），接入 `smart-http ^0.2.0` 高性能 L7 接入层（严格 RFC 9112 防走私、有界流式分段上传、无限长连接与 `RequestCtxPool` 零泄漏 SigV4 授权头显式清零），内置 `k=4, m=2` Reed-Solomon 纠删码、SHA-256 Bit-rot 自动检测与自愈、`fsync + rename` 原子持久化、AWS SigV4 与预签名 URL、分段上传、WORM 对象锁、原生 TLS 1.3（含双向 mTLS）与国密 GM/T 0024 SM2 双证书 TLCP 1.1 终结、WAL 加密持久化 Argon2id/TOTP IAM、Prometheus 指标与零 CDN `svg`/`icons`/`chart`/`loom-ui` Web 管理后台。

## 安装

要求 **Lin `>=0.22.0`**。

```toml
[dependencies]
lin_s3 = { pkg = "lin-community/lin-s3", version = "^0.3.8" }
```

## 分层目录结构（`src/` 无环 DAG）

```text
lin-s3/
├── cmd/lin-s3/main.lin          # 独立 CLI 二进制入口（接入 SmartS3Server：HTTP/TLS/TLCP）
└── src/
    ├── lin_s3.lin               # 根门面，向后兼容导出公共 API
    ├── core/errors.lin          # 强类型 S3 与存储错误模型
    ├── auth/                    # IAM（加密 iam.wal）与 AWS SigV4 / 预签名 URL
    │   ├── iam.lin
    │   └── sigv4.lin
    ├── storage/                 # RS(4+2) 纠删码与 UUIDv7 分段上传
    │   ├── erasure_store.lin
    │   └── multipart.lin
    ├── console/console.lin      # 零 CDN Web 管理后台（loom-ui + svg + icons + chart）
    ├── api/s3_api.lin           # S3 HTTP API、WORM 对象锁、Range/ETag、XmlWriter
    ├── tls/tls_listener.lin     # 证书快照管理（TLS 1.3/mTLS 与 TLCP KeyUsage 校验）与兼容监听器
    └── ingress/smart_ingress.lin # smart-http ^0.2.0 S3 HTTP/TLS/TLCP 流式接入适配层
```

## 核心能力（v0.3.8）

- **`smart-http ^0.2.0` 高性能 S3 L7 接入层（`src/ingress/smart_ingress.lin`）**：
  - 提供 `SmartS3Server`（`BindHttp`、`BindTls`、`BindTlcp`）、`SmartS3Handler`（实现 `smart_http.HttpHandler`）与 `S3StreamUploadDispatcher`（有界流式请求体分发器）。
  - 内置严格 RFC 9112 请求走私防御（拦截 `CL+TE`、重复 `Host`、obs-fold、CTL/CRLF 注入）。
  - 支持有界流式上传（`PutObject` 及含 `Transfer-Encoding: chunked` 的分段上传 `UploadPart`），超限 fail-closed 返回 `413 EntityTooLarge` 并在请求结束后立即清零缓冲区。
  - 默认 `maxKeepAliveRequests = 0`（无限长连接）、`TCP_NODELAY`、管线化合并刷写，并通过 `RequestCtxPool` 在上下文复用前显式清零 SigV4 `Authorization` 头与控制台 Cookie（`PoolStats()` 可观测）。
  - 直接复用 `smart-http` 原生 `.WithTls(...)` 与 `.WithTlcp(...)` 传输适配器支持 TLS 1.3（+mTLS）与国密 GM/T 0024 SM2 双证书 TLCP 1.1（`ECC_SM4_GCM_SM3` / `ECC_SM4_CBC_SM3`），剥离伪造 `x-tls-client-cn` 头并在加密连接下自动为 `/_console` 会话 Cookie 附加 `Secure` 属性。
- **零 CDN 嵌入式 Web 管理后台（`src/console/console.lin`）**：
  - 集成 `loom-ui`、`svg ^0.1.0`（`svg.SanitizeSvg`）、`icons ^0.1.0`（`DefaultIconSet`）与 `chart ^0.2.1`（`chart.RenderSvg`），零外部 CDN 依赖。
  - 每次响应生成独立 CSPRNG `Content-Security-Policy` Nonce（`default-src 'none'; style-src 'self' 'nonce-...'`，禁止 `'unsafe-inline'` 与 `'unsafe-eval'`）、`X-Frame-Options: DENY`、`HttpOnly; SameSite=Strict` Cookie 与恒定时间 CSRF 校验。
  - 在总览页内联渲染 XSS 安全的矢量 SVG 图表与图标：包括 `RS(4+2)` 磁盘健康度（`d0..d5`）、纠删码容错余量与对象统计、以及实时 S3 吞吐与自愈遥测图表。
- **TLS 1.3（+mTLS）与国密 SM2 双证书 TLCP 1.1 证书管理（`src/tls/tls_listener.lin`）**：
  - `S3TlsManager` 在安装阶段 fail-closed 严格校验 X.509 与 GM/T 0024 双证书 KeyUsage 分离（`tlcp.VerifyDualCertChainAt`：签名证书具备 `digitalSignature`，加密证书具备 `keyEncipherment`/`dataEncipherment`），并支持零停机热切快照。
- **动态子 IAM AccessKey 加密 WAL 持久化（`src/auth/iam.lin`）**：
  - 子密钥的创建、启停与吊销经 `storage.WalWriter` 先落盘 `sync` 至 `<dataDir>/iam.wal`，使用 AES-256-GCM（12B 随机 nonce + `op|accessKey` AAD，临时轮密钥经 `cipher.Zeroize()` 立即清零）加密存储；零硬编码密码（`prod` 模式 fail-closed）、Argon2id + 原子防重放 TOTP、有界会话（`MAX_CONSOLE_SESSIONS = 1024`）与 CRC32C `audit.wal`。
- **`k=4, m=2` Reed-Solomon 纠删码与 Bit-rot 自愈（`src/storage/erasure_store.lin`）**：将对象切分为 4 数据片 + 2 校验片经 `fsync + rename` 原子落盘至 `d0..d5`（重启自动清理孤儿 `.tmp.*` 临时文件），容忍任意 2 盘缺片或静默字节翻转并支持读取自动重建与按需自愈。
- **AWS SigV4、预签名 URL、S3 HTTP API、WORM 与分段上传**：完整覆盖桶/对象/分段上传、`Range` 206/416、`If-None-Match` 304 与 WORM（`PUT`/`DELETE`/`Multipart` 均防覆盖），所有 XML 经 `xml.XmlWriter` 严格转义输出，并提供 `/healthz`、`/readyz`、`/metrics`。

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

## 验证与基准（v0.3.8）

验证环境：`aarch64-macos`（`lin 0.22.0`）：

- **静态检查**：`lin fmt --check .` 通过；`lin check --deny-warnings --include-tests .`、`lin check --target x86_64-linux --deny-warnings .` 与 `lin check --deny-warnings cmd/lin-s3` 均 `0` 告警。
- **测试矩阵（`lin test --no-cache`）**：默认、`--opt speed`、`--race` 全部 `27/27` 通过，覆盖 `smart-http` 并发长连接 S3 CRUD、有界流式/分块 Multipart Upload、RS(4+2) 物理缺片+比特翻转回环自愈与崩溃恢复/孤儿 `.tmp` 清理/截断分片 fail-closed 测试、RFC 9112 防走私与 `413` 上限、SigV4 `Authorization` 池清零、TLS 1.3 + mTLS、真实国密 SM2 双证书 TLCP 1.1（`ECC_SM4_GCM_SM3` 与 `ECC_SM4_CBC_SM3` + mTLS + KeyUsage 校验）以及零 CDN CSP Nonce 控制台 SVG/图标/图表渲染。
- **微基准（`lin bench --opt speed --samples 3 --time 100ms .`）**：
  - `BenchSigV4SignAndVerify`：`7.0 us`（`6.0 MB/s`，`1 alloc`）
  - `BenchConsoleInlineSvgChartsAndIcons`：`31.4 us`
  - `BenchSmartHttpS3IngressConnEngineZeroize`：`5.2 us`（`28.2 MB/s`）
  - `BenchErasure4_2EncodeAndCrc32c1MB`：`150.7 us`（`6.48 GB/s`，`0 B / 0 allocs`）

## 说明

- 控制台会话保持在有界内存中（`MAX_CONSOLE_SESSIONS = 1024`）。

## 许可证

[Apache-2.0](LICENSE)

# lin-s3

生产级 100% 纯 Lin S3 兼容对象存储系统（对标 RustFS / MinIO），内置 `k=4, m=2` Reed-Solomon 纠删码、SHA-256 Bit-rot 自动检测与自愈、AWS SigV4 与预签名 URL、分段上传、WORM 对象锁、Argon2id/TOTP IAM、Prometheus 指标与 `loom-ui` Web 管理后台。

## 核心能力（v0.1.0）

- **`k=4, m=2` Reed-Solomon 纠删码与 Bit-rot 自愈**：将对象切分为 4 数据片 + 2 校验片原子落盘至 `d0..d5`，独立记录每片 SHA-256 与整对象 CRC32C；容忍任意 2 盘缺片或静默字节翻转，读取自动 RS 重建并支持按需原地修复（`HealObject` / `HealBucket`）。
- **AWS SigV4 与预签名 URL**：完整规范请求校验、`x-amz-content-sha256` / `UNSIGNED-PAYLOAD`、±15 分钟时钟偏差窗口、`X-Amz-Expires` 边界与常数时间签名比对。
- **S3 HTTP API 与流式分段上传**：支持 `ListBuckets`/`CreateBucket`/`HeadBucket`/`DeleteBucket`（非空 409）、`ListObjectsV2`、`PutObject`（`magic-mime` 嗅探与 WORM 对象锁）、`GetObject`（`Range` 206/416、`If-None-Match` 304）、`HeadObject`、`DeleteObject`（WORM 403）及 UUIDv7 分段上传，所有 XML 经 `xml.XmlWriter` 严格转义输出。
- **零硬编码密码 IAM 与 WAL 审计**：`prod` 模式未配置 `LIN_S3_ROOT_USER`/`LIN_S3_ROOT_PASSWORD`（≥12 位）直接 fail-closed；多 AccessKey 细粒度权限域、Argon2id + 可选 TOTP 登录、`storage-kit` CRC32C WAL 审计日志。
- **`loom-ui` Web 管理后台（`/_console/*`）与运维端点**：每次响应生成 CSPRNG CSP Nonce、`HttpOnly; SameSite=Strict` 会话 Cookie、全量 POST CSRF 防护；提供 `d0..d5` 盘健康度看板、桶/对象浏览、IAM 管理、一键自愈与 `/healthz`、`/readyz`、`/metrics`。

## v0.1 边界与 v0.2 路线图

- **v0.1.0**：零 `tls`/`tlcp` 依赖，专注纯 Lin HTTP S3 内核与单机 6 盘纠删码可靠性。
- **v0.2.0（规划中）**：接入原生 TLS 1.3 与国密 TLCP 终结及多节点分布式纠删集。

## 许可证

[Apache-2.0](LICENSE)

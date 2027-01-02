# command-runner

以仓库为单位管理并一键运行命令行命令的 Fast Window v5 桌面应用（Tauri v2 壳 + React/Vite 前端 + Go sidecar + 独立 Go CLI 架构），全面对齐 `eucli-repo-base` 与 `eucli-test-base` 纯标准库 Go 开发治理底座（模板版本以 `eucli-templates.json` 为唯一事实源）。

**职责边界**
- 负责：以仓库为维度管理命令、收藏夹、快捷运行与终端继承策略，并在对应仓库目录下执行命令；通过外部控制 HTTP API 配合配套 CLI 管理配置。
- 不负责：维护独立外部私有发布 CLI（桌面应用与独立 CLI 的打包封装、校验与发布统一由本仓 GitHub Actions 云端发布流程完成，基于 `eucli-projects/fast-window-release-workflows` 与 `eucli-projects/eucli-cli-release-workflows`，无外部私有 CLI 依赖）；外部控制接口仅管理配置，不暴露命令执行或进程控制能力。

## 场景速查（先用现成工具，不另起炉灶）

- **本地看桌面效果 / 联调**：用 [dev-preview](.dev-tools/dev-preview/README.md) 一键拉起隔离桌面实例（默认灌入 `showcase` 预设、自动分配 CDP 端口并支持静默模式），不散装起进程。
- **造客户端测试数据**：优先用 [eucli-testdata（应用业务造数）](.dev-tools/eucli-testdata/README.md) 灌入仓库/命令/收藏夹/快捷执行/设置预设，缺场景往生成器里补，不手拼假配置。
- **命令行管理配置**：用仓内独立 Go CLI [command-runner-cli](cli/README.md) 管理仓库、命令、收藏夹与快捷运行配置，不手搓本地 HTTP 请求。
- **改动验收**：统一经 [run-actions](.dev-tools/cmd/run-actions/README.md) 驱动 `eucli-run.json` 动作（轻检跑本机 `verify-static` / `verify-unit` / `verify-fast`，重型真机 `verify-instances` / `verify-all` 默认经 [ci-route](.dev-tools/cmd/ci-route/README.md) 走云端 CI 并在结束后自动归档日志，可随时用 `ci-logs-sync` 补拉最近 100 次云端日志）。

## 完整总目录

### 一、开发、配置与外部控制 CLI（[文档总索引](docs/README.md)）

| 章节 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [开发、构建与测试](docs/development.md) | 本地启动、Go sidecar / Tauri / CLI 构建、全量自动化验证清单与云端 CI 协作流 | 初次接手、本地开发、跑验证或提 PR 时 |
| [命令行工具 (`cli/`)](cli/README.md) | 独立配置管理 CLI `command-runner-cli` 的定位、安全边界、便携配置与构建 | 通过命令行管理配置或单独构建 CLI 时 |
| [开发配置 (`dev/`)](dev/README.md) | 本机编译产物与发版包输出目录覆盖规则 | 需要把构建/打包输出改到自定义目录时 |
| [启动配置 (`launch/`)](launch/README.md) | 同机多实例隔离标识、数据目录与开发服务器端口配置 | 本机多分支或同时运行多份实例时 |

### 二、纯 Go 治理底座、业务造数与本地预览工具（[开发工具总索引](.dev-tools/README.md)）

| 工具 / 模块 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [共享支撑底座 (`common/`)](.dev-tools/common/README.md) | 纯标准库 Go 公共底座（`toolutil`/`localinst`/`testdatagen`/`ciroute`/`cilogs`/`actionrunner`/`preview`）与原生 CDP 支撑（`node-cdp/`） | 维护或新增验证原子、造数主题与原生 CDP 自动化脚本时 |
| [跨平台动作执行器 (`run-actions`)](.dev-tools/cmd/run-actions/README.md) | 读取 `eucli-run.json` 顺序或有界并行编排薄封装动作，防循环调用并透传退出码 | 本地或云端 CI 触发组合验证动作时 |
| [云端 CI 路由器 (`ci-route`)](.dev-tools/cmd/ci-route/README.md) | 重型验证默认云端 CI 路由器（自动接管/触发云端，跑完自动归档日志，保留 `*-local` 本机兜底） | 理解或排查 `verify-all` / `verify-instances` 路由行为时 |
| [云端日志滚动档案 (`ci-logs`)](.dev-tools/cmd/ci-logs/README.md) | 增量拉取最近 100 次云端测试与发版完整日志、作业耗时与汇总索引，自适应单仓/多分支空间落点并自带局部忽略 | 定期复盘云端耗时瓶颈、偶发抖动与历史失败根因时 |
| [基础造数 CLI (`cmd/eucli-testdata`)](.dev-tools/cmd/eucli-testdata/README.md) | `eucli-test-base` 纯标准库 Go 造数引擎参考 CLI（`list` / `generate` / `clean`） | 核验底座造数契约或复用 Go 造数原语时 |
| [应用业务造数器 (`eucli-testdata/`)](.dev-tools/eucli-testdata/README.md) | `command-runner` 业务测试数据生成器：空态、演示态、批量命令压力、定向注入与冻结异常样本 | 铺设可复现客户端业务测试数据或扩展业务造数主题时 |
| [本地隔离预览启动器 (`dev-preview`)](.dev-tools/dev-preview/README.md) | 本地隔离桌面预览启动器：自动灌数、分配 WebView2 CDP 端口与静默启动 | 一键拉起本地隔离桌面预览或联调时 |

### 三、基础底座验证原子（`eucli-test-base` 纯标准库 Go）

| 验证原子 | 干嘛的 | 覆盖边界 |
| --- | --- | --- |
| [verify-static-lint](.dev-tools/cmd/verify-static-lint/README.md) | Go 静态门禁原子 | `.dev-tools`、`backend-go` 与 `cli` 三模块的 `gofmt`、`go build`、`go vet`、`golangci-lint`（14 项 v2 基线 + `depguard` + `forbidigo`） |
| [verify-secret-scan](.dev-tools/cmd/verify-secret-scan/README.md) | 静态密钥扫描原子 | 工作区、暂存区与全量历史 `gitleaks` 脱敏扫描及运行时陷阱负向反证 |
| [verify-doc-check](.dev-tools/cmd/verify-doc-check/README.md) | 静态文档体检原子 | `edm` 严格模式死链、野文档、根 `README.md` 一跳硬门禁与双项负向反证 |
| [verify-ssot](.dev-tools/cmd/verify-ssot/README.md) | 单一事实源通用基线与定制引导原子 | 自动校验根清单版本一致性并输出五类单一事实源按仓核查方向（支持 `--json`） |
| [verify-lint-baseline](.dev-tools/cmd/verify-lint-baseline/README.md) | 多栈严格 Lint 配置基线与定制引导原子 | 递归校验全仓 Rust（`src-tauri/Cargo.toml`）与 TypeScript（`tsconfig.json`/`eslint.config.mjs`）严格 Lint 基线（`LINT-09/10`） |
| [verify-timeout-baseline](.dev-tools/cmd/verify-timeout-baseline/README.md) | 防硬编码超时反模式基线与定制引导原子 | 全仓扫描非测试 Go 与 JS/TS（含 `.mjs`）裸写硬编码超时字面量（`AP-01`） |
| [verify-test-system](.dev-tools/cmd/verify-test-system/README.md) | 测试体系合规元自检原子 | 全量技术栈无关硬规范（导入隔离 `ISO-01/02/03`、单文件行数上限 `SIZE-01`、模板印记 `TPL-01`、工作流 `CI-01/02`、`.golangci.yml`/密钥/Git/文档树与确定性约束） |
| [verify-isolation](.dev-tools/cmd/verify-isolation/README.md) | 底座自隔离与进程树自检原子 | 并发隔离、目录锁与端口冲突拒绝、参数优先级、孙进程树清零与工作区零污染 |
| [verify-testdata](.dev-tools/cmd/verify-testdata/README.md) | 造数基线与契约自检原子 | 通用基线 + 模板提示：`--static` 快速目录核验与模板提示接入 `verify-static-readonly`，全套确定性字节指纹、`--append` 防重保旧、受保护路径守卫与 `clean` 安全回收接入 `verify-instances-local` |
| [verify-repro-build](.dev-tools/cmd/verify-repro-build/README.md) | 可复现构建验收原子 | 核验 `backend-go` 侧车与 `cli` 双独立缓存 SHA-256 逐字节一致与 `--help` 探针 |
| [verify-benchmark](.dev-tools/cmd/verify-benchmark/README.md) | 性能基准与基线回归原子 | 预热 + 多轮采样中位数/P95 绝对耗时阈值与基线 JSON 回归退化双重门禁 |

### 四、按仓定制可运行占位入口（`verify-placeholders`）

下列占位入口承接自 `eucli-test-base` 并接入 `verify-instances-local`（已覆盖的前端治理、功能回归、服务鉴权以及不适用的扩展安装占位已裁剪）：

| 占位入口 | 对应主题 | 什么时候翻阅 |
| --- | --- | --- |
| [verify-data-migration](.dev-tools/cmd/verify-data-migration/README.md) | 数据迁移与故障恢复安全 | 补齐跨版本多步迁移、备份回滚与局部损坏韧性验收时 |
| [verify-subprocess-safety](.dev-tools/cmd/verify-subprocess-safety/README.md) | 子进程限流与进程树安全终止 | 补齐命令执行输出截断限流、高频防洪与超时进程树清零验收时 |
| [verify-security-policy](.dev-tools/cmd/verify-security-policy/README.md) | 安全策略判定验证 | 补齐外部控制无执行边界、占位符/路径守卫绕过与防误杀验收时 |
| [verify-build-cache](.dev-tools/cmd/verify-build-cache/README.md) | 云端构建缓存配置与同仓互通 | 自动化核对 `ci.yml` / `release-app.yml` / `release-cli.yml` 缓存键与锁文件互通时 |
| [verify-path-centralization](.dev-tools/cmd/verify-path-centralization/README.md) | 路径与文件名函数化归口（去硬拼接） | 收敛配置、数据、缓存与运行临时目录路径入口函数并补齐静态门禁时 |
| [verify-visual-tokens](.dev-tools/cmd/verify-visual-tokens/README.md) | 视觉色号与间距设计令牌化（去硬编码） | 为 `src/theme.ts` 与 `src/styles.css` 落地零硬编码色号与间距令牌静态门禁时 |

### 五、应用栈与原生 CDP 桌面实机插件原子（[应用验证插件](.dev-tools/general-verification-tools/README.md)）

| 验证原子 | 干嘛的 | 覆盖边界 |
| --- | --- | --- |
| [verify-app-lint](.dev-tools/general-verification-tools/verify-app-lint/README.md) | 前端与 Rust 静态检查插槽 | `tsc`、类型感知 ESLint（禁空 `catch` / 悬空 Promise / 三条渲染层治理规则）、Rust `clippy`（激活 `[lints.clippy]`）与 `--rust-test` |
| [verify-app-isolation](.dev-tools/general-verification-tools/verify-app-isolation/README.md) | 真实侧车与桌面双开隔离自检 | 双侧车/双桌面并发隔离、锁冲突（`COMMAND_RUNNER_DATA_DIR_IN_USE`）、端口冲突与 `CLI > Env > launch.local.json` 优先级 |
| [verify-app-testdata](.dev-tools/general-verification-tools/verify-app-testdata/README.md) | 业务造数真机端到端验收 | 隔离会话真实 Go 侧车 WebSocket RPC 回读、冻结异常样本反证与 `clean` 安全回收 |
| [verify-ui-light](.dev-tools/general-verification-tools/verify-ui-light/README.md) | 轻量快检档界面验收（真机） | 隔离 Vite + 真实侧车 + 无头浏览器原生 CDP 交互与 reload 持久化回环 |
| [verify-ui-property](.dev-tools/general-verification-tools/verify-ui-property/README.md) | 界面级随机属性探索（真机） | 确定性 Mulberry32 原生 CDP 多步交互与零异常/主界面挂载硬不变量校验 |
| [verify-desktop-silent](.dev-tools/general-verification-tools/verify-desktop-silent/README.md) | 完整静默实机档桌面验收（真机） | 真实 Tauri 桌面程序 + WebView2 原生 CDP + Win32 隐藏窗口与进程树清零 |

## 发布（Release）

- **桌面应用（默认云端发布）**：
  - 预演：`gh workflow run release-app.yml -f dry_run=true`
  - 正式：`gh workflow run release-app.yml`（如需覆盖同版本产物可追加 `-f force=true`）
  - 产物发布至本仓 GitHub Releases，并自动更新 `eucli-projects/fast-window-plugins-download` 的 `catalog.json`。
- **独立 CLI（默认云端发布）**：
  - 预演：`gh workflow run release-cli.yml -f dry_run=true`
  - 正式：`gh workflow run release-cli.yml`（如需覆盖同版本产物可追加 `-f force=true`）
  - 产物发布至本仓 GitHub Releases，并自动更新 `eucli-projects/eucli-cli-release` 的 `catalog.json`。
- **凭据说明**：本仓为组织公开仓，云端发布工作流自动继承组织级 `INDEX_REPO_TOKEN`。
- **可选本地发布**：仅在明确要求本地执行时，使用同一套零依赖领域发布引擎（桌面应用：`node <fast-window-release-workflows>/bin/fw-release.mjs app ...`；独立 CLI：`node <eucli-cli-release-workflows>/bin/cli-release.mjs ...`），不使用已退役的旧版外部发布 CLI。

<!-- edm-dep: eucli-run.json @ de01b3a8680f -->

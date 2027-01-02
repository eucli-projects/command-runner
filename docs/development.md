> 归属：[文档总索引](README.md)

# 开发、构建与测试

本应用采用 Tauri v2（Rust）+ React/Vite（pnpm）+ Go sidecar 架构，仓内附带独立 Go CLI 子模块（见 [cli/README.md](../cli/README.md)），治理与验证底座对齐 `eucli-repo-base` + `eucli-test-base`（模板版本以 `eucli-templates.json` 为准，纯标准库 Go `.dev-tools/`）。完整脚本清单以 `package.json` 为准，应用声明以 `fw-app.json` 为准。

如需自定义输出目录或多实例并行调试，先看 [dev/README.md](../dev/README.md) 与 [launch/README.md](../launch/README.md)。

## 常用开发与构建入口

```powershell
pnpm run tauri:dev           # 开发启动（前端端口按 launch/launch.local.json 对齐）
pnpm run build:backend       # 编译 Go sidecar
pnpm run build:cli           # 编译 command-runner-cli
pnpm run build:ui            # backend + vite + resources
pnpm run build:app:dev       # 装配开发态程序目录
pnpm run build:app           # 装配正式态程序目录
pnpm run apps:version:check  # 校验多处版本号一致性
```

## 自动化验证

本地与云端共享同一套基于仓根 `eucli-run.json` 的动作清单，既可以通过 `eucli-run` 调用，也可以直接经纯 Go 动作执行器运行：

| 命令 | 用途 |
| --- | --- |
| `go -C .dev-tools run ./cmd/run-actions --root .. --list` | 查看全部可用动作名 |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-static` | 静态门禁：先并行跑只读门禁 `verify-static-readonly`（Go 三模块静态检查、密钥扫描、文档一跳门禁、SSOT、多栈 Lint 基线、防硬编码超时、`verify-testdata --static`、测试体系元自检与版本一致性），再串行跑 `atom-app-lint`（TS/ESLint/Clippy） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-unit` | 全量单测与属性测试（`.dev-tools` Go、`backend-go`、`cli`、Rust、构建脚本、前端单测、属性测试与全部应用验证插件单测） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-fast` | 本地快速闭环：`verify-static` + `verify-unit` |
| `go -C .dev-tools run ./cmd/run-actions --root .. dev-preview` | 一键拉起本地隔离桌面预览实例（详情见 [`.dev-tools/dev-preview/README.md`](../.dev-tools/dev-preview/README.md)） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-instances` | 默认路由到云端 CI 执行全量真机与自隔离验收（未提交/未推送时拦截并提示） |
| `go -C .dev-tools run ./cmd/run-actions --root .. verify-instances-local` | 本机兜底：底座自隔离/造数/可复现构建/性能基准、按仓占位提醒与应用级实机验收（`atom-app-isolation`、`atom-app-testdata`、`verify-ui-fast`、`atom-desktop-silent`） |
| `go -C .dev-tools run ./cmd/run-actions --root .. package` | 正式编译并装配 Windows 商店基础成品包（zip） |
| `go -C .dev-tools run ./cmd/run-actions --root .. ci-status` | 查看最近 5 次云端 CI 运行状态（`gh run list --limit 5`） |
| `go -C .dev-tools run ./cmd/run-actions --root .. ci-watch` | 按 30 秒间隔跟踪云端 CI 并在失败时返回非零退出码（`gh run watch --interval 30 --exit-status`） |
| `go -C .dev-tools run ./cmd/run-actions --root .. ci-logs-sync` | 增量同步最近 100 次云端测试与发版运行日志及耗时索引（自适应落点，详见 [`.dev-tools/cmd/ci-logs/README.md`](../.dev-tools/cmd/ci-logs/README.md)） |
| `eucli-run run command-runner verify-all` | 默认路由到云端 CI 执行整仓全量验收（复用已有结果或按 30 秒间隔接管） |
| `eucli-run run command-runner verify-all-local` | 本机兜底：整仓全量验收（`verify-static` → `verify-unit` → `verify-instances-local`） |
| `eucli-run run command-runner testdata-list` | 查看业务测试数据生成器预设与主题清单 |

底层 `atom-*` 原子与上层 `verify-*` 自由叠层封装的真实契约以 `eucli-run.json` 为准；各原子职责与完整用法见：

- [开发工具总索引](../.dev-tools/README.md)
- [共享支撑底座](../.dev-tools/common/README.md)
- [跨平台动作执行器](../.dev-tools/cmd/run-actions/README.md)
- [默认云端 CI 路由器](../.dev-tools/cmd/ci-route/README.md)
- [云端日志滚动档案](../.dev-tools/cmd/ci-logs/README.md)
- [应用验证插件](../.dev-tools/general-verification-tools/README.md)
- [应用业务测试数据生成器](../.dev-tools/eucli-testdata/README.md)
- [本地隔离预览启动器](../.dev-tools/dev-preview/README.md)

## Windows 云端 CI 与分支协作流

仓库通过 [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) 在 GitHub Actions `windows-latest` 上运行薄外壳云端验证（直接调用 `go -C .dev-tools run ./cmd/run-actions --root ..`）：

- **云端自动执行**：`verify-static` → `verify-unit` → `package` → `verify-instances-local` → 上传 14 天构建产物。同时由独立轻量工作流 [`.github/workflows/doc-check.yml`](../.github/workflows/doc-check.yml) 调用 `eucli-doc-manager` 共享可复用工作流在十余秒内完成严格文档体检（纯 `**/*.md` 文档变更自动跳过重型 `ci.yml`）。
- **零外部隔离依赖**：所有界面与真机验证均通过程序自身参数化（`CLI > Env > launch.local.json > 默认值`）与仓内 `.dev-tools/common/node-cdp/` 临时隔离会话完成，本地与云端共享完全一致的执行路径。

推荐日常协作流程：

```powershell
# 1. 从最新 main 开独立开发分支（main 保持干净，不直接提交）
git switch -c feat/your-feature origin/main

# 2. 本地改完后推分支并发起 PR，由 pull_request 触发云端 Windows CI 全检与打包
git push -u origin feat/your-feature
gh pr create --base main --head feat/your-feature
go -C .dev-tools run ./cmd/run-actions --root .. ci-status
go -C .dev-tools run ./cmd/run-actions --root .. ci-watch
```

<!-- edm-dep: package.json @ c7a22cb80441 -->
<!-- edm-dep: fw-app.json @ b366f9e841e5 -->
<!-- edm-dep: eucli-run.json @ bd36ffbba447 -->

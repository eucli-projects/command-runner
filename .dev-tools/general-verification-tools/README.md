> 归属：[开发工具](../README.md)

# general-verification-tools：长期验证原子

本目录存放 `command-runner` 的长期验证工具，一个工具一个子目录。全部工具零外部租约依赖、可独立直调，并由仓根 `eucli-run.json` 的薄封装按动作名自由叠层：底层原子只做一件事，上层封装只做串行编排，支持任意多层嵌套。全部真机与界面验收直接基于仓内零依赖底座 [`.dev-tools/common/localinst/`](../common/README.md) 与原生 CDP 驱动。

## 原子清单

| 原子 | 入口 | 职责 |
| --- | --- | --- |
| [`verify-static-lint`](verify-static-lint/README.md) | `node .dev-tools/general-verification-tools/verify-static-lint/run.mjs` | 三语言统一静态检查：`tsc --noEmit`、`eslint .`、`backend-go` / `cli` 双 Go 模块 `golangci-lint`、Rust `cargo clippy -- -D warnings`；`--rust-test` 复用同一零污染保护执行 Rust 单测 |
| [`verify-secret-scan`](verify-secret-scan/README.md) | `node .dev-tools/general-verification-tools/verify-secret-scan/run.mjs` | 静态密钥扫描：以仓根 `.gitleaks.toml`（继承上游默认规则集）扫描工作树、暂存区与全量历史，命中内容强制脱敏 |
| [`verify-doc-check`](verify-doc-check/README.md) | `node .dev-tools/general-verification-tools/verify-doc-check/run.mjs` | 静态文档体检：基于 `edm` 校验死链、野文档、根 `README.md` 一跳直达硬门禁（`depth-exceeded`）与全部 Git 依赖锚点 |
| [`verify-isolation`](verify-isolation/README.md) | `node .dev-tools/general-verification-tools/verify-isolation/run.mjs` | 完整自隔离自检：同机双实例并发隔离（Go 侧车 + Windows 桌面）、数据目录独占锁冲突拒绝、端口冲突拒绝、`CLI > Env > launch.local.json` 优先级、哨兵主目录与工作区零污染、停机清零 |
| [`verify-ui-light`](verify-ui-light/README.md) | `node .dev-tools/general-verification-tools/verify-ui-light/run.mjs` | 轻量快检档界面自动化：仓内 `localinst` 自隔离会话内拉起真实 Go 侧车与 Vite，无头原生 CDP 完成注册仓库、创建命令与 reload 持久化回环 |
| [`verify-ui-property`](verify-ui-property/README.md) | `node .dev-tools/general-verification-tools/verify-ui-property/run.mjs` | 界面级随机属性探索：确定性 Mulberry32 序列驱动无头原生 CDP 连续多步加权交互，逐步校验未捕获异常、`console error` 与主界面挂载不变量，失败时留存种子、轨迹与复现命令 |
| `atom-test-property` | `pnpm run test:property` | 代码级属性测试：固定种子与运行次数，对 `src/` 高价值纯函数域验证幂等、置换不变、闭合范围与无异常崩溃等不变量 |
| [`verify-testdata`](verify-testdata/README.md) | `node .dev-tools/general-verification-tools/verify-testdata/run.mjs` | 测试数据端到端验收：仓内自隔离会话内用 `eucli-testdata` 灌入演示态与定向注入数据，经真实侧车 WebSocket IPC 核验读取链路；再用冻结异常样本反证侧车错误语义与 `clean` 安全回收 |
| [`verify-desktop-silent`](verify-desktop-silent/README.md) | `node .dev-tools/general-verification-tools/verify-desktop-silent/run.mjs` | 完整静默实机档验收：隔离会话内组装独立桌面副本，静默启动真实 Tauri 客户端，通过原生 CDP 与 Win32 探针完成隐藏窗口、运行时与进程树/端口清零硬验收 |

## `eucli-run` 封装入口

下列封装均通过 `node scripts/run-eucli-actions.mjs <动作名>` 直接驱动（与 GitHub Actions 云端 CI 共享同一入口），也可通过 `eucli-run` 调用：

| 封装 | 串行动作 | 用途 |
| --- | --- | --- |
| `verify-static` | `atom-static-lint` → `atom-secret-scan` → `atom-doc-check` → `atom-version-check` | 静态检查、密钥扫描、文档一跳门禁与版本一致性 |
| `verify-unit` | `atom-test-build` → `atom-test-unit` → `atom-test-cli` → `atom-test-go` → `atom-test-rust` → `atom-test-property` → `atom-test-secret-scan` → `atom-test-doc-check` → `atom-test-testdata` → `atom-test-localinst` → `atom-test-ci-route` → `atom-test-dev-preview` | 构建脚本单测、前端单测、双 Go 模块单测、Rust 单测、属性测试、密钥扫描单测、文档体检单测、测试数据单测、自隔离库、`ci-route` 与 `dev-preview` 离线单测 |
| `verify-ui-fast` | `atom-ui-light` → `atom-ui-property` | 轻量界面快检与界面级随机属性探索 |
| `verify-instances` | `ci-route`（默认路由至云端 CI） | 默认接管/触发云端 CI 执行全套真实实例与自隔离验收 |
| `verify-instances-local` | `atom-verify-isolation` → `atom-inst-testdata` → `verify-ui-fast` → `atom-desktop-silent` | 本机兜底与 Windows 云端 CI 实际执行的真实实例与自隔离验收 |
| `verify-fast` | `verify-static` → `atom-test-property` → `atom-ui-light` | 静态检查、属性测试与轻量界面快检的快速组合 |
| `verify-all` | `ci-route`（默认路由至云端 CI） | 默认接管/触发云端 CI 执行整仓全量验收 |
| `verify-all-local` | `verify-static` → `verify-unit` → `verify-instances-local` | 本机兜底的全量闭环：静态检查、全部单测与全套真实实例验收 |

测试数据、底座与预览相关动作：

- `testdata-list`：列出生成器已注册的预设与主题；
- `atom-test-testdata`：生成器与 `verify-testdata` 的 `node:test` 单测；
- `atom-inst-testdata`：仓内自隔离实例端到端验收；
- `atom-test-localinst`：仓内自隔离底座（[`.dev-tools/common/localinst/`](../common/README.md)）与 `verify-isolation` 单测；
- `atom-test-dev-preview`：本地隔离预览启动器（[`.dev-tools/dev-preview/`](../dev-preview/README.md)）离线单测；
- `dev-preview`：一键拉起本地隔离桌面预览实例（详见 [`dev-preview/README.md`](../dev-preview/README.md)）。

密钥扫描与文档体检相关动作：

- `atom-secret-scan`：以仓根 `.gitleaks.toml` 依次执行 `dir`、`staged`、`git` 三种范围的静态密钥扫描（默认 `all`）；
- `atom-test-secret-scan`：密钥扫描原子的参数解析、三级定位与真实 `gitleaks` 负向反证单测；
- `atom-doc-check`：调用本机 `edm` 执行全仓严格文档体检与一跳直达硬门禁；
- `atom-test-doc-check`：文档体检原子的参数解析、三级定位与真实 `edm` 两跳/死链负向反证单测。

在仓库根运行封装：

```text
node scripts/run-eucli-actions.mjs verify-static
eucli-run run command-runner verify-static
```

封装统一由仓库内置的零依赖 Node ESM 执行器 `scripts/run-eucli-actions.mjs` 驱动：只按动作名读取 `eucli-run.json` 顺序执行并立即透传退出码，并以环境变量调用栈阻止循环引用与超深嵌套，支持任意多层封装嵌套。

<!-- edm-dep: eucli-run.json @ f8c7e58013b2 -->

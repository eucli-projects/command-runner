> 归属：[开发工具总索引](../README.md)

# general-verification-tools：应用级长期验证插件

本目录存放 `command-runner` 在 `eucli-test-base` 纯 Go 基础底座之上挂载的应用级验证插件（模板版本见 `eucli-templates.json`），一个工具一个子目录。全部工具零外部租约依赖、可独立直调，并由仓根 `eucli-run.json` 经 `.dev-tools/cmd/run-actions` 顺序编排。全部真机与界面验收直接基于仓内零依赖底座 [`.dev-tools/common/node-cdp/`](../common/README.md) 与原生 CDP 驱动。

## 应用插件清单

| 原子 | 入口 | 职责 |
| --- | --- | --- |
| [`verify-app-lint`](verify-app-lint/README.md) | `node .dev-tools/general-verification-tools/verify-app-lint/run.mjs` | 前端与 Rust 静态检查插槽：`tsc --noEmit`、类型感知 `eslint .`、Rust `cargo clippy --all-targets -- -D warnings`；`--rust-test` 复用同一零污染保护执行 Rust 单测（Go 三模块静态门禁由 `.dev-tools/cmd/verify-static-lint` 承担） |
| [`verify-app-isolation`](verify-app-isolation/README.md) | `node .dev-tools/general-verification-tools/verify-app-isolation/run.mjs` | 真实侧车与桌面双开自隔离自检：同机双侧车与双桌面并发隔离、数据目录独占锁冲突（`COMMAND_RUNNER_DATA_DIR_IN_USE`）、端口冲突拒绝、`CLI > Env > launch.local.json` 优先级、哨兵主目录与工作区零污染、停机清零 |
| [`verify-app-testdata`](verify-app-testdata/README.md) | `node .dev-tools/general-verification-tools/verify-app-testdata/run.mjs` | 业务测试数据端到端验收：仓内自隔离会话内用 `eucli-testdata` 灌入演示态与定向注入数据，经真实侧车 WebSocket IPC 核验读取链路；再用冻结异常样本反证侧车错误语义与 `clean` 安全回收 |
| [`verify-ui-light`](verify-ui-light/README.md) | `node .dev-tools/general-verification-tools/verify-ui-light/run.mjs` | 轻量快检档界面自动化：仓内 `node-cdp` 自隔离会话内拉起真实 Go 侧车与 Vite，无头原生 CDP 完成注册仓库、创建命令与 reload 持久化回环 |
| [`verify-ui-property`](verify-ui-property/README.md) | `node .dev-tools/general-verification-tools/verify-ui-property/run.mjs` | 界面级随机属性探索：确定性 Mulberry32 序列驱动无头原生 CDP 连续多步加权交互，逐步校验未捕获异常、`console error` 与主界面挂载不变量，失败时留存种子、轨迹与复现命令 |
| [`verify-desktop-silent`](verify-desktop-silent/README.md) | `node .dev-tools/general-verification-tools/verify-desktop-silent/run.mjs` | 完整静默实机档验收：隔离会话内组装独立桌面副本，静默启动真实 Tauri 客户端，通过原生 CDP 与 Win32 探针完成隐藏窗口、运行时与进程树/端口清零硬验收 |

## 统一编排与自测

```powershell
go -C .dev-tools run ./cmd/run-actions --root .. verify-static
go -C .dev-tools run ./cmd/run-actions --root .. verify-unit
go -C .dev-tools run ./cmd/run-actions --root .. atom-test-app-plugins
```

完整动作映射关系与云端路由配置以仓根 `eucli-run.json` 为唯一事实源。

<!-- edm-dep: eucli-run.json @ bd36ffbba447 -->

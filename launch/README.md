> 归属：[仓库总入口](../README.md)

# launch：启动配置与自隔离参数化

让同一个 App 在一台机器上同时跑多份、互不干扰，不依赖任何外部实例托管服务。

## 优先级契约

所有运行时隔离参数统一遵循严格优先级：**`CLI > Env > launch.local.json > 默认值`**。任何显式传入的非法值一律快速失败拒绝启动，不静默回落默认值。

| 能力 | CLI 参数 | 环境变量 | `launch.local.json` 字段 | 缺省值 |
| --- | --- | --- | --- | --- |
| 实例标识（隔离单实例锁） | `--instance <id>` | `COMMAND_RUNNER_INSTANCE` | `instance` | 默认桌面标识 |
| 实例根目录（含 `data/`、`webview2/`、`single-instance.json`） | `--data-dir <absPath>` | `COMMAND_RUNNER_DATA_DIR` | `dataDir` | 程序本体旁边 |
| Go 侧车监听端口（`0` 动态或 `1024-65535`） | `--backend-port <port>` | `COMMAND_RUNNER_BACKEND_PORT` | `backendPort` | `0`（动态端口） |
| WebView2 远程调试端口（`1024-65535`，经 Host API 注入） | `--cdp-port <port>` | `COMMAND_RUNNER_CDP_PORT` | `cdpPort` | 不开启 |
| 前端开发服务器端口（开发期） | — | `COMMAND_RUNNER_DEV_SERVER_PORT` | `devServerPort` | `1441` |

Go 侧车直调参数：`command-runner-backend -data-dir <dir> -token <tok> [-port <0|1024..65535>]`（优先级 `CLI > FW_APP_DATA_DIR / FW_APP_SESSION_TOKEN / FW_APP_PORT > 默认值`），启动时对 `<dataDir>/.command-runner.lock` 加进程独占锁，冲突立即退出并报 `COMMAND_RUNNER_DATA_DIR_IN_USE`。

## 文件

- `launch.example.json`：示例，进 git。花括号里的是占位，开分支时由 `eucli-cf` 替换成这个分支的值。
- `launch.local.json`：真正生效的那份，不进 git。开分支时自动生成；手工使用时把示例复制过来，把占位换成实际的值。

## 生效路径

- `pnpm run build:resources`（开发启动与开发构建都会执行）把 `launch.local.json` 复制到开发程序本体旁边；本地没有这份文件时，同时清掉本体旁边残留的旧副本。
- App 启动时按 `CLI > Env > 本体旁 launch.local.json > 默认值` 合并生效，与当前工作目录无关。
- 当显式指定 `dataDir` 时，`single-instance.json` 收口于 `<dataDir>/single-instance.json`，不触碰宿主机 `%LOCALAPPDATA%` / `XDG_RUNTIME_DIR`。
- 正式发版包从不包含 `launch.local.json`。

<!-- edm-dep: launch/launch.example.json @ 05c02bea0a3d -->

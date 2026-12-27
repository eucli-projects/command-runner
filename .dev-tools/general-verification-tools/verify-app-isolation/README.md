> 归属：[应用验证插件](../README.md)

# verify-app-isolation：真实侧车与桌面双开自隔离自检

面向 `command-runner` 的零外部依赖真实实例自隔离验收原子，基于仓内 `.dev-tools/common/node-cdp/` 直接在系统临时目录运行并自动校验 5 项硬事实：

1. **同机双实例并发隔离**：同时启动两份 Go 侧车（及 Windows 上两份静默 Tauri 桌面客户端），验证动态端口不冲突、数据目录隔离、跨实例令牌 401 拒绝、设置写入零串扰、WebView2 目录与 `single-instance.json` 收口于实例目录；
2. **数据目录锁冲突拒绝**：向运行中侧车的数据目录启动第二份侧车，断言非零退出并报 `COMMAND_RUNNER_DATA_DIR_IN_USE`，且不破坏原实例状态；
3. **端口冲突显式拒绝**：先占用回环端口，再以 `-port <occupied>` 启动侧车，断言显式非零退出且不输出 `ready` 帧；
4. **参数覆盖优先级**：验证 `CLI > Env > launch.local.json > 默认值`（同时覆盖 Go 侧车与 Tauri 桌面壳），并确认被覆盖的目录不会被创建；
5. **零越界与停机清零**：停机后所有跟踪端口关闭、残留进程数为 0、哨兵用户主目录（`HOME` / `XDG_*` / `APPDATA` / `LOCALAPPDATA`）全空、源码工作区 `git status` 零改动。

## 用法

```powershell
# 完整自检（Windows 默认包含 Go 侧车 + 桌面双实例）
node .dev-tools/general-verification-tools/verify-app-isolation/run.mjs

# 仅校验 Go 侧车自隔离
node .dev-tools/general-verification-tools/verify-app-isolation/run.mjs --sidecar-only

# 复用已构建的侧车或桌面包
node .dev-tools/general-verification-tools/verify-app-isolation/run.mjs --app-dir dist-app/v5-windows/package
```

`eucli-run` 动作名：`atom-app-isolation`（包含于本机动作 `verify-instances-local` 与 `verify-all-local`，并在云端 CI 的 `verify-instances` / `verify-all` 链路中执行）。

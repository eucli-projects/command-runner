> 归属：[长期验证原子](../README.md)

# verify-desktop-silent：完整静默实机档桌面验收

基于仓内 `.dev-tools/common/localinst/` 零外部依赖隔离会话与原生 CDP，在临时隔离目录组装独立桌面副本，通过 CLI 参数（`--instance` / `--data-dir` / `--cdp-port` / `--fw-launched --fw-action hide`）静默启动真实 Tauri 客户端（由 Host API 注入 `--remote-debugging-port`，兼容 Windows CI 提权环境），完成 Win32 静默隐藏窗口硬验收、WebView2 隔离核验、真机 CDP 运行时断言与退出后的进程树/端口/哨兵清零验证。

## 运行方式

```text
node .dev-tools/general-verification-tools/verify-desktop-silent/run.mjs --build-if-missing
node .dev-tools/general-verification-tools/verify-desktop-silent/run.mjs --app-dir <dir>
```

## 应用包与前置条件

- 未传 `--app-dir` 时依次探测 `dist-app/v5-windows/package`、`dist-app/v5-windows-dev/package`；
- 两者都不存在且传入 `--build-if-missing` 时，执行 `pnpm run build:app:dev`；
- 仅支持 Windows 平台，需要 Node 22+ 与 PowerShell（`pwsh` / `powershell`）。

## 验收内容

1. 校验 WebView2 CDP `/json/version` 与 `/json/list` 出现应用页面目标（`http://tauri.localhost` 或 `http://127.0.0.1`）；
2. **Win32 静默隐藏窗口硬验收**：通过 PowerShell + `user32.dll` 核验隔离副本内 `command-runner.exe` 的顶层可见应用窗口数为 0（排除 `Tao Thread Event Target`、`IME`、`MSCTFIME UI` 基础设施窗口），`Tauri Window` 全部不可见，`MainWindowHandle` 为 0 或仅指向基础设施窗口；
3. **WebView2 与单实例隔离硬验收**：进程启动前故意投毒 `WEBVIEW2_USER_DATA_FOLDER`，断言 `msedgewebview2.exe` 的 `--user-data-dir` 严格位于 `<dataDir>/webview2`、毒化目录未被创建、`single-instance.json` 收口于 `<dataDir>/single-instance.json`；
4. **原生 CDP 运行时断言**：`window.__TAURI_INTERNALS__` 为对象；主界面就绪（仓库总览已渲染，无 `.cr-service-panel` 报错态）；`console.error` 与页面未捕获异常均为 0；
5. **停机清零**：停止桌面进程树后，核验残留进程为 0、CDP 端口已关闭、哨兵主目录（`HOME` / `XDG_*` / `APPDATA` / `LOCALAPPDATA`）全空、源码工作区零污染。

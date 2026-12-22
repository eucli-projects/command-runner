> 归属：[长期验证原子](../README.md)

# verify-ui-light：轻量快检档界面自动化验收

基于仓内 `.dev-tools/common/localinst/` 零外部依赖隔离会话与原生 CDP，在动态空闲回环端口拉起真实的 `command-runner-backend` 与 Vite 开发服务器，驱动无头 Chromium/Edge 完成核心交互与持久化回环。全程零桌面弹窗，运行数据与缓存全部落在系统临时隔离会话内，源码工作区零污染。

## 运行方式

在仓库根执行：

```text
node .dev-tools/general-verification-tools/verify-ui-light/run.mjs
```

复用已编译的后台可执行文件（跳过现场 `go build`）：

```text
node .dev-tools/general-verification-tools/verify-ui-light/run.mjs --backend-exe <path>
```

## 验收内容

1. 缺省时在临时隔离目录现场执行 `go -C backend-go build` 编译最新 Go 侧车，或复用 `--backend-exe`；
2. 通过 `scripts/dev-web-harness.mjs` 启动真实 Go 侧车与 Vite，校验 `GET /__command_runner_dev_endpoint` 返回 `200`、`Cache-Control: no-store`、`url` 为 `ws://127.0.0.1:`、`token` 非空、`dataDir` 与隔离目录一致；
3. 启动无头 Chromium/Edge（原生 CDP 驱动，独立临时 profile），打开页面（1280×800）并注入 `error` / `unhandledrejection` 监听；
4. 等待主界面就绪（无 `.cr-service-panel` 报错态，仓库总览已渲染）；
5. 注册仓库 `烟测仓库-01` 并进入仓库创建只读示例命令 `echo ok`；
6. 执行 `reload` 断言仓库与命令持久化回环通过；
7. 断言 `console.error` 与未捕获异常均为 0，留存 `ui-light-verified.png`（> 1024 字节）与 `verify-ui-light.report.json`；
8. 停止全部子进程并核验跟踪端口关闭、哨兵主目录全空、源码工作区零污染。

## 前置条件

- Node 22+（内置 `fetch` 与 `WebSocket`）；
- 本机安装 Chromium 或 Microsoft Edge（可用 `FAST_WINDOW_CDP_BROWSER` 显式指定）；
- 现场编译后台时需要 `go` 在 `PATH` 中。

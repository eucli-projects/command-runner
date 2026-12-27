> 归属：[应用验证插件](../README.md)

# verify-app-testdata：业务测试数据真机端到端验收

在仓内 `node-cdp` 自隔离临时会话内把 `eucli-testdata` 生成的业务数据灌入独立数据目录，拉起真实编译的 `command-runner-backend` 与 Vite 开发桥接，经真实 WebSocket IPC 逐项核验仓库、命令、收藏夹、快捷执行与设置；再用冻结异常样本对真实侧车做反证，最后验证 `clean` 的安全回收、哨兵主目录零越界与源码零污染。

## 前置条件

- Node 22+（使用原生全局 `WebSocket`）；
- Go 工具链可执行 `go -C backend-go build`；
- 仓库依赖已安装（轻量桥接需要 `node_modules/vite`）。

## 运行方式

在仓库根执行：

```text
node .dev-tools/general-verification-tools/verify-app-testdata/run.mjs
```

全部检查通过时退出码为 `0`，逐项打印 `PASS` 与最终汇总；任一失败以 `1` 退出并打印失败原因。

## 场景 A：仓内自隔离会话 + 真实本地侧车 IPC

1. 现场编译最新 `backend-go` 侧车到系统临时目录（`os.tmpdir()` 下独立目录，结束时彻底清理）。
2. 创建仓内 `node-cdp` 临时隔离会话，向隔离 `data` 目录写入两批测试数据：
   - `generate --preset showcase`；
   - `generate --append --topics custom-inject --custom-json <规格>`，注入 1 个仓库、1 个收藏夹、1 条命令与 2 个设置字段。
3. 通过 `scripts/dev-web-harness.mjs` 在动态空闲回环端口拉起真实 Go 侧车与 Vite（Vite 缓存收口在临时目录内），读取 `http://127.0.0.1:<port>/__command_runner_dev_endpoint` 取得侧车 WebSocket 地址、会话令牌与 `dataDir`。
4. 按 `backend-go/main.go` 的真实帧协议逐项断言仓库、命令、收藏夹、快捷执行、设置与健康状态，且绝不调用 `commandRunner.commands.run` 执行真实 shell 命令。
5. 停止会话后断言全部跟踪端口已关闭、哨兵主目录全空且源码工作区零改动。

## 场景 B：冻结异常反证与 `clean` 回收

1. 在系统临时目录运行 `eucli-testdata generate --topics corrupt-and-legacy --json`。
2. 分别以 `future-version` 与 `corrupt-repos` 驱动真实侧车，断言进程非零退出、显式报错且原始字节未被静默覆盖。
3. 验证 `eucli-testdata clean` 彻底删除合法生成器目录并拒绝普通目录。

## 验证

```text
node --test ".dev-tools/general-verification-tools/verify-app-testdata/**/*.test.mjs"
```

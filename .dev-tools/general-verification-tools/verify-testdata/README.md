> 归属：[长期验证原子](../README.md)

# verify-testdata：测试数据生成器真机端到端验收

在仓内 `localinst` 自隔离临时会话内把 `eucli-testdata` 生成的数据灌入独立数据目录，拉起真实编译的 `command-runner-backend` 与 Vite 开发桥接，经真实 WebSocket IPC 逐项核验仓库、命令、收藏夹、快捷执行与设置；再用冻结异常样本对真实侧车做反证，最后验证 `clean` 的安全回收、哨兵主目录零越界与源码零污染。

## 前置条件

- Node 22+（使用原生全局 `WebSocket`）；
- Go 工具链可执行 `go -C backend-go build`；
- 仓库依赖已安装（轻量桥接需要 `node_modules/vite`）。

## 运行方式

在仓库根执行：

```text
node .dev-tools/general-verification-tools/verify-testdata/run.mjs
```

全部检查通过时退出码为 `0`，逐项打印 `PASS` 与最终汇总；任一失败以 `1` 退出并打印失败原因。

## 场景 A：仓内自隔离会话 + 真实本地侧车 IPC

1. 现场编译最新 `backend-go` 侧车到系统临时目录（`os.tmpdir()` 下独立目录，结束时彻底清理）。
2. 创建仓内 `localinst` 临时隔离会话，向隔离 `data` 目录写入两批测试数据：
   - `generate --preset showcase`；
   - `generate --append --topics custom-inject --custom-json <规格>`，注入 1 个仓库、1 个收藏夹、1 条命令与 2 个设置字段。
3. 通过 `scripts/dev-web-harness.mjs` 在动态空闲回环端口拉起真实 Go 侧车与 Vite（Vite 缓存收口在临时目录内），读取 `http://127.0.0.1:<port>/__command_runner_dev_endpoint` 取得侧车 WebSocket 地址、会话令牌与 `dataDir`。
4. 按 `backend-go/main.go` 的真实帧协议逐项断言：
   - `commandRunner.health`：`ok === true` 且 `dataDir` 与隔离数据目录一致；
   - `commandRunner.repos.list`：showcase 的 3 个仓库与注入仓库全部读出，路径均为合成相对路径；
   - `commandRunner.commands.list`：showcase 的 6 条命令与注入命令全部读出，全部归属有效仓库；
   - `commandRunner.collections.list`：每个仓库都有根收藏夹，收藏夹与命令引用单向且不重复，注入命令挂在注入分组下；
   - `commandRunner.quickRuns.list`：2 条快捷执行全部读出，引用均指向有效命令；
   - `commandRunner.settings.get`：`defaultCountdownSeconds === 17`，`customShells` 同时包含 showcase 与注入终端，`externalApi` 处于关闭态。
5. 停止会话后断言全部跟踪端口已关闭、哨兵主目录全空且源码工作区零改动。

本原子只核验数据读写与配置加载，绝不调用 `commandRunner.commands.run` 执行真实 shell 命令。

## 场景 B：冻结异常反证与 `clean` 回收

1. 在系统临时目录运行 `eucli-testdata generate --topics corrupt-and-legacy --json`。
2. 以 `-data-dir <tmp>/future-version` 启动真实侧车，断言进程非零退出且 stderr 明确报告 `data version 999 is newer than supported version`，并核对 `_migrations.json` 字节未被静默覆盖。
3. 以 `-data-dir <tmp>/corrupt-repos` 启动真实侧车，断言进程非零退出且 stderr 明确报告 JSON 解析失败，并核对 `repos.json` 原始损坏字节未被静默覆盖。
4. 执行 `eucli-testdata clean --out <tmp>/legacy --json`，断言 `ok: true`、`removed: true` 且目录彻底消失。
5. 创建普通目录后执行 `clean --json`，断言以 `1` 退出、报告缺少本工具清单，且普通文件仍在。

## 验证

```text
node --test ".dev-tools/general-verification-tools/verify-testdata/**/*.test.mjs"
```

单测覆盖导出的输出解析与载荷断言纯函数：JSON 解析、健康检查、仓库/命令/收藏夹/快捷执行/设置载荷与冻结异常失败文案。

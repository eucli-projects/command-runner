> 归属：[长期验证原子](../README.md)

# verify-ui-property：界面级随机属性探索

基于仓内 `.dev-tools/common/localinst/` 零外部依赖隔离会话与原生 CDP，在动态空闲端口拉起真实的 `command-runner-backend` 与 Vite 开发服务器，以确定性 Mulberry32 伪随机序列驱动无头 Chromium/Edge 连续执行多步加权界面交互，并在每一步后校验硬不变量。全程零桌面弹窗，运行数据落在系统临时隔离会话内，源码工作区零污染。

## 运行方式

```text
node .dev-tools/general-verification-tools/verify-ui-property/run.mjs
node .dev-tools/general-verification-tools/verify-ui-property/run.mjs --seed 20261210 --steps 24
node .dev-tools/general-verification-tools/verify-ui-property/run.mjs --backend-exe <path>
```

| 参数 | 说明 |
| --- | --- |
| `--seed <safeInt>` | 伪随机种子，默认 `20261210`；同一种子产生同一动作序列 |
| `--steps <1..500>` | 随机交互步数，默认 `24` |
| `--backend-exe <path>` | 复用已编译后台；缺省时现场编译到临时隔离目录 |
| `-h` / `--help` | 显示帮助 |

## 动作空间与硬不变量

| 动作 | 权重 | 行为 |
| --- | --- | --- |
| `switch_top_nav_view` | 6 | 展开顶部仓库或空间菜单并选择随机条目 |
| `open_and_close_repo_dialog` | 4 | 打开「注册仓库」弹窗后立即关闭 |
| `open_and_close_settings_dialog` | 3 | 打开「Command Runner 设置」弹窗后立即关闭 |
| `press_navigation_key` | 4 | 随机按下 `Escape` / `Tab` / `ArrowLeft` / `ArrowRight` |
| `resize_viewport` | 2 | 切换到一个预设视口尺寸 |
| `reload_page` | 1 | 刷新页面并等待恢复就绪态 |

每一步后均校验：

1. 页面未捕获异常与 `console.error` 均为 0；
2. 顶部导航与主内容区持续挂载，未退回 `.cr-service-panel` 断开报错态；
3. `reload_page` 后恢复就绪态且零异常。

## 故障复现与收尾

任意一步违反不变量时，脚本立即截取 `ui-property-failure.png`、写出含完整 `trace` 与 `reproduceCommand` 的 `verify-ui-property.report.json`，保留调试目录并以非零退出。全部通过时关闭浏览器、停止全部子进程，并硬核验跟踪端口关闭、哨兵主目录全空与源码工作区零改动。

## 前置条件

- Node 22+；
- 本机安装 Chromium 或 Microsoft Edge（可用 `FAST_WINDOW_CDP_BROWSER` 指定）；
- 现场编译后台时需要 `go` 在 `PATH` 中。

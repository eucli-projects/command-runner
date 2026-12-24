> 归属：[仓库总入口](../README.md)

# .dev-tools：开发工具与分支适配器

本目录存放仓库级长期开发工具与分支适配器配置，与产品源码分离。

## 现有内容

- `adapter.toml`（契约 4）：供 `eucli-cf` 在开分支时读取，按模板 `launch/launch.example.json` 渲染生成当前分支专用的 `launch/launch.local.json`（不进 Git）。配置项语义见 [launch/README.md](../launch/README.md)。
- [`ci-route/`](ci-route/README.md)：重型验证默认云端 CI 路由器。把 `verify-all` 与 `verify-instances` 默认路由到 GitHub Actions 云端 CI，提供防递归守卫、未提交/未推送拦截与低频盯控，同时保留 `verify-all-local`、`verify-instances-local` 纯本机兜底入口。
- [`common/localinst/`](common/README.md)：仓内零外部依赖的临时自隔离会话与原生 CDP 驱动库（端口预留、哨兵主目录隔离、进程树托管、Git 工作区洁净守卫与原生 CDP 协议封装）。
- [`dev-preview/`](dev-preview/README.md)：本地隔离预览启动器（按预设灌入测试数据、自动分配 WebView2 CDP 端口、支持静默模式，退出自动回收进程树与临时目录）。
- [`eucli-testdata/`](eucli-testdata/README.md)：测试数据生成器。纯 Node ESM 零第三方依赖，按预设与主题原子生成可重复、可核验的仓库/命令/收藏夹/快捷执行/设置数据，并支持定向注入与冻结异常样本。
- [`general-verification-tools/`](general-verification-tools/README.md)：长期验证原子目录（三语言静态检查、静态密钥扫描、完整自隔离自检、界面与桌面实机验收、测试数据端到端验收），由仓根 `eucli-run.json` 的 `atom-*` 动作与薄封装统一编排。

<!-- edm-dep: .dev-tools/adapter.toml @ 05c02bea0a3d -->

> 归属：[应用验证插件](../README.md)

# verify-app-lint：前端与 Rust 静态检查插槽

与纯 Go 门禁原子 [verify-static-lint](../../cmd/verify-static-lint/README.md) 配合，串行执行前端与 Rust 桌面壳的 3 项确定性静态检查，任一项失败立即以非零退出：

| 序号 | 检查 | 实际命令 |
| --- | --- | --- |
| 1 | TypeScript 类型检查 | `pnpm run typecheck`（`tsc --noEmit -p tsconfig.json`） |
| 2 | TypeScript / React 广义 Lint | `pnpm run lint`（`eslint .`，类型感知 + 禁空 `catch` + 悬空 Promise + 三条渲染层治理规则） |
| 3 | Rust 桌面外壳广义 Lint | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` |

## 运行方式

在仓库根执行：

```text
node .dev-tools/general-verification-tools/verify-app-lint/run.mjs
```

Rust 单测与静态检查共用同一套零污染保护：

```text
node .dev-tools/general-verification-tools/verify-app-lint/run.mjs --rust-test
```

## Rust 零污染保护

Rust 阶段在 `try / finally` 中精确执行以下保护，运行结束后工作树不会新增脏文件：

1. 启动前读取 `src-tauri/gen/schemas/*.json` 的原始字节；结束后逐一恢复被改写的文件，并删除本次新生成的 schema 文件；
2. 仅在 `dist/index.html` 或 `src-tauri/binaries/command-runner-backend-<hostTriple>.exe` 缺失时创建最小临时占位，结束后删除自建占位与空目录，绝不触碰既有真实构建产物；
3. 默认 `src-tauri/target` 路径长度超过 100 字符且外部未设置 `CARGO_TARGET_DIR` 时，自动改用 `os.tmpdir()/command-runner-cargo-target`，规避 Windows 260 字符 MAX_PATH 限制。

## 自测

```text
node --test ".dev-tools/general-verification-tools/verify-app-lint/**/*.test.mjs"
```

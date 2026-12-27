#!/usr/bin/env node
// verify-ui-light：轻量快检档界面自动化验收原子（零外部依赖原生 CDP + 仓内自隔离会话）。
//
// 在临时隔离会话内编译（或复用）Go 侧车并拉起 scripts/dev-web-harness.mjs，用无头 Chromium/Edge
// 经原生 CDP 驱动真实页面，完成开发桥接端点校验、注册仓库与创建命令的真实交互回环、
// reload 持久化回环、零控制台/未捕获异常校验，并保存截图与报告；结束后硬核验端口关闭、
// 哨兵主目录零越界与源码工作区零污染。

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  addInitScript,
  attachPageTarget,
  captureScreenshot,
  clickSelector,
  collectDiagnostics,
  createSession,
  evaluate,
  launchHeadlessBrowser,
  navigate,
  reload,
  reserveLoopbackPort,
  resolveBrowserExecutable,
  samePath,
  setViewport,
  waitForCondition,
  waitForPageTarget,
} from '../../common/node-cdp/index.mjs'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..', '..')
const HARNESS_SCRIPT = path.join(REPO_ROOT, 'scripts', 'dev-web-harness.mjs')
const IS_WINDOWS = process.platform === 'win32'

const DEV_ENDPOINT_ROUTE = '/__command_runner_dev_endpoint'
const SIDECAR_EXE_NAME = IS_WINDOWS ? 'command-runner-backend.exe' : 'command-runner-backend'
const REPORT_NAME = 'verify-ui-light.report.json'
const SCREENSHOT_NAME = 'ui-light-verified.png'
const REPO_NAME = '烟测仓库-01'
const COMMAND_NAME = '只读示例命令'
const COMMAND_SCRIPT = 'echo ok'
const VIEWPORT = { width: 1280, height: 800 }
const DEV_ENDPOINT_REQUEST_TIMEOUT_MS = 5_000

const HELP_TEXT = `轻量快检档界面自动化验收（verify-ui-light）

用法：
  node .dev-tools/general-verification-tools/verify-ui-light/run.mjs [选项]

选项：
  --backend-exe <path>  复用指定 ${SIDECAR_EXE_NAME}；缺省在临时隔离会话内现场编译
  -h, --help            显示本帮助
`

export function parseArgs(argv) {
  const options = { backendExe: '', help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--backend-exe') {
      const value = argv[index + 1]
      if (!value || value.startsWith('-')) throw new Error('参数 --backend-exe 缺少取值')
      options.backendExe = value
      index += 1
      continue
    }
    if (arg === '-h' || arg === '--help') {
      options.help = true
      continue
    }
    throw new Error(`未知参数：${arg}；使用 --help 查看用法`)
  }
  return options
}

function buildBackend(tempDir) {
  const backendExe = path.join(tempDir, SIDECAR_EXE_NAME)
  process.stdout.write('[verify-ui-light] 编译最新 Go 侧车到临时目录\n')
  const result = spawnSync('go', ['-C', 'backend-go', 'build', '-trimpath', '-ldflags', '-s -w', '-o', backendExe, '.'], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 300_000,
  })
  if (result.error) throw new Error(`无法启动 go build：${result.error.message}`)
  if (result.status !== 0) throw new Error(`go build 失败（退出码 ${result.status}）`)
  if (!fs.existsSync(backendExe)) throw new Error(`go build 未产出侧车：${backendExe}`)
  return backendExe
}

const INIT_ERROR_CAPTURE_SCRIPT = `
window.__crVerifyErrors = []
window.addEventListener('error', (event) => {
  window.__crVerifyErrors.push({ type: 'error', message: String(event.message || event.error || '') })
})
window.addEventListener('unhandledrejection', (event) => {
  window.__crVerifyErrors.push({ type: 'unhandledrejection', message: String(event.reason || '') })
})
`

const READY_EXPRESSION = `(() => ({
  panel: Boolean(document.querySelector('.cr-service-panel')),
  grid: Boolean(document.querySelector('.cr-repo-grid')),
  text: document.body ? document.body.innerText.slice(0, 300) : '',
}))()`

const UNCAUGHT_ERRORS_EXPRESSION = `Array.isArray(window.__crVerifyErrors) ? window.__crVerifyErrors : []`

async function fillDialogFieldByLabel(connection, labelText, value) {
  const filled = await evaluate(
    connection,
    `(() => {
      const dialog = document.querySelector('[role="dialog"]')
      if (!dialog) return false
      const labels = Array.from(dialog.querySelectorAll('label'))
      const label = labels.find(node => (node.textContent || '').trim().replace(/\\*$/, '').trim() === ${JSON.stringify(labelText)})
      if (!label) return false
      const forId = label.getAttribute('for')
      const el = (forId ? document.getElementById(forId) : null) || label.parentElement?.querySelector('input, textarea')
      if (!el) return false
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
      if (typeof el.focus === 'function') el.focus()
      if (setter) setter.call(el, ${JSON.stringify(value)})
      else el.value = ${JSON.stringify(value)}
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    })()`,
  )
  if (filled !== true) throw new Error(`未找到对话框字段「${labelText}」`)
}

async function waitForDevEndpoint(webPort, dataDir, harness) {
  const url = `http://127.0.0.1:${webPort}${DEV_ENDPOINT_ROUTE}`
  return waitForCondition(
    'dev-web 开发桥接端点',
    async () => {
      if (harness.exited()) {
        throw new Error(`dev-web-harness 提前退出：\n${harness.stderr() || harness.stdout()}`)
      }
      let response
      try {
        response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(DEV_ENDPOINT_REQUEST_TIMEOUT_MS) })
      } catch {
        return null
      }
      if (!response.ok) return null
      const cacheControl = String(response.headers.get('cache-control') ?? '')
      const endpoint = await response.json()
      const endpointUrl = String(endpoint?.url ?? '')
      const endpointToken = String(endpoint?.token ?? '')
      const endpointDataDir = String(endpoint?.dataDir ?? '')
      const valid =
        cacheControl.toLowerCase().includes('no-store')
        && endpointUrl.startsWith('ws://127.0.0.1:')
        && endpointToken.length > 0
        && endpointDataDir.length > 0
        && samePath(endpointDataDir, dataDir)
      if (!valid) {
        throw new Error(`开发桥接端点校验失败：${JSON.stringify({ status: response.status, cacheControl, endpoint })}`)
      }
      return {
        status: response.status,
        cacheControl,
        url: endpointUrl,
        dataDir: endpointDataDir,
        tokenPresent: true,
      }
    },
    { timeoutMs: 60_000, intervalMs: 250 },
  )
}

async function waitForAppReady(connection) {
  return waitForCondition(
    '主界面就绪',
    async () => {
      const state = await evaluate(connection, READY_EXPRESSION)
      return state?.grid && !state?.panel ? state : null
    },
    { timeoutMs: 60_000, intervalMs: 200 },
  )
}

async function registerRepo(connection, repoPath) {
  await clickSelector(connection, 'header.cr-topbar button[aria-label="注册仓库"]')
  await waitForCondition(
    '注册仓库弹窗',
    async () => {
      const count = await evaluate(connection, `document.querySelectorAll('[role="dialog"] input').length`)
      return count >= 2 ? count : null
    },
    { timeoutMs: 15_000, intervalMs: 150 },
  )

  await fillDialogFieldByLabel(connection, '仓库名称', REPO_NAME)
  await fillDialogFieldByLabel(connection, '仓库目录', repoPath)
  await clickSelector(connection, '[role="dialog"] button[type="submit"]')

  return waitForCondition(
    '仓库写入列表',
    async () => {
      const names = await evaluate(
        connection,
        `Array.from(document.querySelectorAll('.cr-repo-grid h2')).map(node => (node.textContent || '').trim())`,
      )
      return Array.isArray(names) && names.includes(REPO_NAME) ? names : null
    },
    { timeoutMs: 30_000, intervalMs: 150 },
  )
}

async function createCommand(connection) {
  await clickSelector(connection, `.cr-repo-card button:has-text('${REPO_NAME}')`)
  await waitForCondition(
    '进入仓库页',
    async () => {
      const mounted = await evaluate(connection, `Boolean(document.querySelector('.cr-repo-page'))`)
      return mounted === true ? true : null
    },
    { timeoutMs: 15_000, intervalMs: 150 },
  )

  await clickSelector(connection, `button:has-text('新建命令')`)
  await waitForCondition(
    '新建命令弹窗',
    async () => {
      const count = await evaluate(connection, `document.querySelectorAll('[role="dialog"] input, [role="dialog"] textarea').length`)
      return count >= 2 ? count : null
    },
    { timeoutMs: 15_000, intervalMs: 150 },
  )

  await fillDialogFieldByLabel(connection, '命令名称', COMMAND_NAME)
  await fillDialogFieldByLabel(connection, '命令脚本', COMMAND_SCRIPT)
  await clickSelector(connection, '[role="dialog"] button[type="submit"]')

  return waitForCondition(
    '命令写入列表',
    async () => {
      const text = await evaluate(connection, `document.body ? document.body.innerText : ''`)
      return String(text || '').includes(COMMAND_NAME) ? true : null
    },
    { timeoutMs: 30_000, intervalMs: 150 },
  )
}

async function runVerification(options) {
  const session = createSession('command-runner-ui-light', { repoRoot: REPO_ROOT })
  let browser = null
  let connection = null
  let diagnostics = null
  let keepOnFailure = false

  const report = {
    ok: false,
    sessionId: session.id,
    pageUrl: null,
    dataDir: session.dataDir,
    endpoint: null,
    checks: {},
    consoleErrors: [],
    uncaughtErrors: [],
    screenshot: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
  }

  try {
    let backendExe = options.backendExe ? path.resolve(options.backendExe) : ''
    if (backendExe) {
      if (!fs.existsSync(backendExe) || !fs.statSync(backendExe).isFile()) {
        throw new Error(`--backend-exe 指向的文件不存在：${backendExe}`)
      }
      process.stdout.write(`[verify-ui-light] 复用侧车：${backendExe}\n`)
    } else {
      backendExe = buildBackend(session.tempDir)
    }

    const webPort = session.trackPort(await reserveLoopbackPort())
    const pageUrl = `http://127.0.0.1:${webPort}/`
    report.pageUrl = pageUrl

    const harness = session.spawn(
      'dev-web-harness',
      process.execPath,
      [
        HARNESS_SCRIPT,
        '--web-port',
        String(webPort),
        '--data-dir',
        session.dataDir,
        '--temp-dir',
        session.tempDir,
        '--backend-exe',
        backendExe,
        '--vite-cache-dir',
        path.join(session.tempDir, 'vite-cache'),
      ],
      {
        cwd: REPO_ROOT,
        env: session.isolatedEnv(),
      },
    )

    const endpoint = await waitForDevEndpoint(webPort, session.dataDir, harness)
    const wsPort = Number(new URL(endpoint.url).port)
    if (Number.isInteger(wsPort) && wsPort > 0) session.trackPort(wsPort)
    report.endpoint = endpoint
    report.checks.devEndpoint = true

    const browserPath = resolveBrowserExecutable()
    if (!browserPath) {
      throw new Error('未找到可用的 Chromium/Edge 可执行文件；可用 FAST_WINDOW_CDP_BROWSER 指定')
    }
    browser = await launchHeadlessBrowser({
      executablePath: browserPath,
      profileDir: path.join(session.tempDir, 'browser-profile'),
    })
    const targets = await waitForPageTarget(browser.port, { timeoutMs: 20_000 })
    connection = await attachPageTarget(targets[0])
    diagnostics = collectDiagnostics(connection)

    await setViewport(connection, VIEWPORT.width, VIEWPORT.height)
    await addInitScript(connection, INIT_ERROR_CAPTURE_SCRIPT)
    await navigate(connection, pageUrl, { timeoutMs: 60_000 })

    await waitForAppReady(connection)
    report.checks.mainReady = true

    await registerRepo(connection, session.tempDir)
    report.checks.repoRegistered = true

    await createCommand(connection)
    report.checks.commandCreated = true

    const uncaughtBeforeReload = await evaluate(connection, UNCAUGHT_ERRORS_EXPRESSION)

    await reload(connection, { ignoreCache: true })
    await waitForAppReady(connection)

    const persistedRepos = await waitForCondition(
      '刷新后仓库持久化',
      async () => {
        const names = await evaluate(
          connection,
          `Array.from(document.querySelectorAll('.cr-repo-grid h2')).map(node => (node.textContent || '').trim())`,
        )
        return Array.isArray(names) && names.includes(REPO_NAME) ? names : null
      },
      { timeoutMs: 30_000, intervalMs: 150 },
    )
    report.checks.repoPersistedAfterReload = persistedRepos.includes(REPO_NAME)

    await clickSelector(connection, `.cr-repo-card button:has-text('${REPO_NAME}')`)
    const commandPersisted = await waitForCondition(
      '刷新后命令持久化',
      async () => {
        const text = await evaluate(connection, `document.body ? document.body.innerText : ''`)
        return String(text || '').includes(COMMAND_NAME) ? true : null
      },
      { timeoutMs: 30_000, intervalMs: 150 },
    )
    report.checks.commandPersistedAfterReload = commandPersisted === true

    const uncaughtAfterReload = await evaluate(connection, UNCAUGHT_ERRORS_EXPRESSION)
    report.uncaughtErrors = [
      ...(Array.isArray(uncaughtBeforeReload) ? uncaughtBeforeReload : []),
      ...(Array.isArray(uncaughtAfterReload) ? uncaughtAfterReload : []),
      ...diagnostics.pageErrors,
    ]
    report.checks.noUncaughtErrors = report.uncaughtErrors.length === 0

    report.consoleErrors = diagnostics.consoleErrors.slice()
    report.checks.noConsoleErrors = report.consoleErrors.length === 0

    const screenshotBytes = await captureScreenshot(connection, path.join(session.evidenceDir, SCREENSHOT_NAME))
    report.screenshot = { file: SCREENSHOT_NAME, bytes: screenshotBytes }
    report.checks.screenshot = screenshotBytes > 1024

    const failedChecks = Object.entries(report.checks).filter(([, value]) => value !== true)
    if (failedChecks.length > 0) {
      throw new Error(`验收项未通过：${failedChecks.map(([name]) => name).join('、')}`)
    }

    diagnostics.dispose()
    diagnostics = null
    connection.close()
    connection = null
    await browser.close()
    browser = null

    await session.stopAll()
    await session.assertTrackedPortsClosed()
    session.assertSentinelClean('verify-ui-light')
    session.assertWorkspaceClean('verify-ui-light')

    report.ok = true
    report.finishedAt = new Date().toISOString()
    session.writeEvidenceJson(REPORT_NAME, report)
    process.stdout.write(
      `[verify-ui-light] 全部通过：session=${session.id} screenshot=${screenshotBytes}B\n`,
    )
    return 0
  } catch (error) {
    keepOnFailure = true
    report.error = String(error?.message || error)
    report.finishedAt = new Date().toISOString()
    const reportPath = session.writeEvidenceJson(REPORT_NAME, report)
    process.stderr.write(`[verify-ui-light] 验收失败：${report.error}\n`)
    process.stderr.write(`[verify-ui-light] 留证报告：${reportPath}\n`)
    return 1
  } finally {
    diagnostics?.dispose()
    connection?.close()
    if (browser) await browser.close()
    await session.close({ keepDir: keepOnFailure, verifyPorts: false })
  }
}

async function main(argv) {
  const options = parseArgs(argv)
  if (options.help) {
    process.stdout.write(HELP_TEXT)
    return 0
  }
  return await runVerification(options)
}

const isDirectRun =
  process.argv[1] !== undefined
  && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url

if (isDirectRun) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code
    })
    .catch((error) => {
      process.stderr.write(`[verify-ui-light] ${String(error?.message || error)}\n`)
      process.exitCode = 2
    })
}

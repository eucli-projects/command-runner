#!/usr/bin/env node
// verify-ui-property：界面级随机属性探索原子（零外部依赖原生 CDP + 仓内自隔离会话）。
//
// 以确定性 Mulberry32 伪随机序列驱动无头 Chromium/Edge 连续执行多步加权界面交互
// （切换顶部导航菜单、开关注册仓库/设置弹窗、导航按键、调整视口、刷新页面），
// 每一步校验硬不变量；失败时保留故障截图、完整动作轨迹与可复现命令。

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
  pressKey,
  reload,
  reserveLoopbackPort,
  resolveBrowserExecutable,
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
const REPORT_NAME = 'verify-ui-property.report.json'
const FINAL_SCREENSHOT_NAME = 'ui-property-final.png'
const FAILURE_SCREENSHOT_NAME = 'ui-property-failure.png'

const DEFAULT_SEED = 20261210
const DEFAULT_STEPS = 24
const MIN_STEPS = 1
const MAX_STEPS = 500
const INITIAL_VIEWPORT = { width: 1280, height: 800 }
const VIEWPORT_PRESETS = [
  { width: 1280, height: 800 },
  { width: 1100, height: 720 },
  { width: 960, height: 640 },
  { width: 1440, height: 900 },
]
const NAVIGATION_KEYS = ['Escape', 'Tab', 'ArrowLeft', 'ArrowRight']
const REPO_NAME = '属性探索仓库-01'
const DEV_ENDPOINT_REQUEST_TIMEOUT_MS = 5_000

const HELP_TEXT = `界面级随机属性探索（verify-ui-property）

用法：
  node .dev-tools/general-verification-tools/verify-ui-property/run.mjs [选项]

选项：
  --seed <safeInt>      伪随机种子（默认 ${DEFAULT_SEED}），同一种子产生同一动作序列
  --steps <1..${MAX_STEPS}>     随机交互步数（默认 ${DEFAULT_STEPS}）
  --backend-exe <path>  复用指定 ${SIDECAR_EXE_NAME}；缺省在临时隔离会话内现场编译
  -h, --help            显示本帮助
`

function parseSafeInteger(name, raw) {
  if (!/^-?\d+$/.test(String(raw))) throw new Error(`参数 ${name} 不是整数：${raw}`)
  const value = Number(raw)
  if (!Number.isSafeInteger(value)) throw new Error(`参数 ${name} 超出安全整数范围：${raw}`)
  return value
}

export function parseArgs(argv) {
  const options = {
    seed: DEFAULT_SEED,
    steps: DEFAULT_STEPS,
    backendExe: '',
    help: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--seed' || arg === '--steps' || arg === '--backend-exe') {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`参数 ${arg} 缺少取值`)
      if (arg === '--seed') options.seed = parseSafeInteger(arg, value)
      if (arg === '--steps') {
        const steps = parseSafeInteger(arg, value)
        if (steps < MIN_STEPS || steps > MAX_STEPS) {
          throw new Error(`参数 --steps 必须在 ${MIN_STEPS} 到 ${MAX_STEPS} 之间：${value}`)
        }
        options.steps = steps
      }
      if (arg === '--backend-exe') options.backendExe = value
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
  process.stdout.write('[verify-ui-property] 编译最新 Go 侧车到临时目录\n')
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

export function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function pickWeighted(rng, actions) {
  const total = actions.reduce((sum, action) => sum + action.weight, 0)
  let ticket = rng() * total
  for (const action of actions) {
    ticket -= action.weight
    if (ticket < 0) return action
  }
  return actions[actions.length - 1]
}

const INIT_ERROR_CAPTURE_SCRIPT = `
window.__crVerify = { errors: [], rejections: [] }
window.addEventListener('error', (event) => {
  window.__crVerify.errors.push(String(event.message || event.error || 'error'))
})
window.addEventListener('unhandledrejection', (event) => {
  window.__crVerify.rejections.push(String(event.reason || 'rejection'))
})
`

const READY_STATE_EXPRESSION = `({
  readyState: document.readyState,
  topbar: Boolean(document.querySelector('header.cr-topbar')),
  main: Boolean(document.querySelector('.cr-repo-grid, .cr-repo-page')),
  servicePanel: Boolean(document.querySelector('.cr-service-panel')),
})`

const INVARIANT_STATE_EXPRESSION = `({
  readyState: document.readyState,
  topbar: Boolean(document.querySelector('header.cr-topbar')),
  main: Boolean(document.querySelector('.cr-repo-grid, .cr-repo-page')),
  servicePanel: Boolean(document.querySelector('.cr-service-panel')),
  dialogCount: document.querySelectorAll('[role="dialog"]').length,
  menuItemCount: document.querySelectorAll('[role="menuitem"]').length,
  probe: window.__crVerify
    ? { errors: window.__crVerify.errors.slice(), rejections: window.__crVerify.rejections.slice() }
    : null,
})`

const DIALOG_STATE_EXPRESSION = `({
  dialogs: document.querySelectorAll('[role="dialog"]').length,
  title: (document.querySelector('#cr-dialog-title h2')?.textContent || '').trim(),
})`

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

async function waitForMainReady(connection, timeoutMs = 60_000) {
  return waitForCondition(
    '主界面就绪',
    async () => {
      const state = await evaluate(connection, READY_STATE_EXPRESSION)
      const ready = state?.readyState === 'complete' && state?.topbar && state?.main && !state?.servicePanel
      return ready ? state : null
    },
    { timeoutMs, intervalMs: 200 },
  )
}

async function waitForNoDialog(connection, timeoutMs = 15_000) {
  return waitForCondition(
    '弹窗关闭',
    async () => {
      const state = await evaluate(connection, DIALOG_STATE_EXPRESSION)
      return state?.dialogs === 0 ? state : null
    },
    { timeoutMs, intervalMs: 150 },
  )
}

async function collectInvariants(connection, diagnostics) {
  const state = await evaluate(connection, INVARIANT_STATE_EXPRESSION)
  const consoleErrors = diagnostics.consoleErrors.length
  const probe = state?.probe
  const pageErrors = (probe ? probe.errors.length : 0) + diagnostics.pageErrors.length
  const pageRejections = probe ? probe.rejections.length : -1
  return {
    consoleErrors,
    probeInstalled: Boolean(probe),
    pageErrors,
    pageRejections,
    pageErrorDetails: [
      ...(probe ? probe.errors.slice(0, 5) : []),
      ...diagnostics.pageErrors.slice(0, 5).map((item) => item.text),
    ],
    pageRejectionDetails: probe ? probe.rejections.slice(0, 5) : [],
    readyState: state?.readyState,
    topbarMounted: Boolean(state?.topbar),
    mainMounted: Boolean(state?.main),
    servicePanel: Boolean(state?.servicePanel),
    dialogCount: Number(state?.dialogCount ?? 0),
    menuItemCount: Number(state?.menuItemCount ?? 0),
  }
}

function assertInvariants(invariants) {
  if (!invariants.topbarMounted) throw new Error('顶部导航未持续挂载')
  if (!invariants.mainMounted) throw new Error('主内容区未持续挂载')
  if (invariants.servicePanel) throw new Error('页面退回 .cr-service-panel 断开报错态')
  if (invariants.readyState !== 'complete') throw new Error(`页面未完成加载：${invariants.readyState}`)
  if (!invariants.probeInstalled) throw new Error('页面异常探针未安装')
  if (invariants.consoleErrors !== 0) throw new Error(`存在 console error ${invariants.consoleErrors} 条`)
  if (invariants.pageErrors !== 0) {
    throw new Error(`存在未捕获异常 ${invariants.pageErrors} 条：${invariants.pageErrorDetails.join('；')}`)
  }
  if (invariants.pageRejections !== 0) {
    throw new Error(`存在未处理 rejection ${invariants.pageRejections} 条：${invariants.pageRejectionDetails.join('；')}`)
  }
}

async function registerRepo(connection, repoPath) {
  await clickSelector(connection, 'header.cr-topbar button[aria-label="注册仓库"]')
  await waitForCondition(
    '注册仓库弹窗',
    async () => {
      const state = await evaluate(connection, DIALOG_STATE_EXPRESSION)
      return state?.dialogs === 1 && state?.title === '注册仓库' ? state : null
    },
    { timeoutMs: 15_000, intervalMs: 150 },
  )

  await fillDialogFieldByLabel(connection, '仓库名称', REPO_NAME)
  await fillDialogFieldByLabel(connection, '仓库目录', repoPath)
  await clickSelector(connection, '[role="dialog"] button[type="submit"]')

  await waitForCondition(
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

const ACTIONS = [
  {
    name: 'switch_top_nav_view',
    weight: 6,
    plan(rng) {
      return { menuKind: rng() < 0.5 ? 'repo' : 'space', itemPick: rng() }
    },
    async run({ connection }, params) {
      const menuIndex = params.menuKind === 'repo' ? 0 : 1
      const clickedMenu = await evaluate(
        connection,
        `(() => {
          const buttons = Array.from(document.querySelectorAll('header.cr-topbar > button[aria-haspopup="menu"]'))
          const btn = buttons[${menuIndex}]
          if (!btn) return false
          btn.click()
          return true
        })()`,
      )
      if (clickedMenu !== true) throw new Error(`未找到顶部下拉菜单按钮 #${menuIndex}`)

      const labels = await waitForCondition(
        '顶部菜单展开',
        async () => {
          const items = await evaluate(
            connection,
            `Array.from(document.querySelectorAll('[role="menuitem"]')).map(node => (node.textContent || '').trim())`,
          )
          return Array.isArray(items) && items.length > 0 ? items : null
        },
        { timeoutMs: 15_000, intervalMs: 100 },
      )
      const itemIndex = Math.floor(params.itemPick * labels.length) % labels.length
      const clickedItem = await evaluate(
        connection,
        `(() => {
          const items = Array.from(document.querySelectorAll('[role="menuitem"]'))
          const item = items[${itemIndex}]
          if (!item) return false
          item.click()
          return true
        })()`,
      )
      if (clickedItem !== true) throw new Error(`未找到菜单项 #${itemIndex}`)

      await waitForCondition(
        '顶部菜单收起',
        async () => {
          const count = await evaluate(connection, `document.querySelectorAll('[role="menuitem"]').length`)
          return count === 0 ? true : null
        },
        { timeoutMs: 15_000, intervalMs: 100 },
      )
      await waitForMainReady(connection)
      params.itemIndex = itemIndex
      params.itemLabel = labels[itemIndex]
      return params
    },
  },
  {
    name: 'open_and_close_repo_dialog',
    weight: 4,
    plan() {
      return {}
    },
    async run({ connection }, params) {
      await clickSelector(connection, 'header.cr-topbar button[aria-label="注册仓库"]')
      await waitForCondition(
        '注册仓库弹窗展开',
        async () => {
          const state = await evaluate(connection, DIALOG_STATE_EXPRESSION)
          return state?.dialogs === 1 && state?.title === '注册仓库' ? state : null
        },
        { timeoutMs: 15_000, intervalMs: 100 },
      )
      await clickSelector(connection, '[role="dialog"] button[aria-label="关闭"]')
      await waitForNoDialog(connection)
      await waitForMainReady(connection)
      return params
    },
  },
  {
    name: 'open_and_close_settings_dialog',
    weight: 3,
    plan() {
      return {}
    },
    async run({ connection }, params) {
      await clickSelector(connection, 'header.cr-topbar button[aria-label="设置"]')
      await waitForCondition(
        '设置弹窗展开',
        async () => {
          const state = await evaluate(connection, DIALOG_STATE_EXPRESSION)
          return state?.dialogs === 1 && state?.title === 'Command Runner 设置' ? state : null
        },
        { timeoutMs: 15_000, intervalMs: 100 },
      )
      await clickSelector(connection, '[role="dialog"] button[aria-label="关闭"]')
      await waitForNoDialog(connection)
      await waitForMainReady(connection)
      return params
    },
  },
  {
    name: 'press_navigation_key',
    weight: 4,
    plan(rng) {
      return { key: NAVIGATION_KEYS[Math.floor(rng() * NAVIGATION_KEYS.length)] }
    },
    async run({ connection }, params) {
      await pressKey(connection, params.key)
      await waitForMainReady(connection)
      return params
    },
  },
  {
    name: 'resize_viewport',
    weight: 2,
    plan(rng) {
      const preset = VIEWPORT_PRESETS[Math.floor(rng() * VIEWPORT_PRESETS.length)]
      return { width: preset.width, height: preset.height }
    },
    async run({ connection }, params) {
      await setViewport(connection, params.width, params.height)
      await waitForMainReady(connection)
      return params
    },
  },
  {
    name: 'reload_page',
    weight: 1,
    plan() {
      return {}
    },
    async run({ connection }, params) {
      await reload(connection, { ignoreCache: true })
      await waitForMainReady(connection)
      return params
    },
  },
]

async function runVerification(options) {
  const { seed, steps } = options
  const reproduceCommand = `node .dev-tools/general-verification-tools/verify-ui-property/run.mjs --seed ${seed} --steps ${steps}`
  const session = createSession('command-runner-ui-property', { repoRoot: REPO_ROOT })
  let browser = null
  let connection = null
  let diagnostics = null
  let keepOnFailure = false
  let currentStep = 0
  let currentAction = ''

  const report = {
    ok: false,
    seed,
    steps,
    sessionId: session.id,
    pageUrl: null,
    dataDir: session.dataDir,
    baseline: null,
    trace: [],
    failedStep: null,
    failedAction: null,
    reproduceCommand,
    screenshot: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
  }

  const rng = mulberry32(seed)

  try {
    let backendExe = options.backendExe ? path.resolve(options.backendExe) : ''
    if (backendExe) {
      if (!fs.existsSync(backendExe) || !fs.statSync(backendExe).isFile()) {
        throw new Error(`--backend-exe 指向的文件不存在：${backendExe}`)
      }
      process.stdout.write(`[verify-ui-property] 复用侧车：${backendExe}\n`)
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

    const endpoint = await waitForCondition(
      'dev-web 开发桥接端点',
      async () => {
        if (harness.exited()) {
          throw new Error(`dev-web-harness 提前退出：\n${harness.stderr() || harness.stdout()}`)
        }
        try {
          const response = await fetch(`http://127.0.0.1:${webPort}${DEV_ENDPOINT_ROUTE}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(DEV_ENDPOINT_REQUEST_TIMEOUT_MS),
          })
          return response.ok ? await response.json() : null
        } catch {
          return null
        }
      },
      { timeoutMs: 60_000, intervalMs: 250 },
    )
    const wsPort = Number(new URL(String(endpoint.url)).port)
    if (Number.isInteger(wsPort) && wsPort > 0) session.trackPort(wsPort)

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

    await setViewport(connection, INITIAL_VIEWPORT.width, INITIAL_VIEWPORT.height)
    await addInitScript(connection, INIT_ERROR_CAPTURE_SCRIPT)
    await navigate(connection, pageUrl, { timeoutMs: 60_000 })
    await waitForMainReady(connection)

    await registerRepo(connection, session.tempDir)

    const baseline = await collectInvariants(connection, diagnostics)
    assertInvariants(baseline)
    report.baseline = baseline

    for (let step = 1; step <= steps; step += 1) {
      currentStep = step
      const action = pickWeighted(rng, ACTIONS)
      currentAction = action.name
      const record = { step, action: action.name, params: action.plan(rng) }
      try {
        await action.run({ connection }, record.params)
        const invariants = await collectInvariants(connection, diagnostics)
        assertInvariants(invariants)
        record.invariants = invariants
        report.trace.push(record)
      } catch (error) {
        record.error = String(error?.message || error)
        report.trace.push(record)
        throw error
      }
      process.stdout.write(`[verify-ui-property] 第 ${step}/${steps} 步通过：${action.name} ${JSON.stringify(record.params)}\n`)
    }

    const screenshotBytes = await captureScreenshot(
      connection,
      path.join(session.evidenceDir, FINAL_SCREENSHOT_NAME),
    )
    report.screenshot = { file: FINAL_SCREENSHOT_NAME, bytes: screenshotBytes }
    if (screenshotBytes <= 1024) {
      throw new Error(`终态截图小于 1KB（${screenshotBytes} 字节）`)
    }

    diagnostics.dispose()
    diagnostics = null
    connection.close()
    connection = null
    await browser.close()
    browser = null

    await session.stopAll()
    await session.assertTrackedPortsClosed()
    session.assertSentinelClean('verify-ui-property')
    session.assertWorkspaceClean('verify-ui-property')

    report.ok = true
    report.finishedAt = new Date().toISOString()
    session.writeEvidenceJson(REPORT_NAME, report)
    process.stdout.write(
      `[verify-ui-property] 全部通过：seed=${seed} steps=${steps} session=${session.id} screenshot=${screenshotBytes}B\n`,
    )
    return 0
  } catch (error) {
    keepOnFailure = true
    report.failedStep = currentStep
    report.failedAction = currentAction
    report.error = String(error?.message || error)
    if (connection) {
      try {
        const bytes = await captureScreenshot(
          connection,
          path.join(session.evidenceDir, FAILURE_SCREENSHOT_NAME),
        )
        report.screenshot = { file: FAILURE_SCREENSHOT_NAME, bytes }
      } catch (screenshotError) {
        process.stderr.write(
          `[verify-ui-property] 故障截图失败：${String(screenshotError?.message || screenshotError)}\n`,
        )
      }
    }
    report.finishedAt = new Date().toISOString()
    const reportPath = session.writeEvidenceJson(REPORT_NAME, report)
    process.stderr.write(`[verify-ui-property] 第 ${currentStep} 步失败：${report.error}\n`)
    process.stderr.write(`[verify-ui-property] 故障留证：${reportPath}\n`)
    process.stderr.write(`[verify-ui-property] 复现命令：${reproduceCommand}\n`)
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
      process.stderr.write(`[verify-ui-property] ${String(error?.message || error)}\n`)
      process.exitCode = 2
    })
}

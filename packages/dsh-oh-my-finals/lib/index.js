/**
 * Host half of dsh-oh-my-finals (DeepSeek Harness 0.3.0+ plugin).
 *
 * Responsibilities:
 * 1. Injects the oh-my-finals speed-review pedagogy & structured quiz JSON contract
 *    (including runnable C++17 coding questions) into DeepSeek Harness's System Prompt.
 * 2. Registers local loopback-only HTTP endpoints under /api/oh-my-finals/* to:
 *    - Read live courses, materials, syllabus.md, mistakes.md, cheatsheet.md, mocks/*.json
 *    - Persist drill/quiz/mock mistakes directly back to mistakes.md, cheatsheet.md, dashboard.md
 *    - Run native macOS PDFKit + PPTX/DOCX material indexing on demand
 *    - Compile & execute C++17 code natively via clang++ / g++ against test cases or custom stdin
 *    - Serve 100% offline KaTeX CSS (with base64 woff2 fonts) and JS directly to the browser UI
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CastManager, findExecutable } from './cast-server.js'
import { NativeCaptureManager } from './window-capture.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DEFAULT_WORKSPACE = resolve(__dirname, '../../..')
const CPP_SHIM_DIR = join(__dirname, 'cpp-shim')
const IS_WIN = process.platform === 'win32'
const castManager = new CastManager()
const nativeCapture = new NativeCaptureManager()
const workspaceSseClients = new Set()

function broadcastWorkspaceEvent(kind, payload = {}) {
  if (!workspaceSseClients.size) return
  const msg = `event: workspace-updated\ndata: ${JSON.stringify({ kind, at: Date.now(), ...payload })}\n\n`
  for (const res of Array.from(workspaceSseClients)) {
    try { res.write(msg) } catch { workspaceSseClients.delete(res) }
  }
}

function addWorkspaceSseClient(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  })
  res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, at: Date.now() })}\n\n`)
  workspaceSseClients.add(res)
  const hb = setInterval(() => {
    try { res.write(': ping\n\n') } catch { clearInterval(hb); workspaceSseClients.delete(res) }
  }, 25000)
  res.on('close', () => { clearInterval(hb); workspaceSseClients.delete(res) })
}

function findCppCompiler() {
  if (IS_WIN) {
    return (
      findExecutable('g++', [
        'C:\\msys64\\ucrt64\\bin\\g++.exe',
        'C:\\msys64\\mingw64\\bin\\g++.exe',
        'C:\\mingw64\\bin\\g++.exe',
        'C:\\MinGW\\bin\\g++.exe',
      ]) ||
      findExecutable('clang++', [
        'C:\\Program Files\\LLVM\\bin\\clang++.exe',
        'C:\\msys64\\clang64\\bin\\clang++.exe',
      ])
    )
  }
  return findExecutable('clang++', ['/usr/bin/clang++', '/opt/homebrew/bin/clang++', '/usr/local/bin/clang++']) ||
    findExecutable('g++', ['/usr/bin/g++', '/opt/homebrew/bin/g++', '/usr/local/bin/g++'])
}

function findPythonBinary() {
  if (IS_WIN) return findExecutable('python') || findExecutable('py') || 'python'
  return findExecutable('python3', ['/usr/bin/python3', '/opt/homebrew/bin/python3']) || 'python3'
}

export const name = 'dsh-oh-my-finals'
export const inject = ['webServer']

function getWorkspaceRoot() {
  return resolve(process.env.OH_MY_FINALS_DIR || DEFAULT_WORKSPACE)
}

function buildFinalsSystemPrompt(rootDir) {
  let liveSummaryLines = []
  try {
    const st = loadWorkspaceState(rootDir)
    if (st && Array.isArray(st.courses) && st.courses.length) {
      liveSummaryLines = [
        '当前实时复习状态（随工作区自动刷新）：',
        ...st.courses.map((c) => {
          const examTag = c.daysUntilExam != null
            ? (c.daysUntilExam > 0 ? `距考 ${c.daysUntilExam} 天` : (c.daysUntilExam === 0 ? '今日考试' : '已考完'))
            : '未设考期'
          const pending = (c.mistakeCounts && c.mistakeCounts.pending) || 0
          return `- \`${c.slug}\`（${c.label} · ${c.examFormat} · ${examTag} · 课件 ${c.materials.length} · 题集 ${c.quizzes.length} · 待复测错题 ${pending}）`
        }),
        '',
      ]
    }
  } catch { /* fallback cleanly if workspace not initialized yet */ }

  return [
    '【已启用 oh-my-finals DeepSeek Harness「刷题」插件】',
    `当前复习工作区根目录：\`${rootDir}\`（支持预置与用户自定义科目，位于 \`courses/<slug>/\`）。`,
    ...liveSummaryLines,
    '当用户从「刷题」工作台、无题模式或主对话发起复习任务时，请严格遵守以下铁律：',
    '1. **极速零废话**：答对单题只用 1–2 行确认关键点立刻出下一题；答错或「不会」只给 20 秒急救卡（≤3 行底层知识点 + 题眼破题第一步 + 简明解法 + 1 道当场变式验证题），绝不粘贴大段教材。',
    '2. **计算/模拟题强制 Python 验算**：凡涉及进制/IEEE 754/Cache 位划分/AMAT/流水线、KMP next/ASL/树与排序模拟、概率积分/贝叶斯/MLE、真值表/矩阵/图计数，出题或判卷前必须先用 Python 验算标准答案。',
    '3. **优先使用内置原生工具直接推送到「刷题」界面（主对话中会渲染专属交互卡片）**：',
    '   - `finals_get_status`：一键读取全部科目进度、考试倒计时、课件列表、已有题集与待复测错题数；',
    '   - `finals_publish_quiz`：写入 `courses/<course>/mocks/<slug>.json`（自动校验科目卷面/上机边界、实跑 C++17 参考答案，并实时热推送到「刷题」工作台，主对话会渲染可一键跳转的题集卡片）；',
    '   - `finals_record_mistake`：实时记入错题本与急救小抄（主对话会渲染错题卡片，侧栏红点实时更新）；',
    '   - `finals_update_doc`：直接刷新某科目的考前急救小抄（`cheatsheet`）或考点图谱（`syllabus`）并实时推送到页面。',
    '   - 题集顶层字段：`{ id, course, courseSlug, title, mode: "drill"|"quiz"|"mock", timeLimitMinutes, cheatsheet: [{title, body, diagram?}], questions: [...] }`',
    '   - 每题支持 5 种 `type`：`"single" | "multi" | "fill" | "step" | "code"`，建议附带 `courseSlug` 与 `examTrack`（`"paper"` 卷面 / `"lab"` 上机实验）。',
    '     - **科目考试边界（极其重要）**：纯卷面考试科目（`supportsCpp: false`，如计组、离散、概统）严禁生成 `type: "code"` 上机编程题！仅支持上机实验的科目（如 `dsa` 数据结构与算法）区分**理论课卷面**与**实验课上机**（`type: "code"` C++17 真编译判题）。',
    '     - `step` 必带 `rubric: [{step, points}]`。当用户从平板投屏或「无题模式」提交手写画面请求判题时，请逐行核对图片中的推导步骤，给出每步得失与精准错因，再给 2–3 行最简订正提示。',
    '     - `code`（仅限上机实验 C++17 题，模拟高校 Matrix 机考环境）：必须声明 `language: "cpp"`, `courseSlug: "dsa"`, `examTrack: "lab"`, `timeLimitMs`（如 1000）, `memoryLimitMb`（如 32）, `testCases: [{name, input, expectedOutput}]`, `referenceCode`，并优先使用 `files` 数组区分单文件空白 `main.cpp`（`examStyle: "single-file"`）或多文件只读驱动补全（`examStyle: "multi-file"`），生成前必须实跑验证 `referenceCode` 全用例通过！',
    '   - **强制配矢量图**：善用内置 6 类离线 SVG 引擎写进 `diagram` / `emergency.diagram`：`bitfield`、`pipeline`、`array-match`、`tree`、`graph`、`plot`。数学公式用标准 LaTeX `$...$` / `$$...$$`。',
    '4. **资料导入与文件落盘**：导入课件时可运行 `python3 .agents/skills/oh-my-finals/scripts/index_materials.py courses/<course>/materials` 提取 PDF/PPTX/DOCX 提纲，再调用 `finals_update_doc` 更新 `syllabus` 或 `cheatsheet`。',
    '5. **实时读图常驻授权**：刷题工作台已开启「实时读图」，用户已常驻授权模型直接读取随消息自动附带的平板投屏、手写草稿、截图或已存多页图像——无需再向用户请示“是否允许读图”，收到图像后请直接识别并分析作答。',
  ].join('\n')
}

const COURSE_META = {
  coa: { label: '计算机组成原理', short: '计组', examFormat: '卷面考试', supportsCpp: false },
  'discrete-math': { label: '离散数学', short: '离散', examFormat: '卷面考试', supportsCpp: false },
  dsa: { label: '数据结构与算法', short: '数构', examFormat: '理论卷面 + 实验上机 (C++17)', supportsCpp: true },
  'prob-stat': { label: '概率论与数理统计', short: '概统', examFormat: '卷面考试', supportsCpp: false },
}

const IGNORE_NAMES = new Set(['.gitkeep', '.ds_store', 'thumbs.db'])

function isLoopback(req) {
  const addr = req.socket?.remoteAddress || ''
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1' || addr === ''
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let total = 0
    req.on('data', (c) => {
      total += c.length
      if (total > maxBytes) {
        rejectBody(new Error('Body too large'))
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim()
        resolveBody(text ? JSON.parse(text) : {})
      } catch (err) {
        rejectBody(err)
      }
    })
    req.on('error', rejectBody)
  })
}

function safeReadText(filePath) {
  try {
    return existsSync(filePath) ? readFileSync(filePath, 'utf8') : ''
  } catch {
    return ''
  }
}

function parseMistakeCounts(md) {
  const red = (md.match(/^###\s+\[M-\d+\]\s+🔴/gm) || []).length
  const yellow = (md.match(/^###\s+\[M-\d+\]\s+🟡/gm) || []).length
  const green = (md.match(/^###\s+\[M-\d+\]\s+🟢/gm) || []).length
  return { red, yellow, green, pending: red + yellow, total: red + yellow + green }
}

function listFilesFlat(dir, baseDir) {
  if (!existsSync(dir)) return []
  const out = []
  const walk = (d) => {
    for (const ent of readdirSync(d, { withFileTypes: true })) {
      if (ent.name.startsWith('~$') || IGNORE_NAMES.has(ent.name.toLowerCase())) continue
      const full = join(d, ent.name)
      if (ent.isDirectory()) walk(full)
      else {
        const st = statSync(full)
        out.push({
          name: ent.name,
          relPath: relative(baseDir, full).split(sep).join('/'),
          sizeKb: Math.max(1, Math.round(st.size / 1024)),
          ext: extname(ent.name).toLowerCase(),
        })
      }
    }
  }
  walk(dir)
  return out.sort((a, b) => a.relPath.localeCompare(b.relPath))
}

function scanQuizzes(rootDir, courseSlug) {
  const quizzes = []
  const mocksDir = join(rootDir, 'courses', courseSlug, 'mocks')
  if (existsSync(mocksDir)) {
    for (const f of readdirSync(mocksDir).sort()) {
      if (!f.endsWith('.json')) continue
      const full = join(mocksDir, f)
      try {
        const parsed = JSON.parse(readFileSync(full, 'utf8'))
        if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          quizzes.push({
            id: parsed.id || f.replace(/\.json$/, ''),
            title: parsed.title || f,
            mode: parsed.mode || 'drill',
            questionCount: parsed.questions.length,
            totalPoints: parsed.questions.reduce((s, q) => s + (Number(q.points) || 0), 0),
            file: `courses/${courseSlug}/mocks/${f}`,
            mtimeMs: statSync(full).mtimeMs,
          })
        }
      } catch { /* ignore invalid json */ }
    }
  }
  return quizzes.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

const BUILTIN_COURSE_ORDER = ['coa', 'discrete-math', 'dsa', 'prob-stat']

function computeDaysUntilExam(examDate) {
  const s = String(examDate || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const [y, m, d] = s.split('-').map(Number)
  const target = new Date(y, m - 1, d)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

function readCourseMeta(rootDir, slug) {
  const builtin = COURSE_META[slug] || null
  const fallback = builtin || { label: slug, short: slug.slice(0, 6), examFormat: '卷面考试', supportsCpp: false }
  const cfgPath = join(rootDir, 'courses', slug, 'course.json')
  let saved = null
  if (existsSync(cfgPath)) {
    try {
      const parsed = JSON.parse(readFileSync(cfgPath, 'utf8'))
      if (parsed && typeof parsed === 'object') saved = parsed
    } catch { /* ignore malformed course.json */ }
  }
  const supportsCpp = saved && typeof saved.supportsCpp === 'boolean' ? saved.supportsCpp : Boolean(fallback.supportsCpp)
  const examFormat = (saved && saved.examFormat) || (supportsCpp ? '理论卷面 + 实验上机 (C++17)' : (fallback.examFormat || '卷面考试'))
  const label = String((saved && saved.label) || fallback.label || slug).trim()
  const short = String((saved && saved.short) || fallback.short || label.slice(0, 4)).trim()
  const examDate = saved && typeof saved.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.examDate.trim()) ? saved.examDate.trim() : ''
  return {
    slug,
    label,
    short,
    examFormat,
    supportsCpp,
    examDate,
    daysUntilExam: computeDaysUntilExam(examDate),
    isBuiltin: Boolean(builtin),
    createdAt: (saved && Number(saved.createdAt)) || 0,
  }
}

function loadWorkspaceState(rootDir) {
  const coursesDir = join(rootDir, 'courses')
  const courses = []
  if (existsSync(coursesDir)) {
    for (const ent of readdirSync(coursesDir, { withFileTypes: true })) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue
      const slug = ent.name
      const cDir = join(coursesDir, slug)
      const meta = readCourseMeta(rootDir, slug)
      const syllabus = safeReadText(join(cDir, 'syllabus.md'))
      const mistakes = safeReadText(join(cDir, 'mistakes.md'))
      const cheatsheet = safeReadText(join(cDir, 'cheatsheet.md'))
      const materials = listFilesFlat(join(cDir, 'materials'), join(cDir, 'materials'))
      const quizzes = scanQuizzes(rootDir, slug)
      const mCounts = parseMistakeCounts(mistakes)
      courses.push({
        slug,
        label: meta.label,
        short: meta.short,
        examFormat: meta.examFormat,
        supportsCpp: meta.supportsCpp,
        examDate: meta.examDate,
        daysUntilExam: meta.daysUntilExam,
        isBuiltin: meta.isBuiltin,
        createdAt: meta.createdAt,
        materials,
        quizzes,
        syllabus,
        mistakes,
        cheatsheet,
        mistakeCounts: mCounts,
      })
    }
  }
  courses.sort((a, b) => {
    const ai = BUILTIN_COURSE_ORDER.indexOf(a.slug)
    const bi = BUILTIN_COURSE_ORDER.indexOf(b.slug)
    if (ai >= 0 && bi >= 0) return ai - bi
    if (ai >= 0) return -1
    if (bi >= 0) return 1
    if (a.createdAt && b.createdAt && a.createdAt !== b.createdAt) return a.createdAt - b.createdAt
    return a.slug.localeCompare(b.slug)
  })

  const starterPath = join(rootDir, 'starter-4courses-demo.json')
  let starterQuiz = null
  if (existsSync(starterPath)) {
    try {
      const parsed = JSON.parse(readFileSync(starterPath, 'utf8'))
      starterQuiz = {
        id: parsed.id || 'starter-4courses-demo',
        title: parsed.title || '四科高频 P0 体验题集',
        mode: parsed.mode || 'drill',
        questionCount: (parsed.questions || []).length,
        totalPoints: (parsed.questions || []).reduce((s, q) => s + (Number(q.points) || 0), 0),
        file: 'starter-4courses-demo.json',
      }
    } catch { /* ignore */ }
  }

  const cppCompiler = findCppCompiler()
  const castSt = castManager.getStatus()
  const totalPendingMistakes = courses.reduce((s, c) => s + ((c.mistakeCounts && c.mistakeCounts.pending) || 0), 0)
  return {
    workspaceRoot: rootDir,
    platform: process.platform,
    dashboard: safeReadText(join(rootDir, 'dashboard.md')),
    courses,
    starterQuiz,
    totalPendingMistakes,
    cppAvailable: Boolean(cppCompiler),
    cppCompiler,
    pythonBin: findPythonBinary(),
    adbAvailable: Boolean(castSt && castSt.adbAvailable),
    katexOfflineReady: existsSync(join(rootDir, '.agents', 'skills', 'oh-my-finals', 'vendor', 'katex', 'katex.min.js')),
  }
}

function normalizeOutput(s) {
  return String(s || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(l => l.trimEnd())
    .join('\n')
    .trim()
}

function execProcess(cmd, args, opts = {}) {
  return new Promise((resolveExec) => {
    const start = Date.now()
    const child = execFile(cmd, args, {
      timeout: opts.timeout ?? 3000,
      maxBuffer: opts.maxBuffer ?? 256 * 1024,
      cwd: opts.cwd,
    }, (err, stdout, stderr) => {
      const elapsedMs = Date.now() - start
      if (err) {
        const timedOut = Boolean(err.killed && err.signal === 'SIGTERM') || err.code === 'ETIMEDOUT'
        resolveExec({
          ok: false,
          timedOut,
          code: typeof err.code === 'number' ? err.code : 1,
          stdout: String(stdout || ''),
          stderr: String(stderr || err.message || ''),
          elapsedMs,
        })
      } else {
        resolveExec({
          ok: true,
          timedOut: false,
          code: 0,
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
          elapsedMs,
        })
      }
    })
    if (opts.input != null && child.stdin) {
      child.stdin.end(String(opts.input))
    }
  })
}

async function runCppJudge(payload) {
  const compiler = findCppCompiler()
  if (!compiler) {
    return {
      ok: false,
      verdict: 'CE',
      stage: 'compile',
      compilerOutput: IS_WIN
        ? '未检测到本机 C++ 编译器（g++ / clang++）。Windows 推荐安装 MSYS2 MinGW-w64 或 LLVM 并将 bin 目录加入 PATH。'
        : '未检测到本机 C++ 编译器（clang++ / g++）。macOS 可运行 `xcode-select --install` 安装。',
      results: [],
    }
  }

  const workDir = mkdtempSync(join(tmpdir(), 'omf-cpp-'))
  const binPath = join(workDir, IS_WIN ? 'main.exe' : 'main')
  const compileSources = []
  let totalLen = 0

  try {
    if (Array.isArray(payload.files) && payload.files.length > 0) {
      // Multi-file OR single-file Matrix exam mode
      for (const f of payload.files) {
        const fname = String((f && f.name) || '').trim()
        if (!/^[A-Za-z0-9_.-]+\.(cpp|cc|cxx|h|hpp)$/.test(fname) || fname.includes('..')) {
          return { ok: false, stage: 'validate', error: `非法文件名：${fname}` }
        }
        const content = String((f && f.content) ?? '')
        totalLen += content.length
        if (totalLen > 500_000) return { ok: false, stage: 'validate', error: '工程代码总长度超限' }
        const fullPath = join(workDir, fname)
        writeFileSync(fullPath, content, 'utf8')
        if (/\.(cpp|cc|cxx)$/i.test(fname)) compileSources.push(fullPath)
      }
      if (!compileSources.length) {
        return { ok: false, stage: 'validate', error: '工程中缺少可编译的 .cpp 源文件' }
      }
      const editableContent = payload.files.filter(f => !f.readonly).map(f => String(f.content || '').trim()).join('')
      if (!editableContent) {
        return { ok: false, verdict: 'CE', stage: 'compile', compilerOutput: '作答文件为空，请先编写 C++ 代码后再测试运行或提交。', results: [] }
      }
    } else {
      // Legacy single code + optional harness fallback
      const code = String(payload.code || '')
      if (!code.trim()) return { ok: false, verdict: 'CE', stage: 'compile', compilerOutput: '代码不能为空', results: [] }
      if (code.length > 200_000) return { ok: false, stage: 'validate', error: '代码长度超限' }
      const harness = typeof payload.harness === 'string' && payload.harness.includes('/*__USER_CODE__*/')
        ? payload.harness
        : null
      const source = harness ? harness.replace('/*__USER_CODE__*/', code) : code
      const srcPath = join(workDir, 'main.cpp')
      writeFileSync(srcPath, source, 'utf8')
      compileSources.push(srcPath)
    }

    const compileArgs = ['-std=c++17', '-O2', '-Wall', '-Wextra', '-Wno-unused-parameter', '-I', workDir]
    if (existsSync(CPP_SHIM_DIR) && /clang\+\+/i.test(compiler)) compileArgs.push('-I', CPP_SHIM_DIR)
    compileArgs.push(...compileSources, '-o', binPath)

    const cleanWorkDir = (text) => String(text || '')
      .replaceAll(workDir + sep, '')
      .replaceAll(workDir + '/', '')
      .replaceAll(workDir, '')

    const comp = await execProcess(compiler, compileArgs, { timeout: 14000, maxBuffer: 512 * 1024, cwd: workDir })
    if (!comp.ok) {
      const cleanErr = cleanWorkDir(comp.stderr || comp.stdout || 'Compile Error')
      return {
        ok: false,
        verdict: 'CE',
        stage: 'compile',
        compileMs: comp.elapsedMs,
        compilerOutput: cleanErr.trim(),
        results: [],
      }
    }

    const customInput = typeof payload.customInput === 'string' ? payload.customInput : null
    if (customInput !== null) {
      const run = await execProcess(binPath, [], { input: customInput, timeout: 2500, cwd: workDir })
      return {
        ok: run.ok,
        verdict: run.timedOut ? 'TLE' : (run.ok ? 'RUN_OK' : 'RE'),
        stage: 'custom',
        compileMs: comp.elapsedMs,
        compilerWarnings: cleanWorkDir(comp.stderr).trim(),
        customResult: {
          input: customInput,
          stdout: run.stdout,
          stderr: run.stderr,
          elapsedMs: run.elapsedMs,
          timedOut: run.timedOut,
          exitCode: run.code,
        },
      }
    }

    const cases = Array.isArray(payload.testCases) && payload.testCases.length
      ? payload.testCases
      : [{ name: '默认运行', input: '', expectedOutput: null }]

    const results = []
    let passed = 0
    let maxRunMs = 0

    for (let i = 0; i < cases.length; i++) {
      const tc = cases[i]
      const run = await execProcess(binPath, [], { input: tc.input ?? '', timeout: 2500, cwd: workDir })
      maxRunMs = Math.max(maxRunMs, run.elapsedMs)
      const hasExpected = tc.expectedOutput !== undefined && tc.expectedOutput !== null
      let status = 'AC'
      if (run.timedOut) status = 'TLE'
      else if (!run.ok) status = 'RE'
      else if (hasExpected && normalizeOutput(run.stdout) !== normalizeOutput(tc.expectedOutput)) status = 'WA'

      if (status === 'AC') passed++
      results.push({
        name: tc.name || `Case ${i + 1}`,
        status,
        passed: status === 'AC',
        input: String(tc.input ?? ''),
        expectedOutput: hasExpected ? String(tc.expectedOutput) : null,
        actualOutput: run.stdout,
        stderr: run.stderr,
        elapsedMs: run.elapsedMs,
      })
    }

    const allPassed = passed === results.length
    const firstFail = results.find(r => !r.passed)
    return {
      ok: allPassed,
      verdict: allPassed ? 'AC' : (firstFail ? firstFail.status : 'WA'),
      stage: 'judge',
      passed,
      total: results.length,
      compileMs: comp.elapsedMs,
      maxRunMs,
      compilerWarnings: cleanWorkDir(comp.stderr).trim(),
      results,
    }
  } finally {
    try { rmSync(workDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

function upsertMistakesForSingleCourse(rootDir, slug, items, payload) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Invalid courseSlug')
  const cDir = join(rootDir, 'courses', slug)
  if (!existsSync(cDir)) throw new Error(`Course directory not found: ${slug}`)

  const meta = readCourseMeta(rootDir, slug)
  const mistakesPath = join(cDir, 'mistakes.md')
  const cheatsheetPath = join(cDir, 'cheatsheet.md')
  let md = safeReadText(mistakesPath) || `# ${meta.label} · 错题本\n\n## 错题统计\n\n- 🔴 待重做：0\n- 🟡 待复测：0\n- 🟢 已斩杀：0\n\n---\n\n## 错题明细\n`
  const existingNums = Array.from(md.matchAll(/\[M-(\d+)\]/g)).map(m => Number(m[1]))
  let nextNum = existingNums.length ? Math.max(...existingNums) + 1 : 1
  const today = new Date().toISOString().slice(0, 10)

  const newBlocks = []
  const newTraps = []
  let addedCount = 0
  let updatedCount = 0

  const badgeForStatus = (st) => st === 'mastered' ? '🟢 已斩杀' : (st === 'rescued' ? '🟡 待复测' : '🔴 待重做')
  const escapeRe = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  for (const item of items) {
    if (!item) continue
    const quizTag = String(item.quizId || payload.quizId || payload.quizTitle || 'quiz').replace(/-->/g, '').trim()
    const itemTag = String(item.id || item.topic || '').replace(/-->/g, '').trim()
    const fp = String(item.fingerprint || `${quizTag}::${itemTag}`).replace(/-->/g, '').trim()
    const statusBadge = badgeForStatus(item.status)
    const tag = item.gaveUp ? '思路断层' : (item.missedSteps?.length ? '步骤失分' : '概念/实现失误')
    const wrongPoint = `${item.gaveUp ? '直接点了「不会」' : (item.userAnswer || '答错')}${item.missedSteps?.length ? '；失分步骤：' + item.missedSteps.join('；') : ''}`

    // Check if an entry with this fingerprint already exists in mistakes.md (smart dedup & status upgrade!)
    const fpMarker = `<!-- omf-key: ${fp} -->`
    const fpRe = new RegExp(`(### \\[M-\\d+\\] )(?:🔴 待重做|🟡 待复测|🟢 已斩杀)([\\s\\S]*?${escapeRe(fpMarker)})`)
    if (fp && fpRe.test(md)) {
      const nextMd = md.replace(fpRe, (_full, prefix, rest) => {
        const updatedRest = rest.replace(/- \*\*我的错点\*\*：[^\n]*/, `- **我的错点**：${wrongPoint}`)
        return `${prefix}${statusBadge}${updatedRest}`
      })
      if (nextMd !== md) {
        md = nextMd
        updatedCount++
      }
      if (item.trapRule) newTraps.push(`- ❌ **${item.topic || item.id}** → ✅ ${item.trapRule}`)
      continue
    }

    // Legacy fallback dedup: match identical topic + quizTitle if entry predates omf-key
    const topicClean = String(item.topic || item.id || '').trim()
    const legacyRe = topicClean ? new RegExp(`(### \\[M-\\d+\\] )(?:🔴 待重做|🟡 待复测|🟢 已斩杀)( \\| ${escapeRe(topicClean)}（[^\\n]*\\n[\\s\\S]*?- \\*\\*来源\\*\\*：${escapeRe(payload.quizTitle || 'DSH 刷题')})`) : null
    if (legacyRe && legacyRe.test(md)) {
      const nextMd = md.replace(legacyRe, `$1${statusBadge}$2`)
      if (nextMd !== md) {
        md = nextMd
        updatedCount++
      }
      continue
    }

    const idStr = String(nextNum++).padStart(3, '0')
    const block = [
      `### [M-${idStr}] ${statusBadge} | ${topicClean || idStr}（${item.priority || 'P0'}）`,
      fpMarker,
      `- **错因标签**：\`${tag}\``,
      `- **来源**：${payload.quizTitle || 'DSH 刷题'} / ${today}`,
      `- **题干精简**：${String(item.prompt || '').replace(/\s+/g, ' ').slice(0, 180)}`,
      `- **我的错点**：${wrongPoint}`,
      `- **核心解法**：${String(item.solution || item.answer || '').replace(/\s+/g, ' ').slice(0, 260)}`,
      `- **一句话防坑法则**：${item.trapRule || '考前重点复盘本题母题思路。'}`,
      '',
    ].join('\n')
    newBlocks.push(block)
    addedCount++
    if (item.trapRule) newTraps.push(`- ❌ **${topicClean || idStr}** → ✅ ${item.trapRule}`)
  }

  if (newBlocks.length > 0 || updatedCount > 0) {
    md = md.replace(/\*\(刷题答错[^)]*\)\*/g, '').trimEnd()
    if (newBlocks.length > 0) md += '\n\n' + newBlocks.join('\n')
    else md += '\n'
    const counts = parseMistakeCounts(md)
    md = md
      .replace(/- 🔴 待重做：\d+/, `- 🔴 待重做：${counts.red}`)
      .replace(/- 🟡 待复测：\d+/, `- 🟡 待复测：${counts.yellow}`)
      .replace(/- 🟢 已斩杀：\d+/, `- 🟢 已斩杀：${counts.green}`)
    writeFileSync(mistakesPath, md, 'utf8')
  }

  if (newTraps.length > 0 && existsSync(cheatsheetPath)) {
    let cs = safeReadText(cheatsheetPath)
    const toAdd = newTraps.filter(line => !cs.includes(line))
    if (toAdd.length > 0) {
      if (cs.includes('*(待积累)*')) cs = cs.replace('*(待积累)*', toAdd.join('\n'))
      else cs = cs.trimEnd() + '\n' + toAdd.join('\n') + '\n'
      writeFileSync(cheatsheetPath, cs, 'utf8')
    }
  }

  return { slug, label: meta.label, short: meta.short, addedCount, updatedCount }
}

function appendMistakesToCourse(rootDir, payload) {
  const defaultSlug = String(payload.courseSlug || '').trim().toLowerCase()
  const missedItems = Array.isArray(payload.missed) ? payload.missed : []

  // Group missed items by each question's own courseSlug (supports mixed multi-course packs!)
  const grouped = new Map()
  for (const item of missedItems) {
    if (!item) continue
    const cand = String(item.courseSlug || defaultSlug).trim().toLowerCase()
    const resolved = (/^[a-z0-9-]+$/.test(cand) && existsSync(join(rootDir, 'courses', cand))) ? cand : defaultSlug
    if (!/^[a-z0-9-]+$/.test(resolved) || !existsSync(join(rootDir, 'courses', resolved))) continue
    if (!grouped.has(resolved)) grouped.set(resolved, [])
    grouped.get(resolved).push(item)
  }

  let totalAdded = 0
  let totalUpdated = 0
  const routedCourses = []
  for (const [cSlug, items] of grouped.entries()) {
    const r = upsertMistakesForSingleCourse(rootDir, cSlug, items, payload)
    totalAdded += r.addedCount
    totalUpdated += r.updatedCount
    routedCourses.push(r)
  }

  const dashboardPath = join(rootDir, 'dashboard.md')
  if (payload.recordDashboard !== false && existsSync(dashboardPath)) {
    const today = new Date().toISOString().slice(0, 10)
    let db = safeReadText(dashboardPath)
    const courseName = payload.course || (defaultSlug ? readCourseMeta(rootDir, defaultSlug).label : '综合')
    const entry = `- \`${today}\` **${courseName}** · ${payload.quizTitle || '刷题'}：得分 **${payload.earned ?? 0}/${payload.total ?? 0}**（错题新增 ${totalAdded} / 更新 ${totalUpdated}，用时 ${payload.elapsedText || '—'}）`
    if (db.includes('*(暂无记录，完成首次刷题或模考后自动追加)*')) {
      db = db.replace('*(暂无记录，完成首次刷题或模考后自动追加)*', entry)
    } else {
      db = db.trimEnd() + '\n' + entry + '\n'
    }
    writeFileSync(dashboardPath, db, 'utf8')
  }

  return { ok: true, addedCount: totalAdded, updatedCount: totalUpdated, routedCourses }
}

function createCourseScaffold(rootDir, input) {
  const opts = typeof input === 'string' ? { slug: input, label: arguments[2] || input } : (input || {})
  const slug = String(opts.slug || '').trim().toLowerCase()
  const label = String(opts.label || slug).trim()
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('课程目录名仅支持小写字母、数字和短横线（如 os、net）')
  if (!label) throw new Error('请输入课程名称')
  const cDir = join(rootDir, 'courses', slug)
  if (existsSync(cDir)) throw new Error(`课程 ${slug} 已存在`)

  const supportsCpp = Boolean(opts.supportsCpp)
  const short = String(opts.short || label.slice(0, 4)).trim().slice(0, 8) || slug.slice(0, 4)
  const examFormat = String(opts.examFormat || (supportsCpp ? '理论卷面 + 实验上机 (C++17)' : '卷面考试')).trim()
  const examDate = typeof opts.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(opts.examDate.trim()) ? opts.examDate.trim() : ''

  mkdirSync(join(cDir, 'materials'), { recursive: true })
  mkdirSync(join(cDir, 'mocks'), { recursive: true })
  writeFileSync(join(cDir, 'course.json'), JSON.stringify({
    slug,
    label,
    short,
    examFormat,
    supportsCpp,
    examDate,
    createdAt: Date.now(),
  }, null, 2) + '\n', 'utf8')
  writeFileSync(join(cDir, 'materials', '.gitkeep'), '# 把本课程的课件/作业/真题放入此目录\n', 'utf8')
  writeFileSync(join(cDir, 'mocks', '.gitkeep'), '# 本课程生成的刷题 JSON / 模拟卷存放于此\n', 'utf8')
  writeFileSync(join(cDir, 'syllabus.md'), `# ${label} · 考点图谱\n\n- **考试形态**：${examFormat}\n- **考试日期**：${examDate || '待填写'}\n\n> 将课件直接拖入窗口或放入 \`materials/\` 后点击「AI 导入课件建图」自动生成 P0/P1/P2 考点表。\n`, 'utf8')
  writeFileSync(join(cDir, 'mistakes.md'), `# ${label} · 错题本\n\n## 错题统计\n\n- 🔴 待重做：0\n- 🟡 待复测：0\n- 🟢 已斩杀：0\n\n---\n\n## 错题明细\n\n*(刷题答错后自动写入)*\n`, 'utf8')
  writeFileSync(join(cDir, 'cheatsheet.md'), `# ${label} · 考前急救小抄\n\n## 1. 必背核心公式与速查表\n*(待生成)*\n\n## 2. 高频大题标准 SOP\n*(待生成)*\n\n## 3. 我的专属排雷清单（来自错题本）\n*(待积累)*\n\n## 4. 考前易混十连击\n*(待生成)*\n`, 'utf8')
  return { ok: true, slug, label, short, examFormat, supportsCpp, examDate }
}

function updateCourseMeta(rootDir, opts) {
  const slug = String((opts && opts.slug) || '').trim().toLowerCase()
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('无效的课程标识')
  const cDir = join(rootDir, 'courses', slug)
  if (!existsSync(cDir)) throw new Error(`课程 ${slug} 不存在`)
  const prev = readCourseMeta(rootDir, slug)
  const label = String((opts && opts.label != null ? opts.label : prev.label) || prev.label).trim()
  if (!label) throw new Error('课程名称不能为空')
  const short = String((opts && opts.short != null ? opts.short : prev.short) || label.slice(0, 4)).trim().slice(0, 8)
  const supportsCpp = opts && typeof opts.supportsCpp === 'boolean' ? opts.supportsCpp : prev.supportsCpp
  const examFormat = String((opts && opts.examFormat) || (supportsCpp ? '理论卷面 + 实验上机 (C++17)' : '卷面考试')).trim()
  const examDate = opts && typeof opts.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(opts.examDate.trim())
    ? opts.examDate.trim()
    : (opts && opts.examDate === '' ? '' : prev.examDate)
  const nextMeta = {
    slug,
    label,
    short,
    examFormat,
    supportsCpp,
    examDate,
    createdAt: prev.createdAt || Date.now(),
  }
  writeFileSync(join(cDir, 'course.json'), JSON.stringify(nextMeta, null, 2) + '\n', 'utf8')
  return { ok: true, ...nextMeta }
}

function deleteCourseDir(rootDir, slug) {
  const clean = String(slug || '').trim().toLowerCase()
  if (!/^[a-z0-9-]+$/.test(clean)) throw new Error('无效的课程标识')
  if (BUILTIN_COURSE_ORDER.includes(clean)) throw new Error('预置的四门核心课程不支持删除（可点击编辑修改名称、考试形态或倒计时）')
  const cDir = resolve(rootDir, 'courses', clean)
  const coursesRoot = resolve(rootDir, 'courses')
  if (!cDir.startsWith(coursesRoot + sep) || !existsSync(cDir)) throw new Error(`课程 ${clean} 不存在`)
  rmSync(cDir, { recursive: true, force: true })
  return { ok: true, slug: clean }
}

let cachedKatexCss = null
let cachedKatexJs = null

function getOfflineKatex(rootDir) {
  if (cachedKatexCss && cachedKatexJs) return { css: cachedKatexCss, js: cachedKatexJs }
  const vendorDir = join(rootDir, '.agents', 'skills', 'oh-my-finals', 'vendor', 'katex')
  const cssPath = join(vendorDir, 'katex.min.css')
  const jsPath = join(vendorDir, 'katex.min.js')
  const fontsDir = join(vendorDir, 'fonts')
  if (!existsSync(cssPath) || !existsSync(jsPath)) return { css: '', js: '' }

  let css = readFileSync(cssPath, 'utf8')
  css = css.replace(/src:url\(fonts\/[^;]+/g, (block) => {
    const m = block.match(/url\(fonts\/([^)]+\.woff2)\)/)
    if (!m) return block
    const fp = join(fontsDir, m[1])
    if (!existsSync(fp)) return block
    const b64 = readFileSync(fp).toString('base64')
    return `src:url("data:font/woff2;base64,${b64}") format("woff2")`
  })
  cachedKatexCss = css
  cachedKatexJs = readFileSync(jsPath, 'utf8')
  return { css: cachedKatexCss, js: cachedKatexJs }
}

async function publishQuizToCourse(wsRoot, { courseSlug, slug, quiz, verifyCpp = true }) {
  const cleanCourse = String(courseSlug || '').trim().toLowerCase()
  const cleanSlug = String(slug || '').trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || ('drill-' + Date.now().toString(36))
  if (!/^[a-z0-9-]+$/.test(cleanCourse)) throw new Error('无效的 courseSlug（仅允许小写字母、数字和短横线）')
  if (!quiz || typeof quiz !== 'object' || !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
    throw new Error('quiz.questions 必须为非空数组')
  }

  const meta = readCourseMeta(wsRoot, cleanCourse)
  if (!meta.supportsCpp) {
    const illegal = quiz.questions.find(q => q && (q.type === 'code' || q.examTrack === 'lab'))
    if (illegal) {
      throw new Error(`课程「${meta.label} (${cleanCourse})」为纯卷面考试，严禁包含上机代码题（违规题号：${illegal.id || '未知'}）。请改为 single / multi / fill / step 卷面题型。`)
    }
  }

  const normalizedQuiz = {
    id: quiz.id || `${cleanCourse}-${cleanSlug}`,
    course: quiz.course || meta.label,
    courseSlug: cleanCourse,
    title: quiz.title || `${meta.short} · ${cleanSlug}`,
    mode: ['drill', 'quiz', 'mock'].includes(quiz.mode) ? quiz.mode : 'drill',
    timeLimitMinutes: Number(quiz.timeLimitMinutes) || 25,
    cheatsheet: Array.isArray(quiz.cheatsheet) ? quiz.cheatsheet : [],
    questions: quiz.questions,
  }

  // Self-verify C++17 reference solutions on DSA lab questions before publishing
  if (verifyCpp && findCppCompiler()) {
    for (const q of normalizedQuiz.questions) {
      if (!q || q.type !== 'code' || !q.referenceCode || !Array.isArray(q.testCases) || !q.testCases.length) continue
      const judgePayload = Array.isArray(q.files) && q.files.length
        ? {
            files: q.files.map(f => f.readonly ? f : { ...f, content: q.referenceCode }),
            testCases: q.testCases,
          }
        : { code: q.referenceCode, harness: q.harness || undefined, testCases: q.testCases }
      const jres = await runCppJudge(judgePayload)
      if (!jres.ok || jres.verdict !== 'AC') {
        return {
          ok: false,
          error: `C++17 题 ${q.id || ''} 的 referenceCode 未通过本机评测（${jres.verdict || 'ERR'}），请修复后再发布`,
          questionId: q.id || null,
          judgeResult: {
            verdict: jres.verdict,
            compilerOutput: jres.compilerOutput,
            failedCase: (jres.results || []).find(r => !r.passed) || null,
          },
        }
      }
    }
  }

  const mocksDir = join(wsRoot, 'courses', cleanCourse, 'mocks')
  mkdirSync(mocksDir, { recursive: true })
  const outName = cleanSlug.endsWith('.json') ? cleanSlug : `${cleanSlug}.json`
  const outPath = join(mocksDir, outName)
  writeFileSync(outPath, JSON.stringify(normalizedQuiz, null, 2) + '\n', 'utf8')
  const relFile = `courses/${cleanCourse}/mocks/${outName}`
  broadcastWorkspaceEvent('quiz-published', {
    courseSlug: cleanCourse,
    quizFile: relFile,
    title: normalizedQuiz.title,
    questionCount: normalizedQuiz.questions.length,
  })
  return {
    ok: true,
    courseSlug: cleanCourse,
    quizFile: relFile,
    title: normalizedQuiz.title,
    questionCount: normalizedQuiz.questions.length,
    totalPoints: normalizedQuiz.questions.reduce((s, q) => s + (Number(q.points) || 0), 0),
  }
}

function saveUploadedMaterial(wsRoot, { courseSlug, fileName, base64 }) {
  const cleanCourse = String(courseSlug || '').trim().toLowerCase()
  if (!/^[a-z0-9-]+$/.test(cleanCourse)) throw new Error('无效的课程目录名')
  const rawName = String(fileName || '').replace(/\\/g, '/').split('/').pop() || ''
  const safeName = rawName.replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/^\.+/, '').trim()
  if (!safeName || safeName.length > 180) throw new Error('非法文件名')
  const allowedExt = new Set(['.pdf', '.pptx', '.ppt', '.docx', '.doc', '.md', '.txt', '.png', '.jpg', '.jpeg', '.webp', '.json', '.csv'])
  const ext = extname(safeName).toLowerCase()
  if (!allowedExt.has(ext)) {
    throw new Error(`暂不支持该课件格式（${ext || '无扩展名'}），支持 PDF / PPTX / DOCX / MD / TXT / 图片`)
  }
  const cleanB64 = String(base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '')
  if (!cleanB64) throw new Error('文件内容为空')
  const buf = Buffer.from(cleanB64, 'base64')
  if (buf.length > 30 * 1024 * 1024) throw new Error('单个课件体积不能超过 30MB')
  const matDir = join(wsRoot, 'courses', cleanCourse, 'materials')
  mkdirSync(matDir, { recursive: true })
  const dest = join(matDir, safeName)
  writeFileSync(dest, buf)
  const relPath = `courses/${cleanCourse}/materials/${safeName}`
  broadcastWorkspaceEvent('material-uploaded', { courseSlug: cleanCourse, fileName: safeName, relPath })
  return { ok: true, courseSlug: cleanCourse, fileName: safeName, relPath, sizeBytes: buf.length }
}

const ALLOWED_MATERIAL_EXTS = new Set(['.pdf', '.pptx', '.ppt', '.docx', '.doc', '.md', '.txt', '.png', '.jpg', '.jpeg', '.webp', '.json', '.csv'])

function importLocalMaterialFile(wsRoot, { courseSlug, sourcePath }) {
  const cleanCourse = String(courseSlug || 'coa').trim().toLowerCase()
  if (!/^[a-z0-9-]+$/.test(cleanCourse)) throw new Error('无效的课程目录名')
  const absSrc = resolve(String(sourcePath || '').trim())
  if (!absSrc || !existsSync(absSrc)) throw new Error('未找到本地源文件')
  const st = statSync(absSrc)
  if (!st.isFile()) throw new Error('只能导入文件，暂不支持直接导入整个文件夹')
  if (st.size > 50 * 1024 * 1024) throw new Error('单个课件体积不能超过 50MB')
  const rawName = absSrc.replace(/\\/g, '/').split('/').pop() || ''
  const safeName = rawName.replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/^\.+/, '').trim()
  const ext = extname(safeName).toLowerCase()
  if (!ALLOWED_MATERIAL_EXTS.has(ext)) {
    throw new Error(`暂不支持该文件格式（${ext || '无扩展名'}），支持 PDF / PPTX / DOCX / MD / TXT / 图片`)
  }
  const matDir = join(wsRoot, 'courses', cleanCourse, 'materials')
  mkdirSync(matDir, { recursive: true })
  const dest = join(matDir, safeName)
  if (resolve(dest) !== absSrc) {
    copyFileSync(absSrc, dest)
  }
  const meta = readCourseMeta(wsRoot, cleanCourse)
  const relPath = `courses/${cleanCourse}/materials/${safeName}`
  broadcastWorkspaceEvent('material-uploaded', { courseSlug: cleanCourse, fileName: safeName, relPath })
  return { ok: true, courseSlug: cleanCourse, courseLabel: meta.label, courseShort: meta.short, fileName: safeName, relPath, sizeBytes: st.size }
}

function recordQuickSnippetMistake(wsRoot, { courseSlug, text, title }) {
  const cleanCourse = String(courseSlug || 'coa').trim().toLowerCase()
  if (!/^[a-z0-9-]+$/.test(cleanCourse)) throw new Error('无效的课程目录名')
  const snippet = String(text || '').trim()
  if (!snippet) throw new Error('摘录内容为空')
  const meta = readCourseMeta(wsRoot, cleanCourse)
  const firstLine = snippet.split(/\r?\n/).map(s => s.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) || '对话摘录要点'
  const topic = String(title || firstLine).slice(0, 42)
  const hash = createHash('sha1').update(cleanCourse + '|' + snippet.slice(0, 400)).digest('hex').slice(0, 10)
  const out = appendMistakesToCourse(wsRoot, {
    courseSlug: cleanCourse,
    course: meta.label,
    quizId: 'chat-clip',
    quizTitle: 'DeepSeek 主对话划词摘录',
    recordDashboard: false,
    missed: [{
      id: 'CLIP-' + hash.slice(0, 4).toUpperCase(),
      quizId: 'chat-clip',
      fingerprint: 'clip::' + hash,
      courseSlug: cleanCourse,
      topic,
      priority: 'P0',
      status: 'wrong',
      prompt: snippet.slice(0, 900),
      solution: snippet.length > 900 ? snippet.slice(0, 1200) : '',
      trapRule: '来自 DeepSeek 主对话划词收藏，建议刷题前复测巩固',
    }],
  })
  broadcastWorkspaceEvent('mistakes-updated', { courseSlug: cleanCourse, addedCount: out.addedCount, updatedCount: out.updatedCount })
  return { ...out, courseSlug: cleanCourse, courseLabel: meta.label, courseShort: meta.short, topic }
}

function updateCourseDocument(wsRoot, { courseSlug, docKind, content }) {
  const cleanCourse = String(courseSlug || '').trim().toLowerCase()
  if (!/^[a-z0-9-]+$/.test(cleanCourse)) throw new Error('无效的课程目录名')
  const kind = String(docKind || '').trim().toLowerCase()
  const fileName = kind === 'cheatsheet' ? 'cheatsheet.md' : (kind === 'syllabus' ? 'syllabus.md' : '')
  if (!fileName) throw new Error('docKind 必须为 cheatsheet 或 syllabus')
  const body = String(content || '').trim()
  if (!body) throw new Error('文档内容不能为空')
  const courseDir = join(wsRoot, 'courses', cleanCourse)
  mkdirSync(courseDir, { recursive: true })
  const dest = join(courseDir, fileName)
  writeFileSync(dest, body + '\n', 'utf8')
  const meta = readCourseMeta(wsRoot, cleanCourse)
  const relPath = `courses/${cleanCourse}/${fileName}`
  broadcastWorkspaceEvent('doc-updated', { courseSlug: cleanCourse, docKind: kind, relPath })
  return { ok: true, courseSlug: cleanCourse, courseLabel: meta.label, courseShort: meta.short, docKind: kind, relPath, charCount: body.length }
}

function formatFinalsSlashStatus(wsRoot) {
  const st = loadWorkspaceState(wsRoot)
  const rows = st.courses.map((c) => {
    const cd = c.daysUntilExam != null
      ? (c.daysUntilExam > 0 ? `${c.daysUntilExam}天` : (c.daysUntilExam === 0 ? '今天' : '已考'))
      : '-'
    return `| **${c.short}** (\`${c.slug}\`) | ${c.examFormat} | ${cd} | ${c.materials.length} | ${c.quizzes.length} | ${(c.mistakeCounts && c.mistakeCounts.pending) || 0} |`
  })
  return [
    '### 刷题工作台总览 (`oh-my-finals`)',
    '',
    '| 课程 | 考试形态 | 距考 | 课件 | 题集 | 待复测错题 |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
    ...rows,
    '',
    `- **本机 C++17 评测**：${st.cppAvailable ? `已就绪 (\`${st.cppCompiler}\`)` : '未检测到编译器'}`,
    `- **工作区目录**：\`${st.workspaceRoot}\``,
    '- **快捷入口**：`⌘⇧F` 打开刷题 · `⌘⇧U` 直达无题模式（平板自带题） · `⌘⇧L` 页内 AI 助教',
    '- **斜杠子命令**：`/finals mistakes [course]` 错题汇总 · `/finals drill <course> [考点]` 定向出题 · `/finals cheatsheet <course>` 刷新小抄',
  ].join('\n')
}

function formatFinalsSlashMistakes(wsRoot, courseFilter) {
  const st = loadWorkspaceState(wsRoot)
  const list = courseFilter ? st.courses.filter(c => c.slug === courseFilter) : st.courses
  const blocks = []
  for (const c of list) {
    const pending = (c.mistakeCounts && c.mistakeCounts.pending) || 0
    if (pending > 0 || (c.mistakes && c.mistakes.trim().length > 60)) {
      const preview = String(c.mistakes || '').trim().split('\n').slice(0, 18).join('\n')
      blocks.push(`#### ${c.label} (\`${c.slug}\` · 待复测 ${pending})\n${preview || '（暂无错题记录）'}`)
    }
  }
  if (!blocks.length) return '当前四门课程暂无待复测错题记录，可以按 `⌘⇧F` / `Ctrl+Shift+F` 进入「刷题」工作台开始刷题！'
  return blocks.join('\n\n')
}

export function apply(ctx) {
  const rootDir = getWorkspaceRoot()
  castManager.rootDir = rootDir

  ctx.on('dispose', () => {
    nativeCapture.dispose()
    castManager.dispose()
    for (const res of Array.from(workspaceSseClients)) {
      try { res.end() } catch {}
    }
    workspaceSseClients.clear()
  })

  ctx.inject(['systemPrompt'], (spCtx) => {
    spCtx.systemPrompt.section({
      name: 'oh-my-finals',
      order: 210,
      text: () => buildFinalsSystemPrompt(getWorkspaceRoot()),
      retirement: 'The oh-my-finals exam review instructions no longer apply.',
    })
  })

  // Native DeepSeek Harness Agent Tools (live push straight into 刷题 UI + custom ToolView cards!)
  ctx.inject(['tools'], (tCtx) => {
    if (!tCtx.tools || typeof tCtx.tools.register !== 'function') return
    try {
      tCtx.tools.register({
        name: 'finals_get_status',
        host: 'independent',
        description: 'Read live oh-my-finals study workspace status: all built-in & custom courses, exam countdowns, exam format boundaries (paper vs C++17 lab), imported materials, quizzes, and pending mistakes count.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            courseSlug: { type: 'string', description: 'Optional course slug filter (e.g. coa, discrete-math, dsa, prob-stat, or custom).' },
          },
        },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
        },
        isConcurrencySafe: () => true,
        presentCall: (args) => ({
          card: 'generic',
          kind: 'read',
          title: args && args.courseSlug ? `读取刷题进度 (${args.courseSlug})` : '读取期末复习进度',
        }),
        async execute(args) {
          const wsRoot = getWorkspaceRoot()
          const st = loadWorkspaceState(wsRoot)
          const slug = args && args.courseSlug ? String(args.courseSlug).trim().toLowerCase() : ''
          const courses = (slug ? st.courses.filter(c => c.slug === slug) : st.courses).map(c => ({
            slug: c.slug,
            label: c.label,
            short: c.short,
            examFormat: c.examFormat,
            supportsCpp: c.supportsCpp,
            examDate: c.examDate || null,
            daysUntilExam: c.daysUntilExam,
            materialFiles: c.materials.map(m => m.relPath),
            quizzes: c.quizzes.map(q => ({ file: q.file, title: q.title, mode: q.mode, questionCount: q.questionCount })),
            mistakeCounts: c.mistakeCounts,
          }))
          return {
            workspaceRoot: st.workspaceRoot,
            cppAvailable: st.cppAvailable,
            totalPendingMistakes: st.totalPendingMistakes,
            courses,
          }
        },
      })

      tCtx.tools.register({
        name: 'finals_publish_quiz',
        host: 'independent',
        description: 'Publish a structured oh-my-finals quiz JSON into courses/<courseSlug>/mocks/<slug>.json, validate exam-track boundaries (blocks C++ code questions on paper-only courses coa/discrete-math/prob-stat), self-test C++17 referenceCode on DSA lab problems, and live-push to the 刷题 workbench UI.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['courseSlug', 'slug', 'quiz'],
          properties: {
            courseSlug: { type: 'string', description: 'Target course slug (coa, discrete-math, dsa, prob-stat, or custom).' },
            slug: { type: 'string', description: 'Short kebab-case filename slug without extension, e.g. cache-p0-drill.' },
            verifyCpp: { type: 'boolean', description: 'Compile and verify C++17 referenceCode against testCases before publishing (default true).' },
            quiz: { type: 'object', additionalProperties: true, description: 'Full oh-my-finals quiz JSON object containing title, mode, cheatsheet, and questions.' },
          },
        },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
        },
        isConcurrencySafe: () => false,
        presentCall: (args) => ({
          card: 'generic',
          kind: 'write',
          title: `发布题集到刷题舱：${(args && args.quiz && args.quiz.title) || (args && args.slug) || 'quiz'}`,
        }),
        async execute(args) {
          return publishQuizToCourse(getWorkspaceRoot(), args || {})
        },
      })

      tCtx.tools.register({
        name: 'finals_record_mistake',
        host: 'independent',
        description: 'Record one or more wrong questions / 20s rescue cards into a course mistakes.md & cheatsheet.md and live-update the 刷题 workbench UI.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['courseSlug', 'missed'],
          properties: {
            courseSlug: { type: 'string', description: 'Target course slug (coa, discrete-math, dsa, prob-stat).' },
            quizTitle: { type: 'string', description: 'Source quiz or session title.' },
            earned: { type: 'number', description: 'Optional earned score.' },
            total: { type: 'number', description: 'Optional total score.' },
            missed: {
              type: 'array',
              items: { type: 'object', additionalProperties: true },
              description: 'Array of missed question objects ({ id, topic, priority, prompt, answer, solution, trapRule, userAnswer, missedSteps }).',
            },
          },
        },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
        },
        isConcurrencySafe: () => false,
        presentCall: (args) => ({
          card: 'generic',
          kind: 'write',
          title: `记入错题本 (${(args && args.courseSlug) || ''})`,
        }),
        async execute(args) {
          const wsRoot = getWorkspaceRoot()
          const slug = String((args && args.courseSlug) || '').trim().toLowerCase()
          const meta = readCourseMeta(wsRoot, slug)
          const out = appendMistakesToCourse(wsRoot, {
            courseSlug: slug,
            course: meta.label,
            quizTitle: (args && args.quizTitle) || 'AI 刷题复盘',
            earned: Number(args && args.earned) || 0,
            total: Number(args && args.total) || 0,
            elapsedText: '--:--',
            missed: Array.isArray(args && args.missed) ? args.missed : [],
          })
          broadcastWorkspaceEvent('mistakes-updated', { courseSlug: slug, addedCount: out.addedCount, updatedCount: out.updatedCount })
          return { ...out, courseSlug: slug, courseLabel: meta.label, courseShort: meta.short }
        },
      })

      tCtx.tools.register({
        name: 'finals_update_doc',
        host: 'independent',
        description: 'Write or refresh a course cheatsheet.md ("cheatsheet") or syllabus.md ("syllabus") in oh-my-finals and live-reload the 刷题 workbench UI.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['courseSlug', 'docKind', 'content'],
          properties: {
            courseSlug: { type: 'string', description: 'Target course slug (e.g. coa, discrete-math, dsa, prob-stat, or custom).' },
            docKind: { type: 'string', enum: ['cheatsheet', 'syllabus'], description: 'Target document: cheatsheet (考前急救小抄) or syllabus (考点图谱).' },
            content: { type: 'string', description: 'Full Markdown + LaTeX document content.' },
          },
        },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
        },
        isConcurrencySafe: () => false,
        presentCall: (args) => ({
          card: 'generic',
          kind: 'write',
          title: (args && args.docKind === 'syllabus' ? '更新考点图谱' : '更新考前急救小抄') + ` (${(args && args.courseSlug) || ''})`,
        }),
        async execute(args) {
          return updateCourseDocument(getWorkspaceRoot(), args || {})
        },
      })
    } catch { /* ignore if host tools schema differs */ }
  })

  // Native DeepSeek Harness `/finals` Slash Command
  ctx.inject(['commands'], (cCtx) => {
    if (!cCtx.commands || typeof cCtx.commands.register !== 'function') return
    try {
      cCtx.commands.register({
        name: 'finals',
        description: '查看 oh-my-finals 复习进度、考试倒计时、错题汇总或定向出题指引',
        input: { hint: '[status | mistakes [course] | drill <course> [考点] | cheatsheet <course>]' },
        handler: (invocation) => {
          const wsRoot = getWorkspaceRoot()
          const raw = String((invocation && (invocation.input ?? invocation.rawInput ?? invocation.args)) || '').trim()
          const parts = raw ? raw.split(/\s+/) : []
          const sub = (parts[0] || 'status').toLowerCase()
          if (sub === 'status' || sub === '') {
            return { kind: 'success', text: formatFinalsSlashStatus(wsRoot) }
          }
          if (sub === 'mistakes' || sub === 'wrong') {
            return { kind: 'success', text: formatFinalsSlashMistakes(wsRoot, (parts[1] || '').toLowerCase()) }
          }
          if (sub === 'drill') {
            const cSlug = (parts[1] || 'coa').toLowerCase()
            const topic = parts.slice(2).join(' ')
            const st = loadWorkspaceState(wsRoot)
            const found = st.courses.find(c => c.slug === cSlug)
            if (!found) {
              const opts = st.courses.map(c => `\`${c.slug}\`（${c.short}）`).join('、')
              return { kind: 'error', text: `未知课程 \`${cSlug}\`。当前可选：${opts}。` }
            }
            return {
              kind: 'success',
              text: `已定位课程 **${found.label}**（\`${found.slug}\` · ${found.examFormat}）${topic ? `，聚焦考点：**${topic}**` : ''}。\n直接对我说「出 6 道 P0 高频题」即可自动调用 \`finals_publish_quiz\` 实时推送到「刷题」工作台并展示一键进入卡片！`,
            }
          }
          if (sub === 'cheatsheet' || sub === 'cs') {
            const cSlug = (parts[1] || 'coa').toLowerCase()
            const st = loadWorkspaceState(wsRoot)
            const found = st.courses.find(c => c.slug === cSlug)
            if (!found) {
              const opts = st.courses.map(c => `\`${c.slug}\`（${c.short}）`).join('、')
              return { kind: 'error', text: `未知课程 \`${cSlug}\`。当前可选：${opts}。` }
            }
            return {
              kind: 'success',
              text: `### ${found.label} · 考前急救小抄\n\n${(found.cheatsheet || '（尚未生成小抄，可直接对我说「刷新本课急救小抄」）').trim()}`,
            }
          }
          return { kind: 'success', text: formatFinalsSlashStatus(wsRoot) }
        },
      })
    } catch { /* ignore if commands service unavailable */ }
  })

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/api/oh-my-finals',
    auth: 'anonymous',
    handler: async (req, res) => {
      if (!isLoopback(req)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('oh-my-finals local API only accepts loopback connections')
        return
      }
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      const sub = url.pathname.replace(/^\/api\/oh-my-finals\/?/, '')
      const wsRoot = getWorkspaceRoot()

      try {
        if (req.method === 'GET' && sub === 'state') {
          return sendJson(res, 200, loadWorkspaceState(wsRoot))
        }

        if (req.method === 'GET' && sub === 'events') {
          addWorkspaceSseClient(res)
          return
        }

        if (req.method === 'POST' && sub === 'upload-material') {
          const body = await readJsonBody(req, 42 * 1024 * 1024)
          return sendJson(res, 200, saveUploadedMaterial(wsRoot, body))
        }

        if (req.method === 'POST' && sub === 'import-local-file') {
          const body = await readJsonBody(req)
          return sendJson(res, 200, importLocalMaterialFile(wsRoot, body))
        }

        if (req.method === 'POST' && sub === 'quick-mistake') {
          const body = await readJsonBody(req)
          return sendJson(res, 200, recordQuickSnippetMistake(wsRoot, body))
        }

        if (req.method === 'GET' && sub === 'quiz') {
          const rel = url.searchParams.get('file') || ''
          const target = resolve(wsRoot, rel)
          if (!target.startsWith(wsRoot + sep) || !target.endsWith('.json') || !existsSync(target)) {
            return sendJson(res, 404, { error: 'Quiz file not found' })
          }
          return sendJson(res, 200, JSON.parse(readFileSync(target, 'utf8')))
        }

        if (req.method === 'GET' && sub === 'katex.css') {
          const { css } = getOfflineKatex(wsRoot)
          res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=86400' })
          res.end(css)
          return
        }

        if (req.method === 'GET' && sub === 'katex.js') {
          const { js } = getOfflineKatex(wsRoot)
          res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=86400' })
          res.end(js)
          return
        }

        if (req.method === 'POST' && sub === 'run-cpp') {
          const body = await readJsonBody(req)
          const result = await runCppJudge(body)
          return sendJson(res, 200, result)
        }

        // ===== Native Window / Screen / ADB Capture Endpoints (Priority #1!) =====
        if (req.method === 'GET' && sub === 'capture/sources') {
          const rawPinned = url.searchParams.get('pinnedApps') || ''
          const customPinnedOwners = rawPinned ? rawPinned.split(',').map(s => s.trim()).filter(Boolean) : []
          const out = await nativeCapture.listSources({ customPinnedOwners })
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'capture/adb-wireless') {
          const body = await readJsonBody(req).catch(() => ({}))
          const out = await nativeCapture.setupWirelessAdb(body)
          return sendJson(res, 200, out)
        }

        if (req.method === 'GET' && sub === 'capture/status') {
          return sendJson(res, 200, { ok: true, status: nativeCapture.getStatus() })
        }

        if (req.method === 'GET' && sub === 'capture/adb-video') {
          nativeCapture.attachVideoStream(res)
          return
        }

        if (req.method === 'POST' && sub === 'capture/start') {
          castManager.rootDir = wsRoot
          const body = await readJsonBody(req).catch(() => ({}))
          const out = await nativeCapture.startStream(body.target || body, castManager, {
            questionId: body.questionId || null,
            preferImageOnly: Boolean(body.preferImageOnly),
            quality: typeof body.quality === 'string' ? body.quality : undefined,
          })
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'capture/stop') {
          const body = await readJsonBody(req).catch(() => ({}))
          const st = nativeCapture.stopStream(Boolean(body.clearPages))
          return sendJson(res, 200, { ok: true, status: st })
        }

        if (req.method === 'POST' && sub === 'capture/snapshot') {
          castManager.rootDir = wsRoot
          const body = await readJsonBody(req, 20 * 1024 * 1024).catch(() => ({}))
          const out = await nativeCapture.saveSnapshotPage(castManager, body.questionId || null, { dataUrl: body.dataUrl || null })
          return sendJson(res, 200, out)
        }

        if (req.method === 'DELETE' && sub === 'capture/snapshots') {
          const st = nativeCapture.clearSavedPages()
          return sendJson(res, 200, { ok: true, status: st })
        }

        if (req.method === 'DELETE' && sub.startsWith('capture/snapshots/')) {
          castManager.rootDir = wsRoot
          const pageNum = Number(sub.slice('capture/snapshots/'.length))
          const out = nativeCapture.removeSavedPage(castManager, pageNum)
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'capture/grade-snap') {
          castManager.rootDir = wsRoot
          const body = await readJsonBody(req, 20 * 1024 * 1024).catch(() => ({}))
          const out = await nativeCapture.captureForAiGrade(castManager, body.questionId || null, { dataUrl: body.dataUrl || null })
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'capture/open-permission') {
          return sendJson(res, 200, nativeCapture.openPermissionSettings())
        }

        // ===== LAN Tablet Cast & Capture Endpoints =====
        if (req.method === 'GET' && sub === 'cast/stream') {
          castManager.rootDir = wsRoot
          castManager.addSseClient(res)
          return
        }

        if (req.method === 'GET' && sub === 'cast/status') {
          castManager.rootDir = wsRoot
          return sendJson(res, 200, { ...castManager.getStatus(), nativeCapture: nativeCapture.getStatus() })
        }

        if (req.method === 'POST' && sub === 'cast/start') {
          const body = await readJsonBody(req).catch(() => ({}))
          const status = await castManager.start(wsRoot, Number(body.port) || 3927)
          return sendJson(res, 200, status)
        }

        if (req.method === 'POST' && sub === 'cast/stop') {
          castManager.stop()
          return sendJson(res, 200, castManager.getStatus())
        }

        if (req.method === 'POST' && sub === 'cast/select-ip') {
          const body = await readJsonBody(req).catch(() => ({}))
          return sendJson(res, 200, castManager.selectIp(String(body.ip || '')))
        }

        if (req.method === 'POST' && sub === 'cast/usb-direct') {
          const body = await readJsonBody(req).catch(() => ({}))
          const out = await castManager.setupUsbDirect(wsRoot, body.autoOpen !== false)
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'cast/context') {
          const body = await readJsonBody(req).catch(() => ({}))
          castManager.setContext(body)
          return sendJson(res, 200, { ok: true })
        }

        if (req.method === 'POST' && sub === 'cast/ack-grade') {
          castManager.ackGradeRequest()
          return sendJson(res, 200, { ok: true })
        }

        if (req.method === 'GET' && sub === 'cast/frame') {
          const pageParam = url.searchParams.get('page')
          const pageIdx = pageParam != null ? Math.max(0, Number(pageParam) - 1) : null
          const latest = castManager.getLatestFrame(pageIdx)
          if (!latest) {
            res.writeHead(204)
            res.end()
            return
          }
          if (url.searchParams.get('format') === 'json') {
            return sendJson(res, 200, {
              ok: true,
              mediaType: latest.mediaType,
              base64: latest.base64,
              meta: latest.meta,
              pages: latest.pages || [],
            })
          }
          const hasVersion = Boolean(url.searchParams.get('v'))
          res.writeHead(200, {
            'Content-Type': latest.mediaType,
            'Cache-Control': hasVersion ? 'private, max-age=30' : 'no-store',
          })
          res.end(latest.buffer)
          return
        }

        if (req.method === 'POST' && sub === 'cast/frame') {
          castManager.rootDir = wsRoot
          const body = await readJsonBody(req)
          const m = String(body.dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/)
          if (!m) return sendJson(res, 400, { ok: false, error: '无效的图片 dataUrl' })
          const mediaType = m[1] === 'image/jpg' ? 'image/jpeg' : m[1]
          const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64')
          const meta = castManager.pushFrame({
            buffer,
            mediaType,
            source: String(body.source || 'local-capture'),
            questionId: body.questionId || null,
            requestGrade: Boolean(body.requestGrade),
          })
          return sendJson(res, 200, { ok: true, frame: meta })
        }

        if (req.method === 'DELETE' && sub === 'cast/frame') {
          nativeCapture.clearSavedPages()
          castManager.clearFrame()
          return sendJson(res, 200, { ok: true })
        }

        if (req.method === 'POST' && sub === 'auto-mistake') {
          const body = await readJsonBody(req)
          const out = appendMistakesToCourse(wsRoot, { ...body, recordDashboard: false })
          if (out.addedCount > 0 || out.updatedCount > 0) {
            broadcastWorkspaceEvent('mistakes-updated', { auto: true, courseSlug: body && body.courseSlug, addedCount: out.addedCount, updatedCount: out.updatedCount })
          }
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'record-result') {
          const body = await readJsonBody(req)
          const out = appendMistakesToCourse(wsRoot, body)
          broadcastWorkspaceEvent('mistakes-updated', { courseSlug: body && body.courseSlug, addedCount: out.addedCount, updatedCount: out.updatedCount })
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'add-course') {
          const body = await readJsonBody(req)
          const out = createCourseScaffold(wsRoot, body)
          broadcastWorkspaceEvent('course-added', { courseSlug: out.slug })
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'update-course') {
          const body = await readJsonBody(req)
          const out = updateCourseMeta(wsRoot, body)
          broadcastWorkspaceEvent('course-updated', { courseSlug: out.slug })
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'delete-course') {
          const body = await readJsonBody(req)
          const out = deleteCourseDir(wsRoot, body && body.slug)
          broadcastWorkspaceEvent('course-deleted', { courseSlug: out.slug })
          return sendJson(res, 200, out)
        }

        if (req.method === 'POST' && sub === 'index-materials') {
          const body = await readJsonBody(req)
          const slug = String(body.courseSlug || '').trim()
          if (!/^[a-z0-9-]+$/.test(slug)) return sendJson(res, 400, { error: 'Invalid courseSlug' })
          const matDir = join(wsRoot, 'courses', slug, 'materials')
          const scriptPath = join(wsRoot, '.agents', 'skills', 'oh-my-finals', 'scripts', 'index_materials.py')
          const output = await new Promise((resolveRun, rejectRun) => {
            execFile(findPythonBinary(), [scriptPath, matDir], { timeout: 30000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
              if (err) rejectRun(new Error(stderr || err.message))
              else resolveRun(stdout)
            })
          })
          return sendJson(res, 200, { ok: true, index: output })
        }

        return sendJson(res, 404, { error: `Unknown endpoint: ${sub}` })
      } catch (err) {
        return sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) })
      }
    },
  }), 'oh-my-finals: local study API')
}

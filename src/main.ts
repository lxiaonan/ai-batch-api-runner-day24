import './style.css'
import JSZip from 'jszip'
import * as THREE from 'three'

type Language = 'zh' | 'en'
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
type RunMode = 'mock' | 'real'
type TaskStatus = 'queued' | 'running' | 'success' | 'failed' | 'retrying' | 'skipped'

type BatchTask = {
  id: string
  fields: Record<string, string>
  status: TaskStatus
  attempts: number
  statusCode?: number
  durationMs?: number
  output?: string
  error?: string
  startedAt?: string
  finishedAt?: string
}

type RunnerConfig = {
  endpoint: string
  method: HttpMethod
  headersText: string
  bodyTemplate: string
  concurrency: number
  rpm: number
  maxRetries: number
  timeoutMs: number
  retryCodes: string
  runMode: RunMode
}

type ResolvedRequest = {
  url: string
  method: HttpMethod
  headers: Record<string, string>
  body?: string
}

type RunLog = {
  time: string
  level: 'info' | 'ok' | 'warn' | 'error'
  message: string
}

type SavedState = {
  language: Language
  tasks: BatchTask[]
  config: RunnerConfig
  logs: RunLog[]
}

type SchedulerState = {
  active: boolean
  paused: boolean
  cancelled: boolean
}

const STORAGE_KEY = 'ai-batch-api-runner-day24-state'
const SAMPLE_CSV = `name,email,plan
Ada Lovelace,ada@example.com,pro
Grace Hopper,grace@example.com,team
Linus Torvalds,linus@example.com,oss
Margaret Hamilton,margaret@example.com,enterprise`

const i18n = {
  zh: {
    title: 'AI 批量 API 执行器',
    subtitle: '把 CSV/JSON 任务真正跑成 HTTP 请求，带 Dry Run、并发控制、429/5xx 重试、暂停和结果导出。',
    import: '导入任务',
    sample: '载入示例',
    clear: '清空',
    dryRun: 'Dry Run 预览',
    run: '开始执行',
    pause: '暂停',
    resume: '继续',
    cancel: '取消',
    rerunFailed: '只重跑失败项',
    exportZip: '导出 ZIP',
    queue: '任务队列',
    request: '请求模板',
    results: '运行结果',
    logs: '事件日志',
    topology: '队列拓扑',
    endpoint: '接口地址',
    method: '方法',
    headers: '请求头 JSON',
    body: 'Body 模板',
    concurrency: '并发',
    rpm: '每分钟请求数',
    retries: '最大重试',
    timeout: '超时 ms',
    retryCodes: '重试状态码',
    mode: '执行模式',
    mock: 'Mock 本地演练',
    real: '真实 fetch',
    imported: '已导入任务',
    queued: '排队',
    running: '运行',
    success: '成功',
    failed: '失败',
    selected: '选中任务',
    noTask: '没有任务，先载入示例或导入 CSV/JSON。',
    realCors: '真实模式受浏览器 CORS 限制，适合 CORS API、本地代理或服务端测试端点。',
    source: '同日调研来源：linux.do、掘金、Postman、Bruno。'
  },
  en: {
    title: 'AI Batch API Runner',
    subtitle: 'Turn CSV/JSON rows into real HTTP calls with Dry Run, concurrency control, 429/5xx retry, pause, and exports.',
    import: 'Import tasks',
    sample: 'Load sample',
    clear: 'Clear',
    dryRun: 'Dry Run',
    run: 'Run batch',
    pause: 'Pause',
    resume: 'Resume',
    cancel: 'Cancel',
    rerunFailed: 'Rerun failed',
    exportZip: 'Export ZIP',
    queue: 'Task queue',
    request: 'Request template',
    results: 'Run results',
    logs: 'Event log',
    topology: 'Queue topology',
    endpoint: 'Endpoint',
    method: 'Method',
    headers: 'Headers JSON',
    body: 'Body template',
    concurrency: 'Concurrency',
    rpm: 'Requests/min',
    retries: 'Max retries',
    timeout: 'Timeout ms',
    retryCodes: 'Retry codes',
    mode: 'Run mode',
    mock: 'Mock local rehearsal',
    real: 'Real fetch',
    imported: 'Tasks imported',
    queued: 'Queued',
    running: 'Running',
    success: 'Success',
    failed: 'Failed',
    selected: 'Selected task',
    noTask: 'No tasks yet. Load the sample or import CSV/JSON.',
    realCors: 'Real mode follows browser CORS rules. Use CORS-enabled APIs, local proxies, or server test endpoints.',
    source: 'Same-day research sources: linux.do, Juejin, Postman, Bruno.'
  }
} satisfies Record<Language, Record<string, string>>

const defaultConfig: RunnerConfig = {
  endpoint: 'https://httpbin.org/anything/{{plan}}',
  method: 'POST',
  headersText: '{\n  "Content-Type": "application/json",\n  "X-Batch-User": "{{email}}"\n}',
  bodyTemplate: '{\n  "name": "{{name}}",\n  "email": "{{email}}",\n  "plan": "{{plan}}",\n  "source": "ai-batch-api-runner-day24"\n}',
  concurrency: 2,
  rpm: 60,
  maxRetries: 2,
  timeoutMs: 8000,
  retryCodes: '408,429,500,502,503,504',
  runMode: 'mock'
}

let language: Language = 'zh'
let config: RunnerConfig = { ...defaultConfig }
let tasks: BatchTask[] = []
let logs: RunLog[] = []
let selectedTaskId = ''
let scheduler: SchedulerState = { active: false, paused: false, cancelled: false }
let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let topologyGroup: THREE.Group | null = null

const appRoot = requireElement<HTMLDivElement>('#app')

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`${selector} not found`)
  return element
}

function t(key: keyof typeof i18n.zh): string {
  return i18n[language][key]
}

function uid(prefix = 'task'): string {
  return `${prefix}-${Math.random().toString(16).slice(2)}-${Date.now().toString(36)}`
}

function nowTime(): string {
  return new Date().toLocaleTimeString('zh-CN', { hour12: false })
}

function addLog(level: RunLog['level'], message: string): void {
  logs = [{ time: nowTime(), level, message }, ...logs].slice(0, 120)
  saveState()
  renderLogs()
}

function saveState(): void {
  const state: SavedState = { language, config, tasks, logs }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

function loadState(): void {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return
  try {
    const state = JSON.parse(raw) as Partial<SavedState>
    language = state.language === 'en' ? 'en' : 'zh'
    config = { ...defaultConfig, ...(state.config ?? {}) }
    tasks = Array.isArray(state.tasks) ? state.tasks : []
    logs = Array.isArray(state.logs) ? state.logs : []
    selectedTaskId = tasks[0]?.id ?? ''
  } catch {
    localStorage.removeItem(STORAGE_KEY)
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let cell = ''
  let row: string[] = []
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const next = text[index + 1]
    if (char === '"' && quoted && next === '"') {
      cell += '"'
      index += 1
    } else if (char === '"') {
      quoted = !quoted
    } else if (char === ',' && !quoted) {
      row.push(cell.trim())
      cell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') index += 1
      row.push(cell.trim())
      if (row.some(Boolean)) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  row.push(cell.trim())
  if (row.some(Boolean)) rows.push(row)

  const headers = rows.shift()?.map((item) => item.trim()) ?? []
  return rows.map((values) =>
    headers.reduce<Record<string, string>>((record, header, index) => {
      record[header || `field_${index + 1}`] = values[index] ?? ''
      return record
    }, {})
  )
}

function parseTasks(text: string): BatchTask[] {
  const trimmed = text.trim()
  const records = trimmed.startsWith('{') || trimmed.startsWith('[')
    ? normalizeJsonRecords(JSON.parse(trimmed))
    : parseCsv(trimmed)

  return records.map((fields) => ({
    id: uid(),
    fields,
    status: 'queued',
    attempts: 0
  }))
}

function normalizeJsonRecords(value: unknown): Record<string, string>[] {
  const list = Array.isArray(value) ? value : [value]
  return list.map((item) => {
    if (!item || typeof item !== 'object') return { value: String(item ?? '') }
    return Object.entries(item as Record<string, unknown>).reduce<Record<string, string>>((record, [key, fieldValue]) => {
      record[key] = typeof fieldValue === 'string' ? fieldValue : JSON.stringify(fieldValue)
      return record
    }, {})
  })
}

function renderTemplate(template: string, fields: Record<string, string>): string {
  return template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, key: string) => fields[key] ?? '')
}

function parseHeaders(headersText: string, fields: Record<string, string>): Record<string, string> {
  const rendered = renderTemplate(headersText.trim() || '{}', fields)
  const parsed = JSON.parse(rendered) as Record<string, unknown>
  return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, String(value)]))
}

function resolveRequest(task: BatchTask): ResolvedRequest {
  const body = ['GET', 'DELETE'].includes(config.method) ? undefined : renderTemplate(config.bodyTemplate, task.fields)
  return {
    url: renderTemplate(config.endpoint, task.fields),
    method: config.method,
    headers: parseHeaders(config.headersText, task.fields),
    body
  }
}

function updateConfigFromForm(): void {
  const form = document.querySelector<HTMLFormElement>('#request-form')
  if (!form) return
  const data = new FormData(form)
  config = {
    endpoint: String(data.get('endpoint') ?? defaultConfig.endpoint),
    method: String(data.get('method') ?? 'POST') as HttpMethod,
    headersText: String(data.get('headersText') ?? '{}'),
    bodyTemplate: String(data.get('bodyTemplate') ?? ''),
    concurrency: clampNumber(Number(data.get('concurrency')), 1, 8),
    rpm: clampNumber(Number(data.get('rpm')), 1, 600),
    maxRetries: clampNumber(Number(data.get('maxRetries')), 0, 6),
    timeoutMs: clampNumber(Number(data.get('timeoutMs')), 1000, 120000),
    retryCodes: String(data.get('retryCodes') ?? defaultConfig.retryCodes),
    runMode: String(data.get('runMode')) === 'real' ? 'real' : 'mock'
  }
  saveState()
}

function clampNumber(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.max(min, Math.min(max, Math.round(value)))
}

function statusLabel(status: TaskStatus): string {
  const map: Record<TaskStatus, string> = {
    queued: t('queued'),
    running: t('running'),
    success: t('success'),
    failed: t('failed'),
    retrying: 'Retry',
    skipped: 'Skip'
  }
  return map[status]
}

function renderApp(): void {
  appRoot.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="brand-mark" aria-hidden="true">RUN</div>
        <div class="title-block">
          <p class="eyebrow">Day 24 · Local-first execution utility</p>
          <h1>${t('title')}</h1>
          <p>${t('subtitle')}</p>
        </div>
        <div class="top-actions">
          <button class="ghost" id="lang-toggle" type="button" aria-label="Switch language">${language === 'zh' ? 'EN' : '中文'}</button>
          <a class="ghost" href="https://github.com/lxiaonan/ai-batch-api-runner-day24" target="_blank" rel="noreferrer">GitHub</a>
        </div>
      </header>

      <main class="workbench">
        <section class="lane queue-lane" aria-labelledby="queue-title">
          <div class="lane-head">
            <div>
              <p class="eyebrow">${t('imported')}</p>
              <h2 id="queue-title">${t('queue')}</h2>
            </div>
            <strong>${tasks.length}</strong>
          </div>
          <div class="toolbar">
            <label class="file-btn">
              ${t('import')}
              <input id="task-file" type="file" accept=".csv,.json,application/json,text/csv" />
            </label>
            <button id="load-sample" type="button">${t('sample')}</button>
            <button id="clear-all" type="button" class="danger">${t('clear')}</button>
          </div>
          <div class="stats-strip">
            ${renderStat('queued', tasks.filter((task) => task.status === 'queued').length)}
            ${renderStat('running', tasks.filter((task) => task.status === 'running' || task.status === 'retrying').length)}
            ${renderStat('success', tasks.filter((task) => task.status === 'success').length)}
            ${renderStat('failed', tasks.filter((task) => task.status === 'failed').length)}
          </div>
          <div class="task-list" id="task-list">${renderTaskList()}</div>
        </section>

        <section class="lane composer-lane" aria-labelledby="request-title">
          <div class="lane-head">
            <div>
              <p class="eyebrow">Template driven HTTP</p>
              <h2 id="request-title">${t('request')}</h2>
            </div>
            <span class="mode-pill">${config.runMode === 'mock' ? t('mock') : t('real')}</span>
          </div>
          <form id="request-form" class="request-form">
            <label>${t('endpoint')}<input name="endpoint" value="${escapeHtml(config.endpoint)}" /></label>
            <div class="form-grid">
              <label>${t('method')}<select name="method">${renderOptions(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], config.method)}</select></label>
              <label>${t('mode')}<select name="runMode">
                <option value="mock" ${config.runMode === 'mock' ? 'selected' : ''}>${t('mock')}</option>
                <option value="real" ${config.runMode === 'real' ? 'selected' : ''}>${t('real')}</option>
              </select></label>
              <label>${t('concurrency')}<input name="concurrency" type="number" min="1" max="8" value="${config.concurrency}" /></label>
              <label>${t('rpm')}<input name="rpm" type="number" min="1" max="600" value="${config.rpm}" /></label>
              <label>${t('retries')}<input name="maxRetries" type="number" min="0" max="6" value="${config.maxRetries}" /></label>
              <label>${t('timeout')}<input name="timeoutMs" type="number" min="1000" step="1000" value="${config.timeoutMs}" /></label>
            </div>
            <label>${t('retryCodes')}<input name="retryCodes" value="${escapeHtml(config.retryCodes)}" /></label>
            <label>${t('headers')}<textarea name="headersText" spellcheck="false">${escapeHtml(config.headersText)}</textarea></label>
            <label>${t('body')}<textarea name="bodyTemplate" spellcheck="false">${escapeHtml(config.bodyTemplate)}</textarea></label>
          </form>
          <div class="runbar">
            <button id="dry-run" type="button" class="primary">${t('dryRun')}</button>
            <button id="run-batch" type="button">${t('run')}</button>
            <button id="pause-run" type="button">${scheduler.paused ? t('resume') : t('pause')}</button>
            <button id="cancel-run" type="button" class="danger">${t('cancel')}</button>
            <button id="rerun-failed" type="button">${t('rerunFailed')}</button>
            <button id="export-zip" type="button">${t('exportZip')}</button>
          </div>
          <p class="note">${t('realCors')}</p>
        </section>

        <aside class="lane inspector-lane" aria-labelledby="result-title">
          <div class="lane-head">
            <div>
              <p class="eyebrow">${t('topology')}</p>
              <h2 id="result-title">${t('results')}</h2>
            </div>
          </div>
          <div class="topology" id="topology"></div>
          <div class="selected-panel" id="selected-panel">${renderSelectedTask()}</div>
          <section class="log-panel" aria-labelledby="logs-title">
            <h3 id="logs-title">${t('logs')}</h3>
            <div id="logs">${renderLogItems()}</div>
          </section>
        </aside>
      </main>
      <footer>${t('source')}</footer>
    </div>
  `
  bindEvents()
  setupTopology()
  updateTopology()
}

function renderStat(kind: TaskStatus, count: number): string {
  return `<span class="stat ${kind}"><b>${count}</b>${statusLabel(kind)}</span>`
}

function renderOptions(options: string[], selected: string): string {
  return options.map((option) => `<option value="${option}" ${option === selected ? 'selected' : ''}>${option}</option>`).join('')
}

function renderTaskList(): string {
  if (!tasks.length) return `<p class="empty">${t('noTask')}</p>`
  return tasks.map((task, index) => {
    const title = task.fields.name || task.fields.email || task.fields.id || `Task ${index + 1}`
    const subtitle = Object.entries(task.fields).slice(0, 3).map(([key, value]) => `${key}: ${value}`).join(' · ')
    return `
      <button class="task-row ${task.id === selectedTaskId ? 'active' : ''}" data-task-id="${task.id}" type="button">
        <span class="status-dot ${task.status}"></span>
        <span class="task-main">
          <strong>${escapeHtml(title)}</strong>
          <small>${escapeHtml(subtitle)}</small>
        </span>
        <span class="attempts">${task.attempts}x</span>
      </button>
    `
  }).join('')
}

function renderSelectedTask(): string {
  const task = tasks.find((item) => item.id === selectedTaskId) ?? tasks[0]
  if (!task) return `<p class="empty">${t('noTask')}</p>`
  let requestPreview = ''
  try {
    requestPreview = JSON.stringify(resolveRequest(task), null, 2)
  } catch (error) {
    requestPreview = error instanceof Error ? error.message : String(error)
  }

  return `
    <div class="selected-head">
      <span class="status-dot ${task.status}"></span>
      <div>
        <p class="eyebrow">${t('selected')}</p>
        <h3>${escapeHtml(task.fields.name || task.fields.email || task.id)}</h3>
      </div>
    </div>
    <dl>
      <dt>Status</dt><dd>${statusLabel(task.status)}</dd>
      <dt>HTTP</dt><dd>${task.statusCode ?? '-'}</dd>
      <dt>Duration</dt><dd>${task.durationMs ? `${task.durationMs}ms` : '-'}</dd>
      <dt>Attempts</dt><dd>${task.attempts}</dd>
    </dl>
    <details open>
      <summary>Resolved request</summary>
      <pre>${escapeHtml(requestPreview)}</pre>
    </details>
    <details>
      <summary>Response / error</summary>
      <pre>${escapeHtml(task.output || task.error || 'No output yet.')}</pre>
    </details>
  `
}

function renderLogItems(): string {
  if (!logs.length) return '<p class="empty">No logs yet.</p>'
  return logs.map((log) => `<p class="${log.level}"><time>${log.time}</time>${escapeHtml(log.message)}</p>`).join('')
}

function renderLogs(): void {
  const node = document.querySelector<HTMLDivElement>('#logs')
  if (node) node.innerHTML = renderLogItems()
}

function renderTaskListOnly(): void {
  const node = document.querySelector<HTMLDivElement>('#task-list')
  if (node) node.innerHTML = renderTaskList()
  const selected = document.querySelector<HTMLDivElement>('#selected-panel')
  if (selected) selected.innerHTML = renderSelectedTask()
  updateStats()
  updateTopology()
}

function updateStats(): void {
  const node = document.querySelector<HTMLDivElement>('.stats-strip')
  if (!node) return
  node.innerHTML = `
    ${renderStat('queued', tasks.filter((task) => task.status === 'queued').length)}
    ${renderStat('running', tasks.filter((task) => task.status === 'running' || task.status === 'retrying').length)}
    ${renderStat('success', tasks.filter((task) => task.status === 'success').length)}
    ${renderStat('failed', tasks.filter((task) => task.status === 'failed').length)}
  `
}

function bindEvents(): void {
  document.querySelector('#lang-toggle')?.addEventListener('click', () => {
    language = language === 'zh' ? 'en' : 'zh'
    saveState()
    renderApp()
  })

  document.querySelector('#load-sample')?.addEventListener('click', () => {
    tasks = parseTasks(SAMPLE_CSV)
    selectedTaskId = tasks[0]?.id ?? ''
    addLog('info', `Loaded ${tasks.length} sample tasks.`)
    saveState()
    renderApp()
  })

  document.querySelector('#clear-all')?.addEventListener('click', () => {
    tasks = []
    logs = []
    selectedTaskId = ''
    saveState()
    renderApp()
  })

  document.querySelector('#task-file')?.addEventListener('change', async (event) => {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      tasks = parseTasks(text)
      selectedTaskId = tasks[0]?.id ?? ''
      addLog('ok', `Imported ${tasks.length} tasks from ${file.name}.`)
      saveState()
      renderApp()
    } catch (error) {
      addLog('error', `Import failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  })

  document.querySelector('#task-list')?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-task-id]')
    if (!button) return
    selectedTaskId = button.dataset.taskId ?? ''
    renderTaskListOnly()
  })

  document.querySelector('#request-form')?.addEventListener('input', updateConfigFromForm)
  document.querySelector('#dry-run')?.addEventListener('click', runDryRun)
  document.querySelector('#run-batch')?.addEventListener('click', () => void runBatch(tasks.filter((task) => task.status !== 'success')))
  document.querySelector('#rerun-failed')?.addEventListener('click', () => {
    tasks = tasks.map((task) => task.status === 'failed' ? { ...task, status: 'queued', error: undefined, output: undefined } : task)
    renderTaskListOnly()
    void runBatch(tasks.filter((task) => task.status === 'queued'))
  })
  document.querySelector('#pause-run')?.addEventListener('click', () => {
    scheduler.paused = !scheduler.paused
    addLog('warn', scheduler.paused ? 'Paused by user.' : 'Resumed by user.')
    renderApp()
  })
  document.querySelector('#cancel-run')?.addEventListener('click', () => {
    scheduler.cancelled = true
    scheduler.active = false
    addLog('warn', 'Cancellation requested.')
  })
  document.querySelector('#export-zip')?.addEventListener('click', () => void exportZip())
}

function runDryRun(): void {
  updateConfigFromForm()
  if (!tasks.length) {
    addLog('warn', 'Dry Run skipped: no tasks.')
    return
  }
  try {
    const preview = tasks.slice(0, 5).map(resolveRequest)
    tasks = tasks.map((task) => ({ ...task, status: 'queued', error: undefined }))
    selectedTaskId = tasks[0]?.id ?? ''
    addLog('ok', `Dry Run rendered ${tasks.length} requests. First URL: ${preview[0]?.url}`)
    renderTaskListOnly()
  } catch (error) {
    addLog('error', `Dry Run failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

async function runBatch(batch: BatchTask[]): Promise<void> {
  updateConfigFromForm()
  if (!batch.length || scheduler.active) {
    addLog('warn', scheduler.active ? 'A run is already active.' : 'No runnable tasks.')
    return
  }
  scheduler = { active: true, paused: false, cancelled: false }
  addLog('info', `Starting ${config.runMode} run: ${batch.length} tasks, concurrency ${config.concurrency}, ${config.rpm} rpm.`)

  const queue = [...batch]
  let running = 0
  let lastStart = 0
  const intervalMs = Math.max(0, Math.ceil(60000 / config.rpm))

  await new Promise<void>((resolve) => {
    const pump = (): void => {
      if (scheduler.cancelled) {
        queue.splice(0)
        running = 0
        tasks = tasks.map((task) => task.status === 'queued' || task.status === 'running' || task.status === 'retrying'
          ? { ...task, status: 'skipped' }
          : task)
        renderTaskListOnly()
        resolve()
        return
      }
      if (scheduler.paused) {
        window.setTimeout(pump, 250)
        return
      }
      while (running < config.concurrency && queue.length > 0 && Date.now() - lastStart >= intervalMs) {
        const task = queue.shift()
        if (!task) break
        running += 1
        lastStart = Date.now()
        void executeWithRetry(task).finally(() => {
          running -= 1
          window.setTimeout(pump, 30)
        })
      }
      if (queue.length === 0 && running === 0) {
        resolve()
        return
      }
      window.setTimeout(pump, 80)
    }
    pump()
  })

  scheduler.active = false
  addLog('ok', 'Batch run finished.')
  saveState()
  renderTaskListOnly()
}

async function executeWithRetry(task: BatchTask): Promise<void> {
  const retryCodes = new Set(config.retryCodes.split(',').map((code) => Number(code.trim())).filter(Boolean))
  for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
    updateTask(task.id, { status: attempt === 0 ? 'running' : 'retrying', attempts: attempt + 1, startedAt: new Date().toISOString() })
    try {
      const result = config.runMode === 'mock'
        ? await mockRequest(task, attempt)
        : await realFetch(task)
      if (result.ok || !retryCodes.has(result.statusCode) || attempt === config.maxRetries) {
        updateTask(task.id, {
          status: result.ok ? 'success' : 'failed',
          statusCode: result.statusCode,
          durationMs: result.durationMs,
          output: result.body,
          error: result.ok ? undefined : result.body,
          finishedAt: new Date().toISOString()
        })
        addLog(result.ok ? 'ok' : 'error', `${task.fields.name || task.id} -> HTTP ${result.statusCode}`)
        return
      }
      addLog('warn', `${task.fields.name || task.id} -> HTTP ${result.statusCode}, retrying.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (attempt === config.maxRetries) {
        updateTask(task.id, { status: 'failed', error: message, finishedAt: new Date().toISOString() })
        addLog('error', `${task.fields.name || task.id} failed: ${message}`)
        return
      }
      addLog('warn', `${task.fields.name || task.id} error: ${message}, retrying.`)
    }
    await sleep(500 * 2 ** attempt)
  }
}

function updateTask(id: string, patch: Partial<BatchTask>): void {
  tasks = tasks.map((task) => task.id === id ? { ...task, ...patch } : task)
  saveState()
  renderTaskListOnly()
}

async function realFetch(task: BatchTask): Promise<{ ok: boolean; statusCode: number; durationMs: number; body: string }> {
  const request = resolveRequest(task)
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), config.timeoutMs)
  const started = performance.now()
  try {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      signal: controller.signal
    })
    const text = await response.text()
    return {
      ok: response.ok,
      statusCode: response.status,
      durationMs: Math.round(performance.now() - started),
      body: text.slice(0, 4000)
    }
  } finally {
    window.clearTimeout(timeout)
  }
}

async function mockRequest(task: BatchTask, attempt: number): Promise<{ ok: boolean; statusCode: number; durationMs: number; body: string }> {
  const request = resolveRequest(task)
  const started = performance.now()
  await sleep(350 + Math.random() * 500)
  const shouldThrottle = (task.fields.plan || '').toLowerCase().includes('team') && attempt === 0
  const shouldFail = (task.fields.email || '').toLowerCase().includes('linus') && attempt < 2
  const statusCode = shouldThrottle ? 429 : shouldFail ? 503 : 200
  return {
    ok: statusCode >= 200 && statusCode < 300,
    statusCode,
    durationMs: Math.round(performance.now() - started),
    body: JSON.stringify({
      mock: true,
      statusCode,
      received: request,
      task: task.fields,
      note: statusCode === 200 ? 'Mock endpoint accepted the rendered request.' : 'Mock endpoint simulated a retryable failure.'
    }, null, 2)
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function exportZip(): Promise<void> {
  updateConfigFromForm()
  const zip = new JSZip()
  zip.file('config.json', JSON.stringify(config, null, 2))
  zip.file('tasks.json', JSON.stringify(tasks, null, 2))
  zip.file('results.csv', toCsv(tasks))
  zip.file('report.md', buildMarkdownReport())
  const blob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `ai-batch-api-runner-results-${new Date().toISOString().slice(0, 10)}.zip`
  link.click()
  URL.revokeObjectURL(url)
  addLog('ok', 'Exported ZIP report.')
}

function toCsv(rows: BatchTask[]): string {
  const fieldKeys = Array.from(new Set(rows.flatMap((task) => Object.keys(task.fields))))
  const headers = ['id', 'status', 'attempts', 'statusCode', 'durationMs', ...fieldKeys, 'error']
  const lines = rows.map((task) => headers.map((header) => {
    const value = header in task ? String((task as unknown as Record<string, unknown>)[header] ?? '') : task.fields[header] ?? ''
    return `"${value.replaceAll('"', '""')}"`
  }).join(','))
  return [headers.join(','), ...lines].join('\n')
}

function buildMarkdownReport(): string {
  const success = tasks.filter((task) => task.status === 'success').length
  const failed = tasks.filter((task) => task.status === 'failed').length
  return `# AI Batch API Runner Report

- Total tasks: ${tasks.length}
- Success: ${success}
- Failed: ${failed}
- Mode: ${config.runMode}
- Endpoint: ${config.endpoint}
- Concurrency: ${config.concurrency}
- RPM: ${config.rpm}

## Notes

Real fetch mode follows browser CORS rules. Secrets and tasks stay in the browser unless the target API receives them.
`
}

function setupTopology(): void {
  const container = document.querySelector<HTMLDivElement>('#topology')
  if (!container) return
  container.innerHTML = ''
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(55, container.clientWidth / Math.max(container.clientHeight, 1), 0.1, 100)
  camera.position.set(0, 0, 8)
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setSize(container.clientWidth, container.clientHeight)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  container.appendChild(renderer.domElement)
  topologyGroup = new THREE.Group()
  scene.add(topologyGroup)
  scene.add(new THREE.AmbientLight(0xffffff, 1.8))
  const light = new THREE.PointLight(0xf6c453, 4)
  light.position.set(4, 4, 6)
  scene.add(light)
  animateTopology()
}

function statusColor(status: TaskStatus): number {
  const colors: Record<TaskStatus, number> = {
    queued: 0x64748b,
    running: 0xf6c453,
    retrying: 0xfb923c,
    success: 0x39d98a,
    failed: 0xff5b5b,
    skipped: 0x94a3b8
  }
  return colors[status]
}

function updateTopology(): void {
  if (!topologyGroup) return
  topologyGroup.clear()
  const visible = tasks.slice(0, 36)
  const radius = 2.4
  visible.forEach((task, index) => {
    const angle = (index / Math.max(visible.length, 1)) * Math.PI * 2
    const geometry = new THREE.SphereGeometry(task.status === 'running' || task.status === 'retrying' ? 0.16 : 0.11, 18, 18)
    const material = new THREE.MeshStandardMaterial({
      color: statusColor(task.status),
      emissive: statusColor(task.status),
      emissiveIntensity: task.status === 'running' || task.status === 'retrying' ? 0.45 : 0.12,
      roughness: 0.45
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, Math.sin(angle * 2) * 0.5)
    topologyGroup?.add(mesh)
  })
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.012, 8, 80),
    new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.55 })
  )
  topologyGroup.add(ring)
}

function animateTopology(): void {
  if (topologyGroup) {
    topologyGroup.rotation.z += 0.002
    topologyGroup.rotation.x = Math.sin(Date.now() / 3000) * 0.08
  }
  if (renderer && scene && camera) renderer.render(scene, camera)
  requestAnimationFrame(animateTopology)
}

window.addEventListener('resize', () => {
  const container = document.querySelector<HTMLDivElement>('#topology')
  if (!container || !renderer || !camera) return
  camera.aspect = container.clientWidth / Math.max(container.clientHeight, 1)
  camera.updateProjectionMatrix()
  renderer.setSize(container.clientWidth, container.clientHeight)
})

loadState()
if (!logs.length) logs = [{ time: nowTime(), level: 'info', message: 'Runner ready. Load sample tasks to test retry behavior locally.' }]
renderApp()

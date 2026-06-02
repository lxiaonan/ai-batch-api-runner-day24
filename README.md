# AI 批量 API 执行器 | AI Batch API Runner

> Day 24 practical site. A local-first browser tool that turns CSV/JSON rows into executable HTTP/API batch jobs.

![Screenshot](docs/screenshot.png)

![Demo](docs/demo.gif)

## 中文

AI 批量 API 执行器解决的是一个很具体的问题：很多人会把一批 prompt、用户、URL 或业务记录放在表格里，然后临时写脚本循环请求 API。一旦遇到 429、503、超时、失败重跑、结果导出，就会变得混乱。

这个项目不是“估算器”。它已经实现了可运行的批量执行流程：

- 导入 CSV 或 JSON 任务。
- 使用 `{{field}}` 模板渲染 URL、Header 和 Body。
- Dry Run 预览每条任务最终会发出的请求。
- Mock 本地演练模式，真实走同一套调度器，并模拟 429/503 重试。
- 真实 `fetch` 模式，可对 CORS 允许的 API 或本地代理发请求。
- 并发数、每分钟请求数、超时、最大重试、重试状态码可配置。
- 支持暂停、继续、取消、只重跑失败项。
- 导出 ZIP，包含配置、任务 JSON、结果 CSV 和 Markdown 报告。
- 本地浏览器保存任务、配置、日志，不上传到第三方。
- three.js 队列拓扑展示当前任务状态，不作为空装饰。

### 真实用户流程

1. 打开页面，点击“载入示例”或导入自己的 CSV/JSON。
2. 在请求模板里填写 API URL、Header、Body，并使用 `{{name}}` 这样的字段占位符。
3. 先点 Dry Run，确认 URL、Header、Body 渲染正确。
4. 选择 Mock 本地演练或真实 fetch。
5. 点击开始执行，观察队列、日志、重试和结果。
6. 对失败项点击“只重跑失败项”。
7. 点击“导出 ZIP”保存结果。

### 今天真正实现了什么

已实现核心执行器、导入、模板渲染、Dry Run、Mock Run、真实 fetch、并发限速、重试、暂停/取消、失败重跑、结果导出、本地保存、双语切换和 three.js 状态拓扑。

诚实限制：浏览器里的真实 `fetch` 不能绕过 CORS，也不会绕过目标 API 的限速、鉴权和风控。对不支持 CORS 的 API，请使用本地代理或后端转发。

### 创新点

它把“批量 API 执行前的 Dry Run 安全检查”和“执行中的失败队列重跑”放在同一个本地工具里，适合 AI API、Webhook、内部接口和小规模数据回填场景。

### 同日灵感来源

- linux.do：同日访问时遇到 Cloudflare 验证页，但该社区长期高频讨论 AI API、限速、账号、自动化和工具链成本问题，因此作为默认需求观察源记录。
- 掘金：同日访问成功，开发者社区内容聚焦前端、Node、接口请求、工程效率等主题。
- Postman pricing：API 协作和运行能力商业化明显，说明批量/API 工具具备付费场景。
- Bruno：本地优先、开源 API 客户端的定位说明“不要强制云同步”和“本地保存”是用户真实关心点。

## English

AI Batch API Runner solves a narrow but common workflow: people keep a table of prompts, users, URLs, or business records, then write fragile scripts to call APIs. Rate limits, 429/503 responses, retries, reruns, and result exports quickly become messy.

This project is not an estimator. It ships an executable batch workflow:

- Import CSV or JSON tasks.
- Render URL, headers, and body with `{{field}}` templates.
- Preview final requests with Dry Run.
- Run a local Mock mode through the same scheduler, including simulated 429/503 retry behavior.
- Run real browser `fetch` against CORS-enabled APIs or local proxy endpoints.
- Configure concurrency, requests per minute, timeout, max retries, and retryable status codes.
- Pause, resume, cancel, and rerun failed tasks.
- Export a ZIP with config, task JSON, result CSV, and Markdown report.
- Persist config, tasks, and logs locally in the browser.
- Use a meaningful three.js queue topology to show execution state.

### Real User Workflow

1. Open the site and load the sample or import CSV/JSON.
2. Fill the endpoint, headers, and body template with placeholders such as `{{name}}`.
3. Run Dry Run to inspect resolved requests.
4. Choose Mock rehearsal or real fetch.
5. Start the batch and watch queue state, logs, retries, and results.
6. Rerun only failed items when needed.
7. Export a ZIP report.

### What Is Implemented Today

The shipped build includes the runner, import, templating, Dry Run, Mock Run, real fetch, concurrency/rate limiting, retry, pause/cancel, failed rerun, ZIP export, local persistence, bilingual UI, and a three.js status topology.

Honest limitation: browser `fetch` cannot bypass CORS, target rate limits, auth, or anti-abuse systems. For APIs without CORS, use a local proxy or backend bridge.

### Differentiator

It combines pre-flight request inspection with an actual retryable batch runner and failed-queue reruns in a local-first browser tool.

## Development

```bash
npm install
npm run dev
npm run build
```

GitHub Pages URL: https://lxiaonan.github.io/ai-batch-api-runner-day24/

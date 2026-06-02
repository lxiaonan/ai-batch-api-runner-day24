# 初学者使用指南 | Beginner Guide

## 中文

### 这个工具是干什么的

它把表格里的每一行变成一次 API 请求。例如你有 100 个用户邮箱，需要逐个调用某个接口，就可以导入 CSV，然后用模板生成请求。

### 推荐第一步

先不要用真实 API。点击“载入示例”，再点 Dry Run，看清楚每一行会生成什么请求。然后用 Mock 本地演练跑一遍。Mock 模式不会访问外网 API，但会模拟成功、429 和 503，方便你看重试流程。

### 如何用自己的数据

CSV 第一行必须是字段名，例如：

```csv
name,email,plan
Ada,ada@example.com,pro
Bob,bob@example.com,team
```

模板里可以写：

```json
{
  "name": "{{name}}",
  "email": "{{email}}",
  "plan": "{{plan}}"
}
```

### 真实请求为什么可能失败

浏览器有 CORS 限制。如果目标 API 不允许网页直接请求，你会看到失败。这不是工具绕不过去，而是浏览器安全策略。解决办法是使用支持 CORS 的接口，或在本机开一个代理服务。

## English

### What this tool does

It turns each row in a table into one API request. For example, if you have 100 user emails and need to call one endpoint for each user, import a CSV and render requests with templates.

### Recommended first step

Do not start with a real API. Click Load sample, run Dry Run, and inspect the rendered requests. Then run Mock mode. Mock mode does not call an external API, but it simulates success, 429, and 503 responses so you can see retries.

### Use your own data

The first CSV row must contain field names:

```csv
name,email,plan
Ada,ada@example.com,pro
Bob,bob@example.com,team
```

Templates can reference fields:

```json
{
  "name": "{{name}}",
  "email": "{{email}}",
  "plan": "{{plan}}"
}
```

### Why real requests may fail

Browsers enforce CORS. If the target API does not allow direct browser calls, the request will fail. Use a CORS-enabled API or a local proxy.

# Deep Compare — MVP 功能规格说明书

## 产品概述

**Deep Compare** 是一款 Chrome 浏览器插件。用户浏览网页时选中多个已打开的标签页，一键生成 AI 驱动的深度对比报告。报告在浏览器侧边栏内展示，支持复制分享。

**核心价值**: 省去用户手动跨页面做笔记、对比、查矛盾的繁琐过程。

**当前版本**: v1.0.0 MVP

---

## 用户流程

```
用户在 Chrome 中打开多个同类页面（商品/文章/酒店/职位...）
        │
        ▼
点击浏览器右上角插件图标 → 弹出窗口（Popup）
        │
        ▼
Popup 展示当前窗口所有可对比的标签页列表
用户勾选 2 个以上标签页
（可选）输入对比重点，如「主要对比性能和续航」
        │
        ▼
点击「开始对比」
        │
        ├──→ Popup 打开侧边栏（Side Panel）
        ├──→ Popup 设置 loading 状态 → 关闭自身
        │
        ▼
后台 Service Worker 接管：
  1. 向每个选中标签页注入/调用内容提取脚本
  2. 收集所有页面内容
  3. 组装提示词 → 调用 DeepSeek API
  4. 将报告写入 chrome.storage.local
  5. 清除 loading 状态
        │
        ▼
侧边栏检测到报告就绪 → 渲染 Markdown 报告
用户可复制报告文本或分享
```

---

## 系统架构

```
┌─────────────────────────────────────────────────┐
│                  Chrome Extension                │
│                                                 │
│  ┌──────────┐  ┌───────────┐  ┌──────────────┐ │
│  │ popup.js │  │ sidepanel │  │ background.js│ │
│  │          │  │   .js     │  │ (Service     │ │
│  │ 标签选择 │  │           │  │  Worker)     │ │
│  │ API Key │  │ 报告渲染  │  │              │ │
│  │ 对比触发 │  │ 复制分享  │  │ 任务编排     │ │
│  └────┬─────┘  └─────┬─────┘  │ API 调用     │ │
│       │              │        │ 存储管理     │ │
│       │   messages   │        └──────┬───────┘ │
│       └──────────────┼───────────────┘         │
│                      │                          │
│              ┌───────┴───────┐                  │
│              │ chrome.storage │                 │
│              │    .local      │                 │
│              └───────┬───────┘                  │
│                      │                          │
│  ┌───────────────────┴──────────────────┐      │
│  │          content.js                   │      │
│  │  注入到用户浏览的每个页面              │      │
│  │  提取正文、标题、价格、评分、参数     │      │
│  └──────────────────────────────────────┘      │
└─────────────────────────────────────────────────┘
         │
         ▼
   ┌─────────────┐
   │ DeepSeek API │
   │ deepseek-chat│
   └─────────────┘
```

---

## 模块规格

### 1. manifest.json — 插件声明

| 字段 | 值 | 说明 |
|------|------|------|
| manifest_version | 3 | Chrome MV3 |
| permissions | sidePanel, storage, tabs, scripting | 侧边栏、存储、标签页、脚本注入 |
| host_permissions | `<all_urls>` | 可提取任意网页内容 |
| action.default_popup | popup.html | 点击图标打开弹窗 |
| side_panel.default_path | sidepanel.html | 侧边栏页面 |
| background.service_worker | background.js | 后台服务 |
| content_scripts | matches `<all_urls>`, run_at document_idle | 页面加载完成后注入 |

---

### 2. popup.js — 弹出窗口

**职责**: 用户交互入口

| 功能 | 实现 |
|------|------|
| 加载可对比标签页 | 调用 `background.getTabs`，过滤 http/https |
| 标签页选择 | Checkbox + 点击整行切换，双向同步状态 |
| API Key 管理 | 设置面板，写入 `chrome.storage.local`，格式校验（sk- 开头） |
| 触发对比 | 校验 → 打开侧边栏 → 设 loading → 发 compare 消息 → `window.close()` |

**关键设计决策**:
- 侧边栏必须在用户点击回调中同步打开（`sidePanel.open` 要求 user gesture）
- 对比请求采用 fire-and-forget 模式，不等待结果，直接关闭 popup
- 关闭 popup 避免遮挡侧边栏

---

### 3. background.js — 后台 Service Worker

**职责**: 任务编排 + 外部 API 调用

| 功能 | 实现 |
|------|------|
| 标签页列表 | `chrome.tabs.query` → 过滤 http/https → 返回 id/title/url/favIconUrl |
| 内容提取 | `extractFromTab()`: 先尝试 `sendMessage`，失败则 `scripting.executeScript` 注入 content.js 后重试 |
| 提示词构建 | `buildComparisonPrompt()`: 组装多源内容 + 结构化格式要求 |
| AI 调用 | `callDeepSeek()`: POST 到 `api.deepseek.com/v1/chat/completions`，model=deepseek-chat |
| 报告存储 | 写入 `chrome.storage.local.currentReport`，维护最近 50 条 history |
| 状态管理 | loading 标志位，协调 popup → sidepanel 的 UI 状态切换 |

**错误处理**:
- 内容提取失败 → 注入脚本重试
- 有效页面不足 2 个 → 抛出带详细错误信息的异常
- API 调用失败 → 透传 HTTP 状态码和响应体

---

### 4. content.js — 内容提取脚本

**职责**: 从任意网页提取结构化内容

**提取字段**:

| 字段 | 来源 | 策略 |
|------|------|------|
| title | `document.title` | 直接获取 |
| metaDescription | `<meta name="description">` / `og:description` | 优先标准 meta |
| url | `window.location.href` | 直接获取 |
| content | 正文区域文字 | 优先 `<article>`/`<main>`/`.post-content` 等语义标签，fallback 到 body。裁剪到 3000 字符 |
| keyData.prices | 价格信息 | 正则匹配 ¥/€/$ 符号 + 数字组合 |
| keyData.specs | 规格参数 | 提取 `<table>` 中双列表格（key: value） |
| keyData.ratings | 评分信息 | 正则匹配「X 分」「X 星」「rating X」 |
| keyData.dates | 日期信息 | 正则匹配 ISO 日期 / 中文日期 |

**内容清洗**: 自动移除 script、style、nav、header、footer、sidebar、广告、评论区、社交分享按钮、推荐内容等非正文元素。

**长度控制**: 每个页面正文截取 3000 字符，确保多页面对比不超出 AI token 限制。

---

### 5. sidepanel.js — 侧边栏（报告展示）

**职责**: 展示 AI 生成的对比报告

**状态管理**:

| 状态 | 触发条件 | UI |
|------|------|------|
| 空状态 | 无历史报告，无进行中的对比 | 显示使用步骤引导 |
| 加载中 | `storage.local.loading === true` | 显示 spinner + 进度文字 |
| 报告展示 | `storage.local.currentReport` 更新 | 渲染 Markdown 报告 |
| 错误状态 | API 调用失败等 | 显示错误信息 + 重试按钮 |

**报告渲染**: 自实现轻量 Markdown → HTML 转换器，支持：
- 标题（H1-H4）
- 表格（含表头 + 斑马纹 hover）
- 有序/无序列表
- 加粗、斜体、行内代码
- 代码块、引用块
- 链接（新标签页打开）
- 分割线

**交互功能**:
- 复制报告（Markdown 文本到剪贴板）
- 分享报告（纯文本复制，MVP 无服务端）
- Toast 提示反馈

---

### 6. DeepSeek AI 提示词设计

**System Prompt**: 「你是一个专业的研究对比助手，擅长从多个信息源中提取关键信息并进行公正、深度的对比分析...」

**User Prompt 结构**:
```
[来源 1-N 的页面内容]
---
[用户自定义对比重点]

请生成：
1. 对比总览（摘要）
2. 关键维度对比表（5-8 个维度 × N 个对象）
3. 各自优势（每个对象 3-5 条）
4. 各自劣势/风险（每个对象 2-4 条）
5. 关键矛盾点（标注来源间冲突 + 归因分析）
6. 综合建议（场景化推荐）
7. 信息来源（带链接的引用列表）
```

**模型参数**:
- model: `deepseek-chat`
- temperature: 0.3（保证一致性和准确性）
- max_tokens: 4096

**成本**: 每次对比约 ¥0.02-0.05（DeepSeek 极低定价）

---

## 数据存储

使用 `chrome.storage.local`（客户端存储，不上传服务器）：

| Key | 类型 | 说明 |
|------|------|------|
| apiKey | string | DeepSeek API Key（仅本地存储） |
| currentReport | object | 当前展示的报告 `{id, query, sources, report, createdAt}` |
| loading | boolean | 是否正在生成报告 |
| history | array | 最近 50 条历史报告 |

---

## 当前限制（MVP 已知不足）

| 限制 | 影响 | 优先级 |
|------|------|------|
| 不跟踪页面内链接 | 只读当前页面文字，不入详情页 | P1 |
| 不自动搜索补充信息 | 完全依赖用户打开的标签页 | P1 |
| 每页截断 3000 字符 | 长文章可能丢失关键信息 | P2 |
| 无服务端存储 | 报告不支持 URL 分享 | P2 |
| 仅支持 DeepSeek | 用户必须注册 DeepSeek 并充值 | P2 |
| 无多语言 | UI 仅中文 | P3 |
| 无导出 PDF | 仅支持复制文本 | P3 |
| 无历史管理 | 历史无搜索/删除/收藏 | P3 |
| 无用户系统 | 无账号、无多设备同步 | 未来 |

---

## 技术栈

| 层 | 选型 | 原因 |
|------|------|------|
| 运行环境 | Chrome Extension MV3 | 浏览器原生能力（侧边栏、标签页、脚本注入） |
| 前端 | Vanilla HTML/CSS/JS | MVP 零依赖，加载快，无构建步骤 |
| AI 引擎 | DeepSeek API (deepseek-chat) | 中文能力强，极低价格（¥0.14/百万 input token） |
| 存储 | chrome.storage.local | 免费，客户端持久化 |

无 npm 依赖，无构建工具。所有代码直接手写。

---

## 文件清单

```
deep-compare/
├── manifest.json         # 37 行 — 插件声明
├── background.js         # 197 行 — 任务编排 + API 调用
├── content.js            # 144 行 — 网页内容提取
├── popup.html            # 69 行 — 弹窗结构
├── popup.css             # 293 行 — 弹窗样式（暗色主题）
├── popup.js              # 195 行 — 弹窗交互逻辑
├── sidepanel.html        # 68 行 — 侧边栏结构
├── sidepanel.css         # 364 行 — 侧边栏样式 + 报告排版
├── sidepanel.js          # 244 行 — 报告渲染 + Markdown 转换
└── icons/                # 16/48/128px 占位图标
───────────────────────────
总计: 1627 行代码，12 个文件，零外部依赖
```

---

## V2 规划方向（待评估）

1. **深度搜索**: 提取页面内链接 → 自动跟进详情页 → 汇总更多信息
2. **自动搜索**: 用户只需输入对比主题，插件自动搜索相关网页
3. **多模型支持**: 支持 OpenAI / Claude / 本地模型
4. **报告云端存储**: 生成分享链接，支持协作
5. **导出 PDF/图片**: 适合社交媒体分享
6. **Chrome Web Store 上架**: 正式发布，获取自然流量
7. **订阅付费**: 免费用户每日 3 次，付费 $5-9/月 无限制

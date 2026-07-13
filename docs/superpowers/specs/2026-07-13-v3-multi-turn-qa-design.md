# Deep Compare V3 — 多轮追问 设计文档

> 状态: 已确认 · 日期: 2026-07-13 · 基于: SPEC.md (V1) + V2 研究伙伴设计

---

## 1. 设计目标

在 V2「研究伙伴」（报告 + 缺口面板 + 迭代更新）基础上，增加多轮追问能力。用户阅读报告后可直接在侧边栏内追问，AI 携带完整报告上下文回答，支持建议追问、对话持久化。

**V2 → V3 核心变化：**

| 维度 | V2 | V3 |
|------|------|------|
| 报告交互 | 只读 | **可追问** |
| 用户参与 | 通过「帮我搜」补充来源 | **直接对话追问细节** |
| AI 角色 | 生成报告 + 评估缺口 | **持续参与对话** |

---

## 2. 用户故事

### 故事 A：追问报告细节

> 小张看到对比报告说「小米 15 续航优于 iPhone 16」，但没给具体数据。他在报告下方的追问区输入「续航差多少小时？」，AI 回复：「根据来源①，小米 15 续航约 10 小时；来源②未提供 iPhone 16 具体续航。建议搜索续航实测数据补充。」小张点「帮我搜」打开 Google。

### 故事 B：建议追问引导

> 报告生成后，追问区上方出现 3 个建议追问：「续航实测数据是多少？」「散热对比怎么样？」「拍照人像模式哪个好？」。小李点第一个，AI 立即回答。回答后建议追问消失，小李继续自己输入新问题。

### 故事 C：多轮深入

> 小王连续追问 5 轮：从续航 → 到发热 → 到拍照 → 到售后 → 到购买建议。AI 每轮都携带之前的对话上下文，回答越来越精准。对话历史保存在报告中，关闭侧边栏后重新打开仍然可见。

---

## 3. UI 设计

### 3.1 追问区布局（在缺口面板下方）

```
╔═════════════════════════════════╗
║  📊 报告标题                    ║
║  来源标签...                     ║
║  ─────────────────────────────  ║
║  ...报告正文...                  ║
║  ─────────────────────────────  ║
║  🔍 信息完整性检查               ║
║  🔴 续航 缺失  [🔍帮我搜]       ║
║  🟢 性能 充分                   ║
║  ████████░░ 67%                ║
║  ══════════════════════════════ ║
║                                 ║
║  💡 建议追问                    ║
║  [续航实测数据] [散热对比] [拍照] ║
║                                 ║
║  💬 对话                         ║
║  ┌────────────────────────────┐ ║
║  │          🙋 续航有实测数据吗？│ ║
║  │                                 │ ║
║  │ 🤖 根据当前3个来源...          │ ║
║  │    建议搜索「续航实测」补充。   │ ║
║  └────────────────────────────┘ ║
║                                 ║
║  ┌───────────────────────────┐  ║
║  │ 输入追问...           [发送]│  ║
║  └───────────────────────────┘  ║
╚═════════════════════════════════╝
```

### 3.2 消息样式

| 元素 | 用户消息 | AI 消息 |
|------|------|------|
| 对齐 | 右 | 左 |
| 头像 | 🙋 | 🤖 |
| 背景 | #1e2746 + #6366f1 边框 | #1e293b + #334155 边框 |
| 圆角 | 12px 12px 4px 12px | 12px 12px 12px 4px |
| 最大宽度 | 80% | 85% |
| 内容格式 | 纯文本 | Markdown 渲染 |

### 3.3 建议追问

- 3 个 tag，排在追问区上方
- 点击 tag = 自动发送该追问
- 发送过追问后，建议追问区自动隐藏
- 报告更新后，重新显示新的建议追问

### 3.4 状态机

| 事件 | followUpSection | suggestedQuestions |
|------|:--:|:--:|
| 无报告 | hidden | — |
| 新报告加载 | visible | visible |
| 用户发送第 1 条追问 | visible | hidden |
| 报告更新 | visible | visible（新建议） |
| 侧边栏关闭后重开 | 恢复上次状态 | 同左 |

---

## 4. 数据模型

### 4.1 存储

对话存储在 `currentReport` 内的 `conversation` 数组：

```json
{
  "currentReport": {
    "id": "l2k9x3m1",
    "query": "iPhone 16 vs 小米 15",
    "sources": [...],
    "report": "...markdown...",
    "createdAt": "2026-07-13T10:00:00Z",

    "conversation": [
      { "role": "user", "content": "续航方面有实测数据吗？", "ts": "..." },
      { "role": "assistant", "content": "根据当前3个来源...", "ts": "..." }
    ],

    "suggestedQuestions": [
      "续航实测数据是多少？",
      "散热和发热控制对比如何？",
      "拍照方面的人像模式表现？"
    ]
  }
}
```

### 4.2 对话上限

- 最多保留 20 轮（40 条消息）
- 超出时截断最早的 2 轮（4 条消息）
- 确保 DeepSeek 上下文不溢出

### 4.3 建议追问存储

- 来自初次报告的 GAP_JSON 中的 `followUpQuestions` 字段
- 报告更新后，`updateReport` 流程也会生成新的建议追问
- 存储在 `currentReport.suggestedQuestions`

---

## 5. 后台处理

### 5.1 新增 handler

```js
// background.js
if (request.action === 'followUp') {
  handleFollowUp(request.question, request.conversation, request.reportText)
    .then(sendResponse)
    .catch(err => sendResponse({ success: false, error: err.message }));
  return true;
}
```

### 5.2 Prompt 设计

```
System: 你是一个研究助理。用户在追问一份对比报告的细节。
你有报告的完整上下文。请基于报告内容回答问题。

规则：
1. 优先引用报告中的具体信息
2. 如果报告中信息不足，诚实说明，并建议用户搜索什么关键词
3. 回答简洁，2-4 段为宜，不要重复整份报告
4. 如果用户的问题与报告无关，礼貌引导回对比主题

对话历史：
{conversationHistory}

原始报告：
{reportText}

当前问题：{question}
```

### 5.3 处理函数

```js
async function handleFollowUp(question, conversation, reportText) {
  const { apiKey } = await chrome.storage.local.get(['apiKey']);

  const historyText = conversation.map(m =>
    (m.role === 'user' ? '用户: ' : '助手: ') + m.content
  ).join('\n\n');

  const prompt = `你是一个研究助理...

对话历史：
${historyText}

原始报告：
${reportText}

当前问题：${question}`;

  const answer = await callDeepSeek(prompt, apiKey);
  return { success: true, answer };
}
```

---

## 6. 建议追问生成

### 6.1 修改初次报告 prompt

在 `buildComparisonPrompt` 的 GAP_JSON 要求中追加：

```
7. 在 GAP_JSON 中额外包含 "followUpQuestions" 字段：
   一个包含 3 个字符串的数组，每个字符串是一个建议追问（中文，不超过 20 字）。
   这些追问应基于报告中信息最不足或最值得深挖的维度。
```

GAP_JSON 变为：

```json
{
  "dimensions": [...],
  "completeness": 67,
  "followUpQuestions": ["续航实测数据？", "散热对比？", "拍照人像模式？"]
}
```

### 6.2 报告更新时也生成新建议

`updateReport` 的 prompt 同样要求输出 `followUpQuestions`。

---

## 7. 侧边栏实现

### 7.1 新增 DOM 结构

```html
<div id="followUpSection" class="followup-section hidden">
  <div id="followUpMessages" class="followup-messages"></div>
  <div id="suggestedQuestions" class="suggested-questions hidden">
    <span class="suggested-label">建议追问</span>
    <div id="suggestedTags" class="suggested-tags"></div>
  </div>
  <div class="followup-input-row">
    <input type="text" id="followUpInput" class="followup-input"
           placeholder="输入追问...">
    <button id="followUpSendBtn" class="btn-send">发送</button>
  </div>
</div>
```

### 7.2 核心函数

| 函数 | 职责 |
|------|------|
| `showFollowUp(report)` | 显示追问区，渲染对话历史 + 建议追问 |
| `hideFollowUp()` | 隐藏追问区 |
| `sendFollowUp(question)` | 发送追问：追加消息 → 调 background → 追加回复 → 重渲染 |
| `renderConversation(messages)` | 渲染消息列表为 HTML |
| `renderSuggestedQuestions(questions)` | 渲染建议追问 tags |

### 7.3 发送流程

```
用户输入或点击建议追问
  → 空内容/正在等待 → 忽略
  → 用户消息追加到 conversation[]
  → 渲染 + 显示 loading
  → chrome.runtime.sendMessage({ action: 'followUp', ... })
  → AI 回复追加到 conversation[]
  → 渲染 + 滚动到底部
  → 清空输入框 + 聚焦
  → 隐藏建议追问区
```

### 7.4 集成到现有流程

**`showReport()` 修改：**
- 报告渲染完成后，调用 `showFollowUp(report)`
- 渲染已有的 `conversation`（如果有）
- 渲染 `suggestedQuestions`（如果有，且用户还没发过追问）

**`loadReport()` 修改：**
- 加载报告后，同步渲染追问区

**`showEmpty()` 修改：**
- 隐藏追问区

---

## 8. CSS 新增样式

```css
.followup-section { margin-top: 24px; border-top: 1px solid #1e293b; padding-top: 16px; }
.followup-messages { max-height: 400px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; margin-bottom: 16px; }
.followup-msg { display: flex; gap: 8px; }
.msg-user { flex-direction: row-reverse; }
.msg-ai { flex-direction: row; }
.msg-avatar { width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; flex-shrink: 0; }
.bubble-user { background: #1e2746; border: 1px solid #6366f1; border-radius: 12px 12px 4px 12px; padding: 10px 14px; max-width: 80%; font-size: 13px; color: #e2e8f0; }
.bubble-ai { background: #1e293b; border: 1px solid #334155; border-radius: 12px 12px 12px 4px; padding: 10px 14px; max-width: 85%; font-size: 13px; color: #cbd5e1; }
.bubble-ai p { margin: 4px 0; }
.bubble-ai ul, .bubble-ai ol { padding-left: 16px; margin: 4px 0; }
.bubble-ai li { margin: 2px 0; }
.bubble-ai strong { color: #f1f5f9; }
.bubble-ai a { color: #818cf8; }
.bubble-ai code { background: #0f172a; padding: 1px 4px; border-radius: 3px; font-size: 11px; }
.suggested-questions { margin-bottom: 12px; }
.suggested-label { font-size: 11px; color: #64748b; margin-right: 8px; }
.suggested-tags { display: inline-flex; flex-wrap: wrap; gap: 6px; }
.suggested-tag { padding: 5px 10px; border-radius: 14px; background: #1e2746; border: 1px solid #6366f1; color: #c7d2f7; font-size: 11px; cursor: pointer; transition: all 0.15s; }
.suggested-tag:hover { background: #273359; border-color: #818cf8; }
.followup-input-row { display: flex; gap: 8px; }
.followup-input { flex: 1; padding: 10px 14px; background: #1e293b; border: 1px solid #334155; border-radius: 8px; color: #e2e8f0; font-size: 13px; outline: none; }
.followup-input:focus { border-color: #6366f1; }
.followup-input::placeholder { color: #475569; }
.btn-send { padding: 10px 18px; border-radius: 8px; border: none; background: linear-gradient(135deg, #6366f1, #8b5cf6); color: white; font-weight: 600; font-size: 13px; cursor: pointer; white-space: nowrap; transition: opacity 0.15s; }
.btn-send:hover { opacity: 0.9; }
.btn-send:disabled { opacity: 0.4; cursor: not-allowed; }
.msg-loading .bubble-ai { animation: pulse 1.5s ease-in-out infinite; }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
```

---

## 9. 文件改动汇总

| 文件 | 新增行 | 修改行 | 说明 |
|------|------|------|------|
| `sidepanel.html` | +15 | 0 | 追问区 DOM |
| `sidepanel.css` | +95 | 0 | 消息气泡 + 建议追问 + 输入框 |
| `sidepanel.js` | +130 | ~10 | showFollowUp/sendFollowUp/render + 集成到现有流程 |
| `background.js` | +60 | ~5 | followUp handler + 修改 prompt 加 followUpQuestions |
| **总计** | **+300** | **~15** | |

零新文件，纯增量改动。

---

## 10. 兼容性

- 完全兼容 V1/V2。无追问数据 = 追问区隐藏
- 旧报告（无 `conversation` 字段）→ showFollowUp 检测到空数组 → 只显示输入框和建议追问，对话区为空

---

## 11. 不做的

- 追问触发自动搜索（搜索仍通过「帮我搜」手动触发）
- 追问生成新的缺口分析
- 追问中的多模态（图片/文件上传）
- 对话导出

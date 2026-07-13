# Deep Compare V3 — 多轮追问 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在侧边栏报告下方增加追问对话区，支持多轮 Q&A + 建议追问，AI 携带完整报告上下文回答。

**Architecture:** 增量修改 4 个文件。sidepanel.html 加 DOM，sidepanel.css 加样式，sidepanel.js 加追问逻辑和渲染，background.js 加 followUp handler 和 prompt 扩展。追问数据存在 `currentReport.conversation[]`，通过 `chrome.storage.local` 持久化。

**Tech Stack:** Chrome Extension MV3 · Vanilla JS/HTML/CSS · DeepSeek API · 零外部依赖

## Global Constraints

- 零外部依赖（不引入任何 npm 包或 CDN 库）
- 完全向后兼容 V1/V2（无 conversation 字段 = 追问区隐藏）
- 暗色主题（bg: #0f172a, 主色: #6366f1, 用户气泡: #1e2746, AI 气泡: #1e293b）
- 中文 UI
- 对话上限 20 轮（40 条消息）
- 所有存储通过 chrome.storage.local
- 文件级隔离：追问功能代码集中在 sidepanel.js 的新增函数中，不破坏现有逻辑

---

## File Map

| 文件 | V3 改动 | 说明 |
|------|------|------|
| `sidepanel.html` | +15 行 | 追问区 DOM（followUpSection） |
| `sidepanel.css` | +95 行 | 消息气泡 + 建议追问 + 输入框 |
| `sidepanel.js` | +130 行, ~8 行修改 | 追问逻辑 + 集成到现有流程 |
| `background.js` | +60 行, ~3 行修改 | followUp handler + prompt 扩展 |

---

### Task 1: sidepanel.html — 添加追问区 DOM

**Files:**
- Modify: `sidepanel.html:78-79`

**Interfaces:**
- Produces: 5 个新 DOM ID：`followUpSection`, `followUpMessages`, `suggestedQuestions`, `suggestedTags`, `followUpInput`, `followUpSendBtn`

- [ ] **Step 1: 在 gapPanel 闭合后、reportContainer 闭合前插入追问区 HTML**

在 `sidepanel.html` 第 78 行 `</div>` (gapPanel 的闭合标签) 之后、第 79 行 `</div>` (reportContainer 的闭合标签) 之前，插入：

```html
    <!-- Follow-up Q&A Section -->
    <div id="followUpSection" class="followup-section hidden">
      <div id="followUpMessages" class="followup-messages"></div>
      <div id="suggestedQuestions" class="suggested-questions hidden">
        <span class="suggested-label">💡 建议追问</span>
        <div id="suggestedTags" class="suggested-tags"></div>
      </div>
      <div class="followup-input-row">
        <input type="text" id="followUpInput"
               class="followup-input"
               placeholder="输入追问...">
        <button id="followUpSendBtn" class="btn-send">发送</button>
      </div>
    </div>
```

- [ ] **Step 2: 验证 DOM 结构**

重新加载插件，打开侧边栏，在 DevTools Console 执行：
```js
document.getElementById('followUpSection') !== null  // true
document.getElementById('followUpInput') !== null     // true
document.getElementById('followUpSendBtn') !== null   // true
```

- [ ] **Step 3: Commit**

```bash
git add sidepanel.html
git commit -m "feat: add follow-up Q&A section DOM"
```

---

### Task 2: sidepanel.css — 添加追问区样式

**Files:**
- Modify: `sidepanel.css` (before `/* Utility */`)

**Interfaces:**
- Consumes: CSS class names from Task 1: `.followup-section`, `.followup-messages`, `.followup-msg`, `.msg-user`, `.msg-ai`, `.msg-avatar`, `.bubble-user`, `.bubble-ai`, `.suggested-questions`, `.suggested-tag`, `.followup-input-row`, `.followup-input`, `.btn-send`

- [ ] **Step 1: 在 `/* Utility */` 之前插入所有 V3 样式**

读取 sidepanel.css，找到 `/* Utility */`，在它之前插入：

```css
/* Follow-up Q&A */
.followup-section {
  margin-top: 24px;
  border-top: 1px solid #1e293b;
  padding-top: 16px;
}

.followup-messages {
  max-height: 400px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 16px;
}

.followup-msg {
  display: flex;
  gap: 8px;
}

.msg-user {
  flex-direction: row-reverse;
}

.msg-ai {
  flex-direction: row;
}

.msg-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  flex-shrink: 0;
  background: #1e293b;
}

.bubble-user {
  background: #1e2746;
  border: 1px solid #6366f1;
  border-radius: 12px 12px 4px 12px;
  padding: 10px 14px;
  max-width: 80%;
  font-size: 13px;
  color: #e2e8f0;
}

.bubble-ai {
  background: #1e293b;
  border: 1px solid #334155;
  border-radius: 12px 12px 12px 4px;
  padding: 10px 14px;
  max-width: 85%;
  font-size: 13px;
  color: #cbd5e1;
}

.bubble-ai p {
  margin: 4px 0;
}

.bubble-ai ul,
.bubble-ai ol {
  padding-left: 16px;
  margin: 4px 0;
}

.bubble-ai li {
  margin: 2px 0;
}

.bubble-ai strong {
  color: #f1f5f9;
}

.bubble-ai a {
  color: #818cf8;
}

.bubble-ai code {
  background: #0f172a;
  padding: 1px 4px;
  border-radius: 3px;
  font-size: 11px;
}

.suggested-questions {
  margin-bottom: 12px;
}

.suggested-label {
  font-size: 11px;
  color: #64748b;
  margin-right: 8px;
}

.suggested-tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.suggested-tag {
  padding: 5px 10px;
  border-radius: 14px;
  background: #1e2746;
  border: 1px solid #6366f1;
  color: #c7d2f7;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s;
}

.suggested-tag:hover {
  background: #273359;
  border-color: #818cf8;
}

.followup-input-row {
  display: flex;
  gap: 8px;
}

.followup-input {
  flex: 1;
  padding: 10px 14px;
  background: #1e293b;
  border: 1px solid #334155;
  border-radius: 8px;
  color: #e2e8f0;
  font-size: 13px;
  outline: none;
}

.followup-input:focus {
  border-color: #6366f1;
}

.followup-input::placeholder {
  color: #475569;
}

.btn-send {
  padding: 10px 18px;
  border-radius: 8px;
  border: none;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  color: white;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 0.15s;
}

.btn-send:hover {
  opacity: 0.9;
}

.btn-send:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.msg-loading .bubble-ai {
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
```

- [ ] **Step 2: 验证 CSS 语法**

```bash
# 确认文件末尾大括号匹配，无语法错误
node -e "require('fs').readFileSync('sidepanel.css','utf8').split('{').length"  # 左右花括号数
```

- [ ] **Step 3: Commit**

```bash
git add sidepanel.css
git commit -m "feat: add follow-up Q&A chat styles"
```

---

### Task 3: background.js — followUp handler + prompt 扩展

**Files:**
- Modify: `background.js:53-58` (add handler), `background.js:311-312` (add followUpQuestions to prompt), `background.js:190-210` (add `handleFollowUp` function)

**Interfaces:**
- Consumes: `callDeepSeek(prompt, apiKey)` (existing)
- Produces: `handleFollowUp(question, conversation, reportText)` → `{ success, answer }`; modified `buildComparisonPrompt` output includes `followUpQuestions`

- [ ] **Step 1: 在 `chrome.runtime.onMessage` 中添加 `followUp` handler**

在 `updateReport` handler 之后（约第 58 行），添加：

```js
  if (request.action === 'followUp') {
    handleFollowUp(request.question, request.conversation, request.reportText)
      .then(sendResponse)
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
```

- [ ] **Step 2: 添加 `handleFollowUp` 函数**

在 `updateReport` 函数之后、`buildComparisonPrompt` 之前（约第 250 行），添加：

```js
// Handle follow-up questions with full report context
async function handleFollowUp(question, conversation, reportText) {
  const { apiKey } = await chrome.storage.local.get(['apiKey']);
  if (!apiKey) throw new Error('请先配置 API Key');

  // Build conversation history text
  var historyText = '';
  if (conversation && conversation.length > 0) {
    historyText = conversation.map(function(m) {
      return (m.role === 'user' ? '用户: ' : '助手: ') + m.content;
    }).join('\n\n');
  }

  var prompt = '你是一个研究助理。用户在追问一份对比报告的细节。\n' +
    '你有报告的完整上下文。请基于报告内容回答问题。\n\n' +
    '规则：\n' +
    '1. 优先引用报告中的具体信息\n' +
    '2. 如果报告中信息不足，诚实说明，并建议用户搜索什么关键词\n' +
    '3. 回答简洁，2-4 段为宜，不要重复整份报告\n' +
    '4. 如果用户的问题与报告无关，礼貌引导回对比主题\n\n' +
    (historyText ? '对话历史：\n' + historyText + '\n\n' : '') +
    '原始报告：\n' + reportText + '\n\n' +
    '当前问题：' + question;

  return await callDeepSeek(prompt, apiKey);
}
```

- [ ] **Step 3: 修改 `buildComparisonPrompt` 加 `followUpQuestions`**

在 prompt 要求 #6（GAP_JSON 格式说明）的末尾，`JSON 必须严格合法，不要包含换行（放在一行）。` 之后、闭合反引号之前，追加：

```
7. 在 GAP_JSON 中额外包含 "followUpQuestions" 字段：
   一个包含 3 个字符串的数组，每个字符串是一个建议追问（中文，不超过 20 字）。
   这些追问应基于报告中信息最不足或最值得深挖的维度。
```

- [ ] **Step 4: 验证语法**

```bash
node --check background.js && echo "OK"
```

- [ ] **Step 5: Commit**

```bash
git add background.js
git commit -m "feat: add followUp handler and followUpQuestions to prompt"
```

---

### Task 4: sidepanel.js — 追问核心逻辑

**Files:**
- Modify: `sidepanel.js` — 新增 4 个函数 + 获取新 DOM 元素引用

**Interfaces:**
- Consumes: DOM IDs from Task 1, CSS classes from Task 2, `followUp` action from Task 3, `renderMarkdown(md)` (existing), `escapeHtml()`, `escapeAttr()` (existing), `showToast()` (existing)
- Produces: `showFollowUp(report)`, `hideFollowUp()`, `sendFollowUp(question)`, `renderConversation(messages)`, `renderSuggestedQuestions(questions)`

- [ ] **Step 1: 在 DOMContentLoaded 回调顶部获取新 DOM 元素引用**

在 `const dismissAlertBtn = ...` 之后添加：

```js
  const followUpSection = document.getElementById('followUpSection');
  const followUpMessages = document.getElementById('followUpMessages');
  const suggestedQuestions = document.getElementById('suggestedQuestions');
  const suggestedTags = document.getElementById('suggestedTags');
  const followUpInput = document.getElementById('followUpInput');
  const followUpSendBtn = document.getElementById('followUpSendBtn');
  let followUpPending = false;  // Prevent double-send
```

- [ ] **Step 2: 在 `showNewSourceAlert` 函数之前添加追问核心函数**

找到 `function showNewSourceAlert` 的定义位置，在它之前插入以下 4 个函数：

```js
  // --- Follow-up Q&A ---

  function showFollowUp(report) {
    followUpSection.classList.remove('hidden');

    // Render conversation history
    var conv = report.conversation || [];
    followUpMessages.innerHTML = renderConversation(conv);
    if (conv.length > 0) {
      followUpMessages.scrollTop = followUpMessages.scrollHeight;
    }

    // Render suggested questions
    var questions = report.suggestedQuestions || [];
    if (questions.length > 0 && conv.length === 0) {
      suggestedQuestions.classList.remove('hidden');
      suggestedTags.innerHTML = questions.map(function(q) {
        return '<span class="suggested-tag">' + escapeHtml(q) + '</span>';
      }).join('');
    } else {
      suggestedQuestions.classList.add('hidden');
    }
  }

  function hideFollowUp() {
    followUpSection.classList.add('hidden');
    followUpMessages.innerHTML = '';
    suggestedQuestions.classList.add('hidden');
    followUpInput.value = '';
  }

  async function sendFollowUp(question) {
    if (!question || !question.trim()) return;
    if (followUpPending) return;
    followUpPending = true;

    question = question.trim();
    followUpInput.value = '';
    followUpSendBtn.disabled = true;

    // Get current report
    var data = await chrome.storage.local.get(['currentReport']);
    var report = data.currentReport;
    if (!report) { followUpPending = false; return; }

    // Append user message
    var conv = report.conversation || [];
    conv.push({ role: 'user', content: question, ts: new Date().toISOString() });
    // Enforce 40-message limit (20 rounds)
    if (conv.length > 40) conv = conv.slice(-40);

    // Save and render
    report.conversation = conv;
    await chrome.storage.local.set({ currentReport: report });
    suggestedQuestions.classList.add('hidden');
    followUpMessages.innerHTML = renderConversation(conv);

    // Add loading placeholder
    var loadingHtml = '<div class="followup-msg msg-ai msg-loading">' +
      '<div class="msg-avatar">🤖</div>' +
      '<div class="bubble-ai">...</div></div>';
    followUpMessages.insertAdjacentHTML('beforeend', loadingHtml);
    followUpMessages.scrollTop = followUpMessages.scrollHeight;

    try {
      // Call background
      var result = await chrome.runtime.sendMessage({
        action: 'followUp',
        question: question,
        conversation: conv.slice(0, -1),  // Don't include the just-added user msg
        reportText: report.report || ''
      });

      // Remove loading, append AI response
      conv.push({ role: 'assistant', content: result.answer || result, ts: new Date().toISOString() });
      report.conversation = conv;
      await chrome.storage.local.set({ currentReport: report });
      followUpMessages.innerHTML = renderConversation(conv);
    } catch (err) {
      conv.push({ role: 'assistant', content: '回答失败: ' + (err.message || '未知错误'), ts: new Date().toISOString() });
      report.conversation = conv;
      await chrome.storage.local.set({ currentReport: report });
      followUpMessages.innerHTML = renderConversation(conv);
    } finally {
      followUpPending = false;
      followUpSendBtn.disabled = false;
      followUpInput.focus();
      followUpMessages.scrollTop = followUpMessages.scrollHeight;
    }
  }

  function renderConversation(messages) {
    if (!messages || messages.length === 0) return '';
    return messages.map(function(m) {
      var isUser = m.role === 'user';
      return '<div class="followup-msg ' + (isUser ? 'msg-user' : 'msg-ai') + '">' +
        '<div class="msg-avatar">' + (isUser ? '🙋' : '🤖') + '</div>' +
        '<div class="msg-bubble ' + (isUser ? 'bubble-user' : 'bubble-ai') + '">' +
        (isUser ? escapeHtml(m.content) : renderMarkdown(m.content)) +
        '</div></div>';
    }).join('');
  }
```

- [ ] **Step 3: 添加事件监听器**

在 `dismissAlertBtn.addEventListener` 之后添加：

```js
  // Follow-up input handlers
  followUpSendBtn.addEventListener('click', function() {
    sendFollowUp(followUpInput.value);
  });

  followUpInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      sendFollowUp(followUpInput.value);
    }
  });

  // Suggested question tags
  suggestedTags.addEventListener('click', function(e) {
    var tag = e.target.closest('.suggested-tag');
    if (tag) sendFollowUp(tag.textContent);
  });
```

- [ ] **Step 4: 验证语法**

```bash
node --check sidepanel.js && echo "OK"
```

- [ ] **Step 5: Commit**

```bash
git add sidepanel.js
git commit -m "feat: add follow-up Q&A core logic"
```

---

### Task 5: sidepanel.js — 集成到现有流程

**Files:**
- Modify: `sidepanel.js` — `showReport()`, `loadReport()`, `showEmpty()`

**Interfaces:**
- Consumes: `showFollowUp(report)`, `hideFollowUp()` from Task 4
- Produces: 修改后的 `showReport`, `loadReport`, `showEmpty`

- [ ] **Step 1: 在 `showReport` 末尾添加 `showFollowUp` 调用**

找到 `showReport` 函数，在 `renderGapPanel(gapData);` 之后、`startPolling();` 之前，添加：

```js
    // Show follow-up Q&A
    showFollowUp(report);
```

- [ ] **Step 2: 在 `showEmpty` 中添加 `hideFollowUp` 调用**

在 `showEmpty` 函数中，`stopPolling()` 之后添加：

```js
    hideFollowUp();
```

- [ ] **Step 3: 在 `loadReport` 中确保追问区正确初始化**

`loadReport` 中 `showReport` 已经在调用 `showFollowUp`，无需额外改动。验证：有 conversation 时追问区显示历史消息，无 conversation 时显示建议追问。

- [ ] **Step 4: 验证语法**

```bash
node --check sidepanel.js && echo "OK"
```

- [ ] **Step 5: Commit**

```bash
git add sidepanel.js
git commit -m "feat: integrate follow-up Q&A into report lifecycle"
```

---

### Task 6: 集成测试

**Files:**
- 测试所有修改的文件

- [ ] **Step 1: 测试基本追问**

1. 刷新插件
2. 生成一份对比报告
3. 确认报告下方出现追问区 + 建议追问
4. 输入问题「详细说说性能对比」→ 回车
5. 确认 AI 回复出现在对话区，且引用报告内容
6. 确认建议追问在第一次追问后隐藏

- [ ] **Step 2: 测试建议追问**

1. 生成新报告
2. 点击一个建议追问 tag
3. 确认自动发送，AI 回复出现在对话区
4. 建议追问区隐藏

- [ ] **Step 3: 测试对话持久化**

1. 追问 3 轮后关闭侧边栏
2. 重新打开侧边栏（点插件图标生成新报告，侧边栏自动开）
3. 点「复制报告」→ 之前的对话应该还在 storage 中... 
   注：新报告会覆盖 currentReport。要验证对话持久化，需要：
   - 追问后关闭侧边栏但不生成新报告
   - 通过其他方式打开侧边栏（如右键扩展 → 检查视图）
   - 或通过 storage 验证 conversation 已保存

- [ ] **Step 4: 测试报告更新后追问区重置**

1. 生成报告 → 追问 2 轮
2. 通过「帮我搜」+「更新报告」更新报告
3. 确认追问区显示新的建议追问
4. 确认之前的对话历史保留

- [ ] **Step 5: 测试边界情况**

- 空输入发送 → 应忽略
- 快速连续点击发送 → 第二次应被 `followUpPending` 阻止
- AI 返回错误 → 应显示「回答失败: ...」
- 对话超过 40 条消息 → 应截断

- [ ] **Step 6: 修复发现的问题并提交**

```bash
git add -A
git commit -m "test: V3 integration tests, edge case fixes"
```

# Deep Compare V2 — 研究伙伴 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 Deep Compare 从一次性对比工具升级为研究伙伴——报告末尾展示信息缺口面板，用户可一键搜索补充来源，插件感知新标签页并支持迭代更新报告。

**Architecture:** 在现有 V1 代码上增量修改。不新增文件，不改 manifest。核心变更在三个文件：background.js（新标签页追踪 + 更新报告 + 缺口 prompt）、sidepanel.js（缺口面板渲染 + 帮我搜 + 更新按钮）、sidepanel.css（缺口面板样式）。数据流：AI 报告末尾附加 `<!--GAP_JSON-->` 注释，sidepanel 提取并渲染缺口面板。

**Tech Stack:** Chrome Extension MV3 · Vanilla JS/HTML/CSS · DeepSeek API · 零外部依赖

## Global Constraints

- 零外部依赖（不引入任何 npm 包或 CDN 库）
- 完全向后兼容 V1（不输入搜索词 = V1 行为）
- 暗色主题（bg: #0f172a, 主色: #6366f1）
- 中文 UI
- Chrome MV3 权限：sidePanel, storage, tabs, scripting
- 所有存储通过 chrome.storage.local

---

## File Map

| 文件 | 职责 | V2 变更 |
|------|------|------|
| `manifest.json` | 插件声明 | **不改** |
| `content.js` | 网页内容提取 | **不改** |
| `popup.html/css/js` | 弹窗交互 | **不改**（V2 popup 不变） |
| `background.js` | 任务编排 + API + 标签页追踪 | **修改** |
| `sidepanel.html` | 侧边栏结构 | **修改**（加缺口面板 DOM + 提示条） |
| `sidepanel.js` | 报告渲染 + 缺口面板 + 交互 | **修改** |
| `sidepanel.css` | 全部样式 | **修改**（加缺口面板 + 进度条 + 提示样式） |

---

### Task 1: sidepanel.html — 添加缺口面板和新来源提示的 DOM 结构

**Files:**
- Modify: `sidepanel.html`

**Interfaces:**
- Produces: 4 个新的 DOM 元素 ID，供 sidepanel.js 引用：`gapPanel`、`newSourceAlert`、`newSourceTitle`、`updateReportBtn`、`dismissAlertBtn`

- [ ] **Step 1: 在 reportContent 后面添加缺口面板容器**

在 `sidepanel.html` 的 `<div id="reportContent" class="report-content"></div>` 之后、`</div>` (reportContainer 闭合) 之前，插入：

```html
    <!-- Gap Analysis Panel -->
    <div id="gapPanel" class="gap-panel hidden">
      <div class="gap-header">
        <h3>🔍 信息完整性检查</h3>
        <div class="completeness-bar">
          <div class="completeness-fill" id="completenessFill"></div>
        </div>
        <span id="completenessText" class="completeness-text"></span>
      </div>
      <div id="gapList" class="gap-list"></div>
    </div>
```

- [ ] **Step 2: 在 reportContainer 内、gapPanel 之前添加新来源提示条**

在 `<div id="reportContent" ...></div>` 之后、刚插入的 `<div id="gapPanel" ...>` 之前，插入：

```html
    <!-- New Source Alert -->
    <div id="newSourceAlert" class="new-source-alert hidden">
      <div class="alert-icon">🆕</div>
      <div class="alert-body">
        <div class="alert-title">检测到新的可能来源</div>
        <div id="newSourceTitle" class="alert-source-title"></div>
      </div>
      <button id="updateReportBtn" class="btn-update">✅ 更新报告</button>
      <button id="dismissAlertBtn" class="btn-dismiss">忽略</button>
    </div>
```

- [ ] **Step 3: 验证 DOM 结构**

在 Chrome 中重新加载插件，打开 sidepanel，打开 DevTools Console 执行：
```js
document.getElementById('gapPanel') !== null  // 应返回 true
document.getElementById('newSourceAlert') !== null  // 应返回 true
document.getElementById('updateReportBtn') !== null  // 应返回 true
```

- [ ] **Step 4: Commit**

```bash
git add sidepanel.html
git commit -m "feat: add gap panel and new source alert DOM structure"
```

---

### Task 2: sidepanel.css — 添加缺口面板、进度条、提示条样式

**Files:**
- Modify: `sidepanel.css`

**Interfaces:**
- Consumes: CSS class names from Task 1: `.gap-panel`, `.gap-header`, `.completeness-bar`, `.completeness-fill`, `.completeness-text`, `.gap-list`, `.gap-item`, `.gap-item.missing`, `.gap-item.contradictory`, `.gap-item.sufficient`, `.new-source-alert`, `.btn-update`, `.btn-dismiss`, `.btn-search`
- Produces: 完整的 V2 样式表

- [ ] **Step 1: 在 `/* Utility */` 之前添加所有 V2 样式**

在 `sidepanel.css` 的 `/* Utility */` 注释行之前插入以下所有样式：

```css
/* Gap Panel */
.gap-panel {
  margin-top: 24px;
  padding: 16px;
  background: #1a2332;
  border-radius: 12px;
  border: 1px solid #1e293b;
}

.gap-header h3 {
  font-size: 15px;
  font-weight: 700;
  color: #f1f5f9;
  margin-bottom: 12px;
}

/* Completeness Bar */
.completeness-bar {
  width: 100%;
  height: 6px;
  background: #1e293b;
  border-radius: 3px;
  margin-bottom: 6px;
  overflow: hidden;
}

.completeness-fill {
  height: 100%;
  background: linear-gradient(90deg, #ef4444, #f59e0b, #22c55e);
  border-radius: 3px;
  transition: width 0.5s ease;
}

.completeness-text {
  font-size: 12px;
  color: #94a3b8;
  display: block;
  margin-bottom: 16px;
}

/* Gap List */
.gap-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gap-item {
  padding: 12px;
  border-radius: 8px;
  border: 1px solid #1e293b;
  background: #0f172a;
}

.gap-item.missing {
  border-left: 3px solid #ef4444;
}

.gap-item.contradictory {
  border-left: 3px solid #f59e0b;
}

.gap-item.sufficient {
  border-left: 3px solid #22c55e;
  opacity: 0.7;
}

.gap-item-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.gap-status-icon {
  font-size: 16px;
  flex-shrink: 0;
}

.gap-dimension-name {
  font-size: 13px;
  font-weight: 600;
  color: #e2e8f0;
}

.gap-status-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: 600;
}

.gap-status-tag.missing {
  background: #451a1a;
  color: #fca5a5;
}

.gap-status-tag.contradictory {
  background: #452c0a;
  color: #fcd34d;
}

.gap-status-tag.sufficient {
  background: #1a3d28;
  color: #86efac;
}

.gap-detail {
  font-size: 12px;
  color: #94a3b8;
  margin: 6px 0;
  line-height: 1.5;
}

.gap-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.gap-actions.collapsed {
  display: none;
}

.btn-search {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #6366f1;
  background: #1e2746;
  color: #c7d2f7;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  transition: all 0.15s;
}

.btn-search:hover {
  background: #273359;
  border-color: #818cf8;
}

.btn-copy-keyword {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid #334155;
  background: #1e293b;
  color: #94a3b8;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.15s;
}

.btn-copy-keyword:hover {
  background: #273349;
  color: #e2e8f0;
}

/* New Source Alert */
.new-source-alert {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: #1a2744;
  border: 1px solid #6366f1;
  border-radius: 10px;
  margin-bottom: 16px;
  animation: slideDown 0.3s ease;
}

@keyframes slideDown {
  from { opacity: 0; transform: translateY(-10px); }
  to { opacity: 1; transform: translateY(0); }
}

.alert-icon {
  font-size: 20px;
  flex-shrink: 0;
}

.alert-body {
  flex: 1;
  min-width: 0;
}

.alert-title {
  font-size: 13px;
  font-weight: 600;
  color: #e2e8f0;
}

.alert-source-title {
  font-size: 11px;
  color: #94a3b8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: 2px;
}

.btn-update {
  padding: 6px 12px;
  border-radius: 6px;
  border: none;
  background: #22c55e;
  color: white;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 0.15s;
}

.btn-update:hover { opacity: 0.85; }

.btn-dismiss {
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid #334155;
  background: transparent;
  color: #94a3b8;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}

.btn-dismiss:hover { background: #273349; color: #e2e8f0; }

/* Loading overlay for update */
.btn-update.loading {
  background: #334155;
  pointer-events: none;
  opacity: 0.6;
}
```

- [ ] **Step 2: 验证样式**

在 Chrome 中重新加载插件。打开 DevTools，在 sidepanel 的 Console 中临时注入测试 HTML：
```js
const gp = document.getElementById('gapPanel');
gp.innerHTML = '<div class="gap-item missing"><div class="gap-item-header"><span class="gap-status-icon">🔴</span><span class="gap-dimension-name">续航数据</span><span class="gap-status-tag missing">缺失</span></div><div class="gap-detail">3个来源均未提及续航</div><div class="gap-actions"><button class="btn-search">🔍 帮我搜</button></div></div>';
gp.classList.remove('hidden');
```
确认红色左边框、标签、按钮样式正确显示。

- [ ] **Step 3: Commit**

```bash
git add sidepanel.css
git commit -m "feat: add gap panel and alert styles"
```

---

### Task 3: background.js — 修改 prompt，输出缺口分析 JSON

**Files:**
- Modify: `background.js`

**Interfaces:**
- Consumes: `buildComparisonPrompt()` (existing)
- Produces: 修改后的 prompt 要求 AI 在报告末尾输出 `<!--GAP_JSON {...}-->` 注释

- [ ] **Step 1: 在 `buildComparisonPrompt` 末尾追加缺口分析要求**

定位到 `background.js` 的 `buildComparisonPrompt` 函数，在 `要求：` 段落末尾（「5. 对比维度要具体，不要泛泛而谈」之后，闭合反引号之前）追加：

```js
6. 在报告最后，附加一个 HTML 注释块，格式为 <!--GAP_JSON {"dimensions":[...],"completeness":67} -->
   其中 dimensions 数组包含所有你分析过的对比维度，每个维度格式：
   {
     "name": "维度名称",
     "status": "sufficient|incomplete|contradictory|missing",
     "detail": "简短描述（为什么标注这个状态）",
     "searchQuery": "如果状态不是 sufficient，给出一个建议搜索关键词（中文，10-20字）。如果 sufficient，省略此字段"
   }
   completeness 是一个 0-100 的整数，表示整体信息完整度百分比。
   JSON 必须严格合法，不要包含换行（放在一行）。`
```

- [ ] **Step 2: 验证 prompt 变更**

确保 prompt 模板字符串语法正确。在 Chrome DevTools Console（service worker 面板）中，可以临时调用看生成的 prompt 末尾是否包含 GAP_JSON 相关指令。

- [ ] **Step 3: Commit**

```bash
git add background.js
git commit -m "feat: add gap analysis JSON requirement to comparison prompt"
```

---

### Task 4: background.js — 添加新标签页追踪和 Google 搜索

**Files:**
- Modify: `background.js`

**Interfaces:**
- Produces:
  - `chrome.tabs.onCreated` 和 `chrome.tabs.onUpdated` 监听器，追踪新打开的 http/https 页面
  - 新的 message handler: `searchGoogle` — 打开 Google 搜索新标签页
  - 新的 storage key: `trackedTabs` — 存储自上次报告生成后新打开的标签页
- Consumes: 现有的 storage keys: `currentReport`, `apiKey`

- [ ] **Step 1: 在 background.js 顶部（DEEPSEEK_API_URL 常量之后）添加追踪状态变量**

```js
let lastReportTime = 0;          // 上次报告生成的时间戳
let trackedTabIds = new Set();   // 追踪中的标签页 ID
```

- [ ] **Step 2: 在 `chrome.runtime.onMessage` 监听器内添加 `searchGoogle` handler**

在现有的 `getApiKey` handler 之后添加：

```js
  if (request.action === 'searchGoogle') {
    const url = 'https://www.google.com/search?q=' + encodeURIComponent(request.query);
    chrome.tabs.create({ url, active: true }).then(tab => {
      sendResponse({ success: true, tabId: tab.id });
    }).catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
```

- [ ] **Step 3: 在 `runComparison` 成功后记录报告时间并重置追踪**

在 `runComparison` 函数中，`chrome.storage.local.set({ loading: false })` 之后、`return { success: true, reportId: reportData.id }` 之前，添加：

```js
  // Start tracking new tabs for this report
  lastReportTime = Date.now();
  trackedTabIds.clear();
  await chrome.storage.local.set({ trackedTabs: [] });
```

- [ ] **Step 4: 在文件末尾添加标签页生命周期监听器**

在 background.js 末尾添加：

```js
// Tab tracking — detect new pages opened after a report is generated
chrome.tabs.onCreated.addListener(async (tab) => {
  if (!lastReportTime || !tab.url) return;
  if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) return;
  // Only track tabs that aren't the Google search page itself
  if (tab.url.includes('google.com/search')) return;

  trackedTabIds.add(tab.id);
  await updateTrackedTabsList();
  await notifySidepanel(tab);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!lastReportTime || !tab.url) return;
  if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) return;
  if (changeInfo.status !== 'complete') return; // Only track fully loaded pages
  if (tab.url.includes('google.com/search')) return;
  // Avoid re-tracking tabs already in the set
  if (trackedTabIds.has(tabId)) return;

  trackedTabIds.add(tabId);
  await updateTrackedTabsList();
  await notifySidepanel(tab);
});

async function updateTrackedTabsList() {
  const tabs = [];
  for (const tabId of trackedTabIds) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab && tab.url && (tab.url.startsWith('http://') || tab.url.startsWith('https://'))) {
        tabs.push({ id: tab.id, title: tab.title, url: tab.url });
      }
    } catch (e) {
      // Tab may have been closed
      trackedTabIds.delete(tabId);
    }
  }
  await chrome.storage.local.set({ trackedTabs: tabs });
}

async function notifySidepanel(tab) {
  // Only notify if there's an active report
  const { currentReport } = await chrome.storage.local.get(['currentReport']);
  if (!currentReport) return;

  // Check if the new tab title is vaguely related to the report query
  const reportQuery = currentReport.query || '';
  const keywords = reportQuery.split(/\s+(?:vs|和|对比|compare|versus)\s+/i)
    .filter(k => k.length > 0);
  const tabTitle = (tab.title || '').toLowerCase();
  const isRelated = keywords.length === 0 || keywords.some(k =>
    tabTitle.includes(k.toLowerCase().substring(0, 4))
  );

  if (isRelated) {
    await chrome.storage.local.set({
      newSourceAlert: {
        tabId: tab.id,
        title: tab.title,
        url: tab.url,
        timestamp: Date.now()
      }
    });
  }
}
```

- [ ] **Step 5: 验证追踪**

重新加载插件，生成一份报告，然后手动打开一个新的相关页面（比如 Google 搜到的一个评测页），检查 `chrome.storage.local` 中是否出现 `trackedTabs` 和 `newSourceAlert`。

在 DevTools Console（service worker 面板）执行：
```js
const data = await chrome.storage.local.get(['trackedTabs', 'newSourceAlert']);
console.log('trackedTabs:', data.trackedTabs);
console.log('newSourceAlert:', data.newSourceAlert);
```

- [ ] **Step 6: Commit**

```bash
git add background.js
git commit -m "feat: add tab tracking and Google search handler"
```

---

### Task 5: background.js — 添加报告更新流程

**Files:**
- Modify: `background.js`

**Interfaces:**
- Produces: 新的 message handler `updateReport` — 提取新标签页内容，合并原报告上下文，调用 DeepSeek 更新，重新生成缺口分析
- Consumes: `extractFromTab()` (existing), `callDeepSeek()` (existing), storage keys: `currentReport`, `trackedTabs`, `newSourceAlert`

- [ ] **Step 1: 在 `chrome.runtime.onMessage` 中添加 `updateReport` handler**

在 `searchGoogle` handler 之后添加：

```js
  if (request.action === 'updateReport') {
    updateReport(request.newTabIds)
      .then(sendResponse)
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
```

- [ ] **Step 2: 添加 `updateReport` 主函数**

在 `runComparison` 函数之后、`buildComparisonPrompt` 之前添加：

```js
// Update an existing report with new sources
async function updateReport(newTabIds) {
  // Get existing report
  const { currentReport, apiKey } = await chrome.storage.local.get(['currentReport', 'apiKey']);
  if (!currentReport) throw new Error('没有活跃的报告');
  if (!apiKey) throw new Error('请先配置 API Key');

  // Set loading
  await chrome.storage.local.set({ loading: true });

  // Extract content from new tabs
  const extractionResults = await Promise.all(
    newTabIds.map(async (tabId) => {
      try {
        return await extractFromTab(tabId);
      } catch (err) {
        return { success: false, error: `无法读取: ${err.message}`, tabId };
      }
    })
  );

  const validResults = extractionResults.filter(r => r && r.success);
  if (validResults.length === 0) {
    await chrome.storage.local.set({ loading: false });
    throw new Error('无法从新打开的页面中提取内容');
  }

  // Build update prompt
  const newSourcesText = validResults.map((r, i) => `
=== 补充来源 ${i + 1} ===
标题: ${r.data.title}
URL: ${r.data.url}
${r.data.keyData?.prices?.length ? `价格信息: ${r.data.keyData.prices.join(', ')}` : ''}
${r.data.keyData?.specs?.length ? `规格参数: ${r.data.keyData.specs.join('; ')}` : ''}
主要内容:
${r.data.content}
`).join('\n');

  const updatePrompt = `以下是一份已有的对比分析报告，以及新获得的补充信息来源。请基于新信息更新报告。

## 原报告
${currentReport.report}

## 原缺口分析
${currentReport.gapJson ? JSON.stringify(currentReport.gapJson) : '无'}

## 新增来源
${newSourcesText}

请：
1. 将新来源的信息融入报告各章节（对比总览、维度对比表、优势劣势、矛盾点等）
2. 重新评估每个维度的信息完整性
3. 标注哪些缺口在此次更新中得到改善
4. 在报告末尾附加更新后的 <!--GAP_JSON {...}--> 注释（格式与初次报告相同）

保持原有报告的结构，在原内容基础上更新和补充。不要删除已有的有效信息。`;

  // Call DeepSeek
  const updatedReport = await callDeepSeek(updatePrompt, apiKey);

  // Update sources list
  const updatedSources = [
    ...(currentReport.sources || []),
    ...validResults.map(r => ({
      title: r.data.title,
      url: r.data.url,
      isNew: true  // Mark new sources for UI
    }))
  ];

  // Store updated report
  const updatedReportData = {
    ...currentReport,
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    report: updatedReport,
    sources: updatedSources,
    updatedAt: new Date().toISOString(),
    updateCount: (currentReport.updateCount || 0) + 1
  };

  await chrome.storage.local.set({
    currentReport: updatedReportData,
    loading: false,
    newSourceAlert: null,
    trackedTabs: []
  });

  // Clear tracking
  trackedTabIds.clear();
  lastReportTime = Date.now();

  return { success: true, reportId: updatedReportData.id };
}
```

- [ ] **Step 3: 验证更新流程**

生成一份初始报告 → 记录报告 ID → 手动打开一个补充页面 → 在 DevTools Console 调用：
```js
const { trackedTabs } = await chrome.storage.local.get(['trackedTabs']);
await chrome.runtime.sendMessage({ action: 'updateReport', newTabIds: [trackedTabs[0].id] });
```
确认 `currentReport` 被更新，`sources` 数组增加了新条目。

- [ ] **Step 4: Commit**

```bash
git add background.js
git commit -m "feat: add report update flow with source merging"
```

---

### Task 6: sidepanel.js — 解析 GAP_JSON 并渲染缺口面板

**Files:**
- Modify: `sidepanel.js`

**Interfaces:**
- Consumes: `renderMarkdown()` (existing), DOM elements from Task 1: `gapPanel`, `gapList`, `completenessFill`, `completenessText`
- Produces: `extractGapJson(reportText)` — 从 AI 响应中提取缺口数据；`renderGapPanel(gapData)` — 渲染缺口面板 DOM

- [ ] **Step 1: 在 sidepanel.js 底部（`escapeAttr` 函数之后）添加 `extractGapJson` 函数**

```js
// Extract gap analysis JSON from AI response
function extractGapJson(reportText) {
  const match = reportText.match(/<!--GAP_JSON\s+({[\s\S]*?})\s*-->/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch (e) {
    console.warn('Failed to parse GAP_JSON:', e);
    return null;
  }
}
```

- [ ] **Step 2: 添加 `renderGapPanel` 函数**

在 `extractGapJson` 之后添加：

```js
// Render the gap analysis panel
function renderGapPanel(gapData) {
  if (!gapData || !gapData.dimensions) return;

  const gapPanel = document.getElementById('gapPanel');
  const gapList = document.getElementById('gapList');
  const completenessFill = document.getElementById('completenessFill');
  const completenessText = document.getElementById('completenessText');

  // Sort: missing > contradictory > incomplete > sufficient
  const sorted = [...gapData.dimensions].sort((a, b) => {
    const order = { missing: 0, contradictory: 1, incomplete: 2, sufficient: 3 };
    return (order[a.status] ?? 4) - (order[b.status] ?? 4);
  });

  // Render progress bar
  const pct = gapData.completeness ?? 0;
  completenessFill.style.width = pct + '%';
  completenessText.textContent = `已覆盖 ${sorted.filter(d => d.status === 'sufficient').length}/${sorted.length} 个维度，整体完整度 ${pct}%`;

  // Render dimension items
  gapList.innerHTML = sorted.map(d => {
    const statusConfig = {
      missing:       { icon: '🔴', tag: '缺失', tagClass: 'missing', itemClass: 'missing' },
      contradictory: { icon: '🟡', tag: '矛盾', tagClass: 'contradictory', itemClass: 'contradictory' },
      incomplete:    { icon: '🟡', tag: '不全', tagClass: 'contradictory', itemClass: 'contradictory' },
      sufficient:    { icon: '🟢', tag: '充分', tagClass: 'sufficient', itemClass: 'sufficient' }
    };
    const cfg = statusConfig[d.status] || statusConfig.sufficient;
    const collapsed = d.status === 'sufficient' ? ' collapsed' : '';

    return `
      <div class="gap-item ${cfg.itemClass}">
        <div class="gap-item-header">
          <span class="gap-status-icon">${cfg.icon}</span>
          <span class="gap-dimension-name">${escapeHtml(d.name)}</span>
          <span class="gap-status-tag ${cfg.tagClass}">${cfg.tag}</span>
        </div>
        <div class="gap-detail">${escapeHtml(d.detail || '')}</div>
        ${d.searchQuery ? `
        <div class="gap-actions${collapsed}">
          <button class="btn-search" data-query="${escapeAttr(d.searchQuery)}">🔍 帮我搜</button>
          <button class="btn-copy-keyword" data-query="${escapeAttr(d.searchQuery)}">📋 复制关键词</button>
        </div>` : ''}
      </div>
    `;
  }).join('');

  // Show the panel
  gapPanel.classList.remove('hidden');
}
```

- [ ] **Step 3: 添加缺口面板按钮事件处理**

找到 `sidepanel.js` 中 `retryBtn.addEventListener` 的位置，在它下面添加事件委托：

```js
  // Gap panel button handlers (event delegation)
  document.getElementById('gapList').addEventListener('click', async (e) => {
    const searchBtn = e.target.closest('.btn-search');
    const copyBtn = e.target.closest('.btn-copy-keyword');

    if (searchBtn) {
      const query = searchBtn.dataset.query;
      await chrome.runtime.sendMessage({ action: 'searchGoogle', query });
    }

    if (copyBtn) {
      const query = copyBtn.dataset.query;
      await navigator.clipboard.writeText(query);
      showToast('搜索关键词已复制，粘贴到搜索框即可 ✅');
    }
  });
```

- [ ] **Step 4: 在 `showReport` 中调用缺口面板渲染**

修改 `sidepanel.js` 中的 `showReport` 函数。在 `reportContent.innerHTML = renderMarkdown(report.report || '');` 之后添加：

```js
    // Render gap panel
    const gapData = extractGapJson(report.report || '');
    if (gapData) {
      // Remove the GAP_JSON comment from displayed report (clean up)
      const cleanReport = (report.report || '').replace(/<!--GAP_JSON\s+{[\s\S]*?}\s*-->/g, '');
      reportContent.innerHTML = renderMarkdown(cleanReport);
      renderGapPanel(gapData);
      // Store parsed gap data for later use (update flow)
      report._gapData = gapData;
    } else {
      document.getElementById('gapPanel').classList.add('hidden');
    }
```

同时更新 `showReport` 开头，在显示 reportContainer 后先隐藏 gapPanel：

```js
    document.getElementById('gapPanel').classList.add('hidden');
    document.getElementById('newSourceAlert').classList.add('hidden');
```

这两行插入在 `reportContainer.classList.remove('hidden');` 之后。

- [ ] **Step 5: 验证缺口面板渲染**

生成一份对比报告，检查侧边栏报告末尾是否出现「🔍 信息完整性检查」面板，包含红黄绿标记的维度列表和进度条。点击「帮我搜」确认能打开 Google 新标签页。点击「复制关键词」确认能复制到剪贴板。

- [ ] **Step 6: Commit**

```bash
git add sidepanel.js
git commit -m "feat: add gap panel rendering and search button handlers"
```

---

### Task 7: sidepanel.js — 添加新来源提示和报告更新交互

**Files:**
- Modify: `sidepanel.js`

**Interfaces:**
- Consumes: DOM elements from Task 1: `newSourceAlert`, `newSourceTitle`, `updateReportBtn`, `dismissAlertBtn`; `renderGapPanel()` from Task 6; `extractGapJson()` from Task 6
- Produces: 完整的「检测新来源 → 提示 → 更新报告 → 重新渲染」交互

- [ ] **Step 1: 在 storage 监听器中添加 `newSourceAlert` 监听**

在 `sidepanel.js` 的 `chrome.storage.onChanged` 监听器内添加（在已有的 `currentReport` 处理之后）：

```js
    // Check new source alert
    if (changes.newSourceAlert) {
      const alert = changes.newSourceAlert.newValue;
      if (alert) {
        showNewSourceAlert(alert);
      } else {
        hideNewSourceAlert();
      }
    }
```

- [ ] **Step 2: 添加 `showNewSourceAlert` 和 `hideNewSourceAlert` 函数**

在 `showReport` 函数之后添加：

```js
  function showNewSourceAlert(alertData) {
    const alert = document.getElementById('newSourceAlert');
    const titleEl = document.getElementById('newSourceTitle');
    titleEl.textContent = alertData.title || alertData.url || '未知页面';
    alert.classList.remove('hidden');
    // Store the tab ID for update
    alert.dataset.tabId = alertData.tabId;
    alert.dataset.url = alertData.url;
  }

  function hideNewSourceAlert() {
    document.getElementById('newSourceAlert').classList.add('hidden');
  }
```

- [ ] **Step 3: 在 DOMContentLoaded 回调中添加按钮事件监听**

在 `retryBtn.addEventListener` 之后添加：

```js
  // Update report button
  updateReportBtn.addEventListener('click', async () => {
    const alert = document.getElementById('newSourceAlert');
    const tabId = parseInt(alert.dataset.tabId);
    if (!tabId) return;

    updateReportBtn.textContent = '⏳ 更新中...';
    updateReportBtn.classList.add('loading');
    updateReportBtn.disabled = true;

    try {
      const result = await chrome.runtime.sendMessage({
        action: 'updateReport',
        newTabIds: [tabId]
      });
      if (!result.success) {
        showToast('更新失败: ' + (result.error || '未知错误'));
      }
    } catch (err) {
      showToast('更新失败: ' + err.message);
    } finally {
      updateReportBtn.textContent = '✅ 更新报告';
      updateReportBtn.classList.remove('loading');
      updateReportBtn.disabled = false;
      hideNewSourceAlert();
    }
  });

  // Dismiss alert button
  dismissAlertBtn.addEventListener('click', async () => {
    hideNewSourceAlert();
    await chrome.storage.local.set({ newSourceAlert: null });
  });
```

同时需要在 DOMContentLoaded 回调开头获取这两个新 DOM 元素：

在 `const retryBtn = document.getElementById('retryBtn');` 之后添加：

```js
  const updateReportBtn = document.getElementById('updateReportBtn');
  const dismissAlertBtn = document.getElementById('dismissAlertBtn');
```

- [ ] **Step 4: 在 `loadReport` 中处理已有的 newSourceAlert**

修改 `loadReport` 函数，增加读取 `newSourceAlert`：

```js
  async function loadReport() {
    const { currentReport, loading, newSourceAlert } =
      await chrome.storage.local.get(['currentReport', 'loading', 'newSourceAlert']);
    if (loading) {
      showLoading();
    } else if (currentReport) {
      showReport(currentReport);
      if (newSourceAlert) {
        showNewSourceAlert(newSourceAlert);
      }
    }
  }
```

- [ ] **Step 5: 端到端验证**

完整流程测试：
1. 生成一份初始对比报告
2. 在侧边栏看到缺口面板
3. 点击某个「帮我搜」→ 确认打开 Google
4. 在 Google 搜索结果中点击一个评测页面
5. 确认侧边栏出现「🆕 检测到新的可能来源」提示
6. 点击「✅ 更新报告」
7. 确认报告内容更新 + 缺口面板重新评估 + 完整度百分比变化

- [ ] **Step 6: Commit**

```bash
git add sidepanel.js
git commit -m "feat: add new source alert and report update interaction"
```

---

### Task 8: 集成测试 — 完整用户流程验证

**Files:**
- 测试所有修改的文件

- [ ] **Step 1: 测试 V1 兼容性**

不依赖任何 V2 功能，按 V1 方式使用：
1. 打开 2-3 个相关网页
2. Popup 勾选 → 点「开始对比」
3. 确认报告正常生成、缺口面板出现在报告末尾
4. 如果 AI 没有返回 GAP_JSON（格式问题），缺口面板应自动隐藏，不影响使用

- [ ] **Step 2: 测试缺口面板**

1. 在报告末尾看到缺口面板
2. 确认红/黄/绿颜色标记正确
3. 确认进度条百分比合理
4. 确认「帮我搜」和「复制关键词」按钮都能工作

- [ ] **Step 3: 测试迭代更新**

1. 点击「帮我搜」→ 在新标签页中浏览搜索结果
2. 打开一个评测页面
3. 确认侧边栏出现新来源提示
4. 点击「更新报告」
5. 确认报告内容更新、缺口面板更新、来源列表增加、有 "NEW" 标记

- [ ] **Step 4: 测试边界情况**

- 更新时 DeepSeek API 返回错误 → 确认 Toast 报错
- AI 未返回 GAP_JSON（格式异常）→ 确认侧边栏不崩溃，只显示报告不显示缺口面板
- 用户快速连续点击「帮我搜」多次 → 确认所有按钮都打开新标签页
- 追踪的标签页被关闭后再点更新 → 确认后台正确处理（跳过已关闭的标签页）

- [ ] **Step 5: 修复发现的问题**

根据测试结果修 bug。

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "test: verify V2 full flow, fix edge cases"
```

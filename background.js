// Background service worker
// Handles: tab listing, content extraction orchestration, DeepSeek API calls, side panel management

const DEEPSEEK_API_URL = 'https://api.deepseek.com/v1/chat/completions';

let trackedTabIds = new Set();

// Restore tracking state from storage (survives SW termination)
async function getLastReportTime() {
  const { lastReportTime } = await chrome.storage.local.get(['lastReportTime']);
  return lastReportTime || 0;
}
async function setLastReportTime(ts) {
  await chrome.storage.local.set({ lastReportTime: ts });
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getTabs') {
    getComparableTabs().then(sendResponse);
    return true;
  }

  if (request.action === 'compare') {
    runComparison(request.tabIds, request.customQuery)
      .then(sendResponse)
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (request.action === 'setApiKey') {
    chrome.storage.local.set({ apiKey: request.apiKey }).then(() => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (request.action === 'getApiKey') {
    chrome.storage.local.get(['apiKey']).then(result => {
      sendResponse({ apiKey: result.apiKey || '' });
    });
    return true;
  }

  if (request.action === 'searchGoogle') {
    const url = 'https://www.google.com/search?q=' + encodeURIComponent(request.query);
    chrome.tabs.create({ url, active: true }).then(tab => {
      sendResponse({ success: true, tabId: tab.id });
    }).catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (request.action === 'updateReport') {
    updateReport(request.newTabIds)
      .then(sendResponse)
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (request.action === 'followUp') {
    handleFollowUp(request.question, request.conversation, request.reportText)
      .then(sendResponse)
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
});

// Get all tabs that can be compared (http/https only)
async function getComparableTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  return tabs
    .filter(tab => tab.url && (tab.url.startsWith('http://') || tab.url.startsWith('https://')))
    .map(tab => ({
      id: tab.id,
      title: tab.title,
      url: tab.url,
      favIconUrl: tab.favIconUrl
    }));
}

// Extract content from a single tab — injects content script if needed
async function extractFromTab(tabId) {
  // Try sending message to already-injected content script
  try {
    const response = await chrome.tabs.sendMessage(tabId, { action: 'extractContent' });
    if (response && response.success) return response;
    throw new Error('Content script returned error');
  } catch (err) {
    // Content script not loaded — inject it programmatically
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    });
    // Small delay to let the script initialize
    await new Promise(r => setTimeout(r, 100));
    // Retry
    const response = await chrome.tabs.sendMessage(tabId, { action: 'extractContent' });
    return response;
  }
}

// Main comparison flow
async function runComparison(tabIds, customQuery) {
  // Step 1: Extract content from all selected tabs
  const extractionResults = await Promise.all(
    tabIds.map(async (tabId) => {
      try {
        return await extractFromTab(tabId);
      } catch (err) {
        return { success: false, error: `无法读取标签页: ${err.message}`, tabId };
      }
    })
  );

  const validResults = extractionResults.filter(r => r && r.success);

  if (validResults.length < 2) {
    const errors = extractionResults
      .filter(r => r && !r.success)
      .map(r => `Tab ${r.tabId}: ${r.error}`)
      .join('; ');
    throw new Error(
      `需要至少 2 个有效页面进行对比，当前只成功提取了 ${validResults.length} 个。` +
      `${errors ? ' 错误: ' + errors : '请确保选中了正常的网页（非 chrome:// 或空白页）。'}`
    );
  }

  // Step 2: Get API key from storage
  const { apiKey } = await chrome.storage.local.get(['apiKey']);
  if (!apiKey) {
    throw new Error('请先在插件设置中配置 DeepSeek API Key。');
  }

  // Step 3: Build the AI prompt
  const prompt = buildComparisonPrompt(validResults.map(r => r.data), customQuery);

  // Step 4: Call DeepSeek API
  const report = await callDeepSeek(prompt, apiKey);

  // Step 5: Store the report
  const reportData = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    query: customQuery || validResults.map(r => r.data.title).join(' vs '),
    sources: validResults.map(r => ({
      title: r.data.title,
      url: r.data.url
    })),
    report,
    createdAt: new Date().toISOString()
  };

  await chrome.storage.local.set({ currentReport: reportData });

  // Step 6: Save to history
  const { history } = await chrome.storage.local.get(['history']);
  const updatedHistory = [reportData, ...(history || [])].slice(0, 50);
  await chrome.storage.local.set({ history: updatedHistory });

  // Step 7: Clear loading flag (side panel already open from popup)
  await chrome.storage.local.set({ loading: false });

  // Start tracking new tabs for this report
  await setLastReportTime(Date.now());
  trackedTabIds.clear();
  await chrome.storage.local.set({ trackedTabs: [] });

  return { success: true, reportId: reportData.id };
}

// Update an existing report with new sources
async function updateReport(newTabIds) {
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

  // Build update prompt with old report context + new sources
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
4. 在报告末尾附加更新后的 <!--GAP_JSON {...}--> 注释（格式与初次报告相同，JSON 必须在一行）

保持原有报告的结构，在原内容基础上更新和补充。不要删除已有的有效信息。`;

  // Call DeepSeek
  const updatedReport = await callDeepSeek(updatePrompt, apiKey);

  // Update sources list, marking new ones
  const updatedSources = [
    ...(currentReport.sources || []),
    ...validResults.map(r => ({
      title: r.data.title,
      url: r.data.url,
      isNew: true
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

  // Reset tracking
  trackedTabIds.clear();
  await setLastReportTime(Date.now());

  return { success: true, reportId: updatedReportData.id };
}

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

// Build the comparison prompt for DeepSeek
function buildComparisonPrompt(pages, customQuery) {
  const pagesText = pages.map((page, i) => `
=== 来源 ${i + 1} ===
标题: ${page.title}
URL: ${page.url}
描述: ${page.metaDescription || '无'}
${page.keyData?.prices?.length ? `价格信息: ${page.keyData.prices.join(', ')}` : ''}
${page.keyData?.ratings?.length ? `评分信息: ${page.keyData.ratings.join(', ')}` : ''}
${page.keyData?.specs?.length ? `规格参数: ${page.keyData.specs.join('; ')}` : ''}

主要内容:
${page.content}
`).join('\n');

  const queryLine = customQuery
    ? `\n用户的具体对比需求: ${customQuery}\n`
    : '';

  return `你是一个专业的对比分析助手。用户打开了几个网页，需要你对这些页面的内容进行深度对比分析。

${pagesText}
---
${queryLine}
请生成一份结构化的对比报告。报告格式如下（用 Markdown）：

## 对比总览
[一段话概述对比的背景和核心发现]

## 关键维度对比
| 对比维度 | ${pages.map(p => p.title.substring(0, 30)).join(' | ')} |
|----------|${pages.map(() => '------').join('|')}|
[每个维度一行，至少包含 5-8 个维度]

## 各自优势
${pages.map((p, i) => `### ${p.title.substring(0, 50)}\n[列出 3-5 个核心优势]`).join('\n\n')}

## 各自劣势 / 风险
${pages.map((p, i) => `### ${p.title.substring(0, 50)}\n[列出 2-4 个需要注意的问题或风险]`).join('\n\n')}

## 关键矛盾点
[标注不同来源之间存在矛盾的说法。如果 A 说好 B 说不好，列出具体矛盾并分析可能原因。如果没有明显矛盾，说明「各来源在核心事实基本一致」]

## 综合建议
[给出针对不同场景/需求的建议。比如「如果你更看重 X，选择 A；如果你更看重 Y，选择 B」]

## 信息来源
${pages.map((p, i) => `- [${p.title}](${p.url})`).join('\n')}

要求：
1. 对比要基于提供的页面内容，不要凭空编造
2. 如果有不确定的信息，要明确标注「不确定」或「信息不足」
3. 发现矛盾时，要分析可能是因为来源偏见、时间差异还是事实错误
4. 用中文输出，保持专业、客观的语气
5. 对比维度要具体，不要泛泛而谈
6. 在报告最后，附加一个 HTML 注释块，格式为 <!--GAP_JSON {"dimensions":[...],"completeness":67} -->
   其中 dimensions 数组包含所有你分析过的对比维度，每个维度格式：
   {
     "name": "维度名称",
     "status": "sufficient|incomplete|contradictory|missing",
     "detail": "简短描述（为什么标注这个状态）",
     "searchQuery": "如果状态不是 sufficient，给出一个建议搜索关键词（中文，10-20字）。如果 sufficient，省略此字段"
   }
   completeness 是一个 0-100 的整数，表示整体信息完整度百分比。
   JSON 必须严格合法，不要包含换行（放在一行）。
7. 在 GAP_JSON 中额外包含 "followUpQuestions" 字段：
   一个包含 3 个字符串的数组，每个字符串是一个建议追问（中文，不超过 20 字）。
   这些追问应基于报告中信息最不足或最值得深挖的维度。`;
}

// Call DeepSeek API
async function callDeepSeek(prompt, apiKey) {
  const response = await fetch(DEEPSEEK_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        {
          role: 'system',
          content: '你是一个专业的研究对比助手，擅长从多个信息源中提取关键信息并进行公正、深度的对比分析。你输出的报告结构清晰、逻辑严谨、引用准确。'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.3,
      max_tokens: 4096
    })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`DeepSeek API 错误 (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

// Tab tracking — detect new pages opened after a report is generated
chrome.tabs.onCreated.addListener(async (tab) => {
  if (!(await getLastReportTime()) || !tab.url) return;
  if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) return;
  if (tab.url.includes('google.com/search')) return;

  trackedTabIds.add(tab.id);
  await updateTrackedTabsList();
  await notifySidepanel(tab);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!(await getLastReportTime()) || !tab.url) return;
  if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) return;
  if (changeInfo.status !== 'complete') return;
  if (tab.url.includes('google.com/search')) return;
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
      trackedTabIds.delete(tabId);
    }
  }
  await chrome.storage.local.set({ trackedTabs: tabs });
}

async function notifySidepanel(tab) {
  const { currentReport } = await chrome.storage.local.get(['currentReport']);
  if (!currentReport) return;

  // Notify for any new tab — let the user decide if it's relevant
  await chrome.storage.local.set({
    newSourceAlert: {
      tabId: tab.id,
      title: tab.title,
      url: tab.url,
      timestamp: Date.now()
    }
  });
}

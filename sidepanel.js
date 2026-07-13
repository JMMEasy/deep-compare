// Side panel script - displays comparison reports

document.addEventListener('DOMContentLoaded', async () => {
  // DOM elements
  const emptyState = document.getElementById('emptyState');
  const loadingState = document.getElementById('loadingState');
  const reportContainer = document.getElementById('reportContainer');
  const reportTitle = document.getElementById('reportTitle');
  const reportTime = document.getElementById('reportTime');
  const reportContent = document.getElementById('reportContent');
  const sourcesBar = document.getElementById('sourcesBar');
  const errorState = document.getElementById('errorState');
  const errorMessage = document.getElementById('errorMessage');
  const errorTitle = document.getElementById('errorTitle');
  const copyBtn = document.getElementById('copyBtn');
  const shareBtn = document.getElementById('shareBtn');
  const retryBtn = document.getElementById('retryBtn');
  const updateReportBtn = document.getElementById('updateReportBtn');
  const dismissAlertBtn = document.getElementById('dismissAlertBtn');
  const followUpSection = document.getElementById('followUpSection');
  const followUpMessages = document.getElementById('followUpMessages');
  const suggestedQuestions = document.getElementById('suggestedQuestions');
  const suggestedTags = document.getElementById('suggestedTags');
  const followUpInput = document.getElementById('followUpInput');
  const followUpSendBtn = document.getElementById('followUpSendBtn');
  let followUpPending = false;  // Prevent double-send

  let knownTabIds = new Set();
  let pollTimer = null;

  // Load current report on open
  await loadReport();

  // Listen for storage changes
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'local') return;

    if (changes.loading && changes.loading.newValue) {
      showLoading();
    }

    if (changes.currentReport) {
      const report = changes.currentReport.newValue;
      if (report) {
        showReport(report);
      } else if (!changes.loading || !changes.loading.newValue) {
        showEmpty();
      }
    }
  });

  // Copy button
  copyBtn.addEventListener('click', async () => {
    const { currentReport } = await chrome.storage.local.get(['currentReport']);
    if (currentReport) {
      await navigator.clipboard.writeText(formatReportAsText(currentReport));
      showToast('已复制到剪贴板');
    }
  });

  // Share button
  shareBtn.addEventListener('click', async () => {
    const { currentReport } = await chrome.storage.local.get(['currentReport']);
    if (currentReport) {
      await navigator.clipboard.writeText(formatReportAsText(currentReport));
      showToast('报告文本已复制，可粘贴分享');
    }
  });

  // Retry button
  retryBtn.addEventListener('click', () => {
    showEmpty();
  });

  // Update report button
  updateReportBtn.addEventListener('click', async () => {
    const alertEl = document.getElementById('newSourceAlert');
    const tabId = parseInt(alertEl.dataset.tabId);
    if (!tabId) return;

    updateReportBtn.textContent = '...';
    updateReportBtn.classList.add('loading');
    updateReportBtn.disabled = true;

    try {
      const result = await chrome.runtime.sendMessage({ action: 'updateReport', newTabIds: [tabId] });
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
      stopPolling();
    }
  });

  // Dismiss alert button
  dismissAlertBtn.addEventListener('click', async () => {
    hideNewSourceAlert();
    await chrome.storage.local.set({ newSourceAlert: null });
  });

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
      showToast('Search keywords copied');
    }
  });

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

  // --- State functions ---

  function showNewSourceAlert(alertData) {
    const alertEl = document.getElementById('newSourceAlert');
    document.getElementById('newSourceTitle').textContent = alertData.title || alertData.url || 'Unknown page';
    alertEl.classList.remove('hidden');
    alertEl.dataset.tabId = alertData.tabId;
    alertEl.dataset.url = alertData.url;
  }

  function hideNewSourceAlert() {
    document.getElementById('newSourceAlert').classList.add('hidden');
  }

  async function loadReport() {
    const data = await chrome.storage.local.get(['currentReport', 'loading']);
    if (data.loading) {
      showLoading();
    } else if (data.currentReport) {
      showReport(data.currentReport);
    }
  }

  function showReport(report) {
    emptyState.classList.add('hidden');
    loadingState.classList.add('hidden');
    errorState.classList.add('hidden');
    reportContainer.classList.remove('hidden');
    document.getElementById('gapPanel').classList.add('hidden');
    document.getElementById('newSourceAlert').classList.add('hidden');

    reportTitle.textContent = report.query || 'Comparison Report';
    reportTime.textContent = formatDate(report.updatedAt || report.createdAt);

    // Render sources with NEW badge
    if (report.sources && report.sources.length > 0) {
      sourcesBar.innerHTML = report.sources.map(function(s, i) {
        var badge = s.isNew
          ? ' <span style="font-size:10px;background:#22c55e;color:#000;padding:1px 4px;border-radius:4px">NEW</span>'
          : '';
        return '<a href="' + escapeAttr(s.url) + '" target="_blank" class="source-chip" title="' + escapeHtml(s.title) + '">'
          + '<span class="source-num">' + (i + 1) + '</span>'
          + escapeHtml(s.title.substring(0, 40)) + (s.title.length > 40 ? '...' : '') + badge
          + '</a>';
      }).join('');
    }

    // Strip GAP_JSON from display, render markdown
    var gapData = extractGapJson(report.report || '');
    var cleanReport = (report.report || '').replace(/<!--GAP_JSON\s+{[\s\S]*?}\s*-->/g, '');
    reportContent.innerHTML = renderMarkdown(cleanReport);

    if (gapData) {
      renderGapPanel(gapData);
    }

    // Show follow-up Q&A
    showFollowUp(report);

    // Start polling for new tabs (sidepanel stays alive, unlike SW)
    startPolling();
  }

  function showLoading() {
    emptyState.classList.add('hidden');
    reportContainer.classList.add('hidden');
    errorState.classList.add('hidden');
    loadingState.classList.remove('hidden');
  }

  function showEmpty() {
    loadingState.classList.add('hidden');
    reportContainer.classList.add('hidden');
    errorState.classList.add('hidden');
    emptyState.classList.remove('hidden');
    stopPolling();
    hideFollowUp();
  }

  function showError(title, message) {
    emptyState.classList.add('hidden');
    loadingState.classList.add('hidden');
    reportContainer.classList.add('hidden');
    errorState.classList.remove('hidden');
    errorTitle.textContent = title || 'Error';
    errorMessage.textContent = message || 'Please retry';
  }

  function showToast(message) {
    var toast = document.querySelector('.toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(function() { toast.classList.remove('show'); }, 2500);
  }

  // --- Polling-based new tab detection ---

  async function startPolling() {
    stopPolling();
    // Record currently open tabs as "known"
    var tabs = await chrome.tabs.query({});
    knownTabIds = new Set(tabs.map(function(t) { return t.id; }));
    // Poll every 2 seconds for new http/https tabs
    pollTimer = setInterval(checkForNewTabs, 2000);
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    knownTabIds.clear();
  }

  async function checkForNewTabs() {
    try {
      var tabs = await chrome.tabs.query({});
      for (var i = 0; i < tabs.length; i++) {
        var tab = tabs[i];
        if (knownTabIds.has(tab.id)) continue;
        if (!tab.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) continue;
        if (tab.url.includes('google.com/search')) continue;

        // New http/https tab found!
        knownTabIds.add(tab.id);
        showNewSourceAlert({
          tabId: tab.id,
          title: tab.title,
          url: tab.url,
          timestamp: Date.now()
        });
        return; // Only alert for the first new tab
      }
    } catch (e) {
      // Ignore polling errors
    }
  }
});

// --- Global helper functions ---

// Simple markdown to HTML renderer
function renderMarkdown(md) {
  if (!md) return '';

  var html = md;
  html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Code blocks
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, function(match, lang, code) {
    return '<pre><code>' + code + '</code></pre>';
  });

  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Italic
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Links
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');

  // Headers
  html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>');
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

  // Horizontal rules
  html = html.replace(/^---$/gm, '<hr>');

  // Blockquotes
  html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');

  // Tables
  html = html.replace(/(\|[^\n]+\|\n\|[-| :]+\|\n((?:\|[^\n]+\|\n?)*))/g, function(match) {
    var lines = match.trim().split('\n');
    if (lines.length < 2) return match;
    var headers = lines[0].split('|').filter(function(c) { return c.trim(); });
    var rows = lines.slice(2).map(function(line) {
      return line.split('|').filter(function(c) { return c.trim(); });
    });
    var tableHtml = '<table><thead><tr>';
    headers.forEach(function(h) { tableHtml += '<th>' + h.trim() + '</th>'; });
    tableHtml += '</tr></thead><tbody>';
    rows.forEach(function(row) {
      tableHtml += '<tr>';
      row.forEach(function(cell) { tableHtml += '<td>' + cell.trim() + '</td>'; });
      tableHtml += '</tr>';
    });
    tableHtml += '</tbody></table>';
    return tableHtml;
  });

  // Unordered lists
  html = html.replace(/^[-*] (.+)$/gm, '<li>$1</li>');
  html = html.replace(/((?:<li>.*<\/li>\n?)+)/g, '<ul>$1</ul>');

  // Ordered lists
  html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

  // Paragraphs
  var blocks = html.split(/\n\n+/);
  html = blocks.map(function(block) {
    block = block.trim();
    if (!block) return '';
    if (block.startsWith('<h') || block.startsWith('<table') ||
        block.startsWith('<ul') || block.startsWith('<ol') ||
        block.startsWith('<blockquote') || block.startsWith('<pre') ||
        block.startsWith('<hr')) {
      return block;
    }
    return '<p>' + block.replace(/\n/g, '<br>') + '</p>';
  }).join('\n');

  return html;
}

function formatReportAsText(report) {
  var text = '# ' + (report.query || 'Comparison Report') + '\n';
  text += 'Generated: ' + formatDate(report.createdAt) + '\n\n';
  text += 'Sources:\n';
  if (report.sources) {
    report.sources.forEach(function(s, i) {
      text += '  ' + (i + 1) + '. ' + s.title + ' - ' + s.url + '\n';
    });
  }
  text += '\n---\n\n';
  text += report.report || '';
  return text;
}

function formatDate(isoString) {
  if (!isoString) return '';
  var d = new Date(isoString);
  return d.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit'
  });
}

function escapeHtml(text) {
  var div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function escapeAttr(text) {
  return text.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Extract gap analysis JSON from AI response
function extractGapJson(reportText) {
  var match = reportText.match(/<!--GAP_JSON\s+({[\s\S]*?})\s*-->/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch (e) {
    console.warn('Failed to parse GAP_JSON:', e);
    return null;
  }
}

// Render the gap analysis panel
function renderGapPanel(gapData) {
  if (!gapData || !gapData.dimensions) return;

  var gapPanel = document.getElementById('gapPanel');
  var gapList = document.getElementById('gapList');
  var completenessFill = document.getElementById('completenessFill');
  var completenessText = document.getElementById('completenessText');

  var sorted = gapData.dimensions.slice().sort(function(a, b) {
    var order = { missing: 0, contradictory: 1, incomplete: 2, sufficient: 3 };
    return (order[a.status] || 4) - (order[b.status] || 4);
  });

  var pct = gapData.completeness || 0;
  completenessFill.style.width = pct + '%';
  var sufficientCount = sorted.filter(function(d) { return d.status === 'sufficient'; }).length;
  completenessText.textContent = '已覆盖 ' + sufficientCount + '/' + sorted.length + ' 个维度，整体完整度 ' + pct + '%';

  gapList.innerHTML = sorted.map(function(d) {
    var statusConfig = {
      missing:       { icon: '🔴', tag: '缺失', tagClass: 'missing', itemClass: 'missing' },
      contradictory: { icon: '🟡', tag: '矛盾', tagClass: 'contradictory', itemClass: 'contradictory' },
      incomplete:    { icon: '🟡', tag: '不全', tagClass: 'contradictory', itemClass: 'contradictory' },
      sufficient:    { icon: '🟢', tag: '充分', tagClass: 'sufficient', itemClass: 'sufficient' }
    };
    var cfg = statusConfig[d.status] || statusConfig.sufficient;
    var collapsed = d.status === 'sufficient' ? ' collapsed' : '';

    return '<div class="gap-item ' + cfg.itemClass + '">'
      + '<div class="gap-item-header">'
        + '<span class="gap-status-icon">' + cfg.icon + '</span>'
        + '<span class="gap-dimension-name">' + escapeHtml(d.name) + '</span>'
        + '<span class="gap-status-tag ' + cfg.tagClass + '">' + cfg.tag + '</span>'
      + '</div>'
      + '<div class="gap-detail">' + escapeHtml(d.detail || '') + '</div>'
      + (d.searchQuery
        ? '<div class="gap-actions' + collapsed + '">'
            + '<button class="btn-search" data-query="' + escapeAttr(d.searchQuery) + '">🔍 帮我搜</button>'
            + '<button class="btn-copy-keyword" data-query="' + escapeAttr(d.searchQuery) + '">📋 复制关键词</button>'
          + '</div>'
        : '')
      + '</div>';
  }).join('');

  gapPanel.classList.remove('hidden');
}

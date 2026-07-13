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

  // Load current report on open
  await loadReport();

  // Listen for storage changes
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'local') return;

    // Check loading state change
    if (changes.loading) {
      if (changes.loading.newValue) {
        showLoading();
      }
    }

    // Check report change
    if (changes.currentReport) {
      const report = changes.currentReport.newValue;
      if (report) {
        showReport(report);
      } else if (!changes.loading?.newValue) {
        showEmpty();
      }
    }

    // Check new source alert
    if (changes.newSourceAlert) {
      const alert = changes.newSourceAlert.newValue;
      if (alert) {
        showNewSourceAlert(alert);
      } else {
        hideNewSourceAlert();
      }
    }
  });

  // Copy button
  copyBtn.addEventListener('click', async () => {
    const { currentReport } = await chrome.storage.local.get(['currentReport']);
    if (currentReport) {
      const text = formatReportAsText(currentReport);
      await navigator.clipboard.writeText(text);
      showToast('已复制到剪贴板 ✅');
    }
  });

  // Share button - generate a shareable link
  shareBtn.addEventListener('click', async () => {
    const { currentReport } = await chrome.storage.local.get(['currentReport']);
    if (currentReport) {
      // For MVP, copy the report as a shareable text
      const text = formatReportAsText(currentReport);
      await navigator.clipboard.writeText(text);
      showToast('报告文本已复制，可粘贴分享 ✅');
    }
  });

  // Retry button
  retryBtn.addEventListener('click', () => {
    showEmpty();
  });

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

  function showReport(report) {
    emptyState.classList.add('hidden');
    loadingState.classList.add('hidden');
    errorState.classList.add('hidden');
    reportContainer.classList.remove('hidden');
    document.getElementById('gapPanel').classList.add('hidden');
    document.getElementById('newSourceAlert').classList.add('hidden');

    reportTitle.textContent = report.query || '对比报告';
    reportTime.textContent = formatDate(report.createdAt);

    // Render sources
    if (report.sources && report.sources.length > 0) {
      sourcesBar.innerHTML = report.sources.map((s, i) => `
        <a href="${escapeAttr(s.url)}" target="_blank" class="source-chip" title="${escapeHtml(s.title)}">
          <span class="source-num">${i + 1}</span>
          ${escapeHtml(s.title.substring(0, 40))}${s.title.length > 40 ? '...' : ''}
        </a>
      `).join('');
    }

    // Render markdown report
    reportContent.innerHTML = renderMarkdown(report.report || '');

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
  }

  function showError(title, message) {
    emptyState.classList.add('hidden');
    loadingState.classList.add('hidden');
    reportContainer.classList.add('hidden');
    errorState.classList.remove('hidden');
    errorTitle.textContent = title || '生成报告失败';
    errorMessage.textContent = message || '请重试';
  }

  function showToast(message) {
    let toast = document.querySelector('.toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
  }
});

// Simple markdown to HTML renderer
function renderMarkdown(md) {
  if (!md) return '';

  let html = md;

  // Escape HTML first (except what we generate)
  html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Code blocks (must be before other rules)
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
    return `<pre><code>${code}</code></pre>`;
  });

  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Italic
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Images
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" style="max-width:100%">');

  // Links
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');

  // Headers (must be after bold/italic)
  html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>');
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

  // Horizontal rules
  html = html.replace(/^---$/gm, '<hr>');

  // Blockquotes
  html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');

  // Tables (simplified: convert markdown tables to HTML)
  html = html.replace(/(\|[^\n]+\|\n\|[-| :]+\|\n((?:\|[^\n]+\|\n?)*))/g, (match) => {
    const lines = match.trim().split('\n');
    if (lines.length < 2) return match;

    const headers = lines[0].split('|').filter(c => c.trim());
    const rows = lines.slice(2).map(line =>
      line.split('|').filter(c => c.trim())
    );

    let tableHtml = '<table><thead><tr>';
    headers.forEach(h => { tableHtml += `<th>${h.trim()}</th>`; });
    tableHtml += '</tr></thead><tbody>';
    rows.forEach(row => {
      tableHtml += '<tr>';
      row.forEach(cell => { tableHtml += `<td>${cell.trim()}</td>`; });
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

  // Paragraphs - wrap remaining text in <p> tags
  // Split by double newline and wrap non-tag content
  const blocks = html.split(/\n\n+/);
  html = blocks.map(block => {
    block = block.trim();
    if (!block) return '';
    if (block.startsWith('<h') || block.startsWith('<table') ||
        block.startsWith('<ul') || block.startsWith('<ol') ||
        block.startsWith('<blockquote') || block.startsWith('<pre') ||
        block.startsWith('<hr')) {
      return block;
    }
    return `<p>${block.replace(/\n/g, '<br>')}</p>`;
  }).join('\n');

  return html;
}

function formatReportAsText(report) {
  let text = `# ${report.query || '对比报告'}\n`;
  text += `生成时间: ${formatDate(report.createdAt)}\n\n`;
  text += `信息来源:\n`;
  if (report.sources) {
    report.sources.forEach((s, i) => {
      text += `  ${i + 1}. ${s.title} - ${s.url}\n`;
    });
  }
  text += `\n---\n\n`;
  // Strip markdown for plain text (keep it readable)
  text += report.report || '';
  return text;
}

function formatDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit'
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function escapeAttr(text) {
  return text.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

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

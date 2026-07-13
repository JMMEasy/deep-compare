// Popup script - handles tab selection and comparison trigger

document.addEventListener('DOMContentLoaded', async () => {
  // DOM elements
  const tabList = document.getElementById('tabList');
  const compareBtn = document.getElementById('compareBtn');
  const refreshBtn = document.getElementById('refreshBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsPanel = document.getElementById('settingsPanel');
  const saveKeyBtn = document.getElementById('saveKeyBtn');
  const apiKeyInput = document.getElementById('apiKeyInput');
  const customQuery = document.getElementById('customQuery');
  const statusMsg = document.getElementById('statusMsg');
  const apiKeyStatus = document.getElementById('apiKeyStatus');
  const statusDot = apiKeyStatus.querySelector('.status-dot');
  const statusText = apiKeyStatus.querySelector('.status-text');

  let selectedTabs = new Set();
  let allTabs = [];

  // Initialize
  await checkApiKey();
  await loadTabs();

  // Event Listeners
  refreshBtn.addEventListener('click', loadTabs);
  settingsBtn.addEventListener('click', toggleSettings);
  saveKeyBtn.addEventListener('click', saveApiKey);
  compareBtn.addEventListener('click', startComparison);

  // Update compare button text based on selection
  function updateButton() {
    const count = selectedTabs.size;
    if (count >= 2) {
      compareBtn.disabled = false;
      compareBtn.textContent = `🚀 开始对比（已选 ${count} 个页面）`;
    } else {
      compareBtn.disabled = true;
      compareBtn.textContent = count === 0
        ? '🚀 开始对比（至少选 2 个页面）'
        : `🚀 开始对比（还需选 ${2 - count} 个页面）`;
    }
  }

  // Check API key status
  async function checkApiKey() {
    const { apiKey } = await chrome.runtime.sendMessage({ action: 'getApiKey' });
    if (apiKey) {
      statusDot.className = 'status-dot connected';
      statusText.textContent = 'API Key 已配置';
      apiKeyInput.value = apiKey;
    } else {
      statusDot.className = 'status-dot';
      statusText.textContent = '未配置 API Key';
    }
  }

  // Toggle settings panel
  function toggleSettings() {
    settingsPanel.classList.toggle('hidden');
    if (!settingsPanel.classList.contains('hidden')) {
      chrome.runtime.sendMessage({ action: 'getApiKey' }).then(({ apiKey }) => {
        apiKeyInput.value = apiKey || '';
      });
    }
  }

  // Save API key
  async function saveApiKey() {
    const key = apiKeyInput.value.trim();
    if (!key) {
      showStatus('请输入 API Key', 'error');
      return;
    }
    if (!key.startsWith('sk-')) {
      showStatus('API Key 格式不正确，应以 sk- 开头', 'error');
      return;
    }
    await chrome.runtime.sendMessage({ action: 'setApiKey', apiKey: key });
    await checkApiKey();
    settingsPanel.classList.add('hidden');
    showStatus('✅ API Key 已保存', 'success');
    setTimeout(() => statusMsg.classList.add('hidden'), 2000);
  }

  // Load open tabs
  async function loadTabs() {
    tabList.innerHTML = '<div class="loading">加载中...</div>';
    selectedTabs.clear();
    updateButton();

    try {
      allTabs = await chrome.runtime.sendMessage({ action: 'getTabs' });
      renderTabList();
    } catch (err) {
      tabList.innerHTML = `<div class="empty">加载失败: ${err.message}</div>`;
    }
  }

  // Render the tab list
  function renderTabList() {
    if (allTabs.length === 0) {
      tabList.innerHTML = '<div class="empty">没有可对比的网页标签页</div>';
      return;
    }

    tabList.innerHTML = allTabs.map(tab => `
      <div class="tab-item ${selectedTabs.has(tab.id) ? 'selected' : ''}" data-tab-id="${tab.id}">
        <input type="checkbox" class="checkbox" ${selectedTabs.has(tab.id) ? 'checked' : ''}>
        <img class="favicon" src="${tab.favIconUrl || ''}" alt="">
        <div class="tab-info">
          <div class="tab-title">${escapeHtml(tab.title)}</div>
          <div class="tab-url">${escapeHtml(tab.url)}</div>
        </div>
      </div>
    `).join('');

    // Hide broken favicon images (CSP-safe, no inline handlers)
    tabList.querySelectorAll('.favicon').forEach(img => {
      img.addEventListener('error', () => { img.style.display = 'none'; });
    });

    // Add click handlers
    tabList.querySelectorAll('.tab-item').forEach(item => {
      item.addEventListener('click', (e) => {
        // Don't toggle if clicking the checkbox directly
        if (e.target.tagName === 'INPUT') return;

        const tabId = parseInt(item.dataset.tabId);
        toggleTab(tabId, item);
      });

      const checkbox = item.querySelector('.checkbox');
      checkbox.addEventListener('change', (e) => {
        e.stopPropagation();
        const tabId = parseInt(item.dataset.tabId);
        if (checkbox.checked) {
          selectedTabs.add(tabId);
        } else {
          selectedTabs.delete(tabId);
        }
        item.classList.toggle('selected', checkbox.checked);
        updateButton();
      });
    });

    updateButton();
  }

  function toggleTab(tabId, element) {
    if (selectedTabs.has(tabId)) {
      selectedTabs.delete(tabId);
      element.classList.remove('selected');
      element.querySelector('.checkbox').checked = false;
    } else {
      selectedTabs.add(tabId);
      element.classList.add('selected');
      element.querySelector('.checkbox').checked = true;
    }
    updateButton();
  }

  // Start comparison
  async function startComparison() {
    if (selectedTabs.size < 2) return;

    const { apiKey } = await chrome.runtime.sendMessage({ action: 'getApiKey' });
    if (!apiKey) {
      settingsPanel.classList.remove('hidden');
      showStatus('请先配置 DeepSeek API Key', 'error');
      return;
    }

    compareBtn.disabled = true;
    compareBtn.textContent = '⏳ 正在分析中...';

    // Open side panel immediately (must be within user gesture context)
    try {
      await chrome.sidePanel.open({ windowId: (await chrome.windows.getCurrent()).id });
    } catch (err) {
      console.log('Side panel open:', err.message);
    }

    // Set loading flag so sidepanel shows loading state
    await chrome.storage.local.set({ loading: true, currentReport: null });

    // Fire-and-forget: send compare to background, then close popup
    const tabIds = Array.from(selectedTabs);
    const query = customQuery.value.trim() || null;
    chrome.runtime.sendMessage({ action: 'compare', tabIds, customQuery: query });

    window.close();
  }

  function showStatus(message, type) {
    statusMsg.textContent = message;
    statusMsg.className = `status-msg ${type}`;
    statusMsg.classList.remove('hidden');
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
});

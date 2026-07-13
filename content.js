// Content script - extracts page content for comparison

(function() {
  // Extract the main content from the page
  function extractContent() {
    const title = document.title || '';

    // Get meta description
    const metaDesc = document.querySelector('meta[name="description"]')?.getAttribute('content') ||
                     document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '';

    // Try to find the main content area
    let mainContent = '';

    // Priority selectors for main content
    const contentSelectors = [
      'article',
      '[role="main"]',
      'main',
      '.post-content',
      '.article-content',
      '.entry-content',
      '.content',
      '#content',
      '.post',
      '.article'
    ];

    let contentElement = null;
    for (const selector of contentSelectors) {
      const el = document.querySelector(selector);
      if (el && el.textContent.trim().length > 200) {
        contentElement = el;
        break;
      }
    }

    // Fallback to body
    if (!contentElement) {
      contentElement = document.body;
    }

    // Clone and clean the content
    const clone = contentElement.cloneNode(true);

    // Remove non-content elements
    const removeSelectors = [
      'script', 'style', 'nav', 'header', 'footer',
      '.nav', '.navbar', '.navigation', '.menu',
      '.sidebar', '.aside', '.widget',
      '.advertisement', '.ad', '.ads', '.adsbygoogle',
      '.cookie-banner', '.cookie-consent',
      '.social-share', '.share-buttons',
      '.comments', '.comment-section',
      '.related-posts', '.recommended',
      'iframe', 'noscript'
    ];

    removeSelectors.forEach(sel => {
      clone.querySelectorAll(sel).forEach(el => el.remove());
    });

    // Get clean text
    let text = clone.textContent || '';

    // Clean up whitespace
    text = text.replace(/\s+/g, ' ').trim();

    // Truncate to reasonable length (~3000 chars per page for DeepSeek)
    const maxLength = 3000;
    if (text.length > maxLength) {
      text = text.substring(0, maxLength) + '...';
    }

    // Extract potential key data points
    const prices = extractPrices(clone);
    const specs = extractSpecs(clone);
    const ratings = extractRatings(clone);
    const dates = extractDates(clone);

    return {
      title,
      metaDescription: metaDesc,
      url: window.location.href,
      content: text,
      keyData: {
        prices,
        specs,
        ratings,
        dates
      }
    };
  }

  function extractPrices(container) {
    const pricePattern = /(?:¥|￥|€|\$|£|USD|CNY)\s*\d[\d,.]*|[\d,.]+\s*(?:元|块|美元|欧元|英镑)/g;
    const text = container.textContent || '';
    const matches = text.match(pricePattern) || [];
    return [...new Set(matches)].slice(0, 10);
  }

  function extractSpecs(container) {
    // Look for spec tables or lists
    const specItems = [];
    const tables = container.querySelectorAll('table');
    tables.forEach(table => {
      const rows = table.querySelectorAll('tr');
      rows.forEach(row => {
        const cells = row.querySelectorAll('td, th');
        if (cells.length === 2) {
          specItems.push(`${cells[0].textContent.trim()}: ${cells[1].textContent.trim()}`);
        }
      });
    });
    return specItems.slice(0, 20);
  }

  function extractRatings(container) {
    const ratingPattern = /(\d+\.?\d*)\s*(?:分|星|rating|score|out of \d+)/gi;
    const text = container.textContent || '';
    const matches = text.match(ratingPattern) || [];
    return [...new Set(matches)].slice(0, 5);
  }

  function extractDates(container) {
    const datePattern = /\d{4}[-/年]\d{1,2}[-/月]\d{1,2}[日号]?|\d{1,2}[-/]\d{1,2}[-/]\d{4}/g;
    const text = container.textContent || '';
    const matches = text.match(datePattern) || [];
    return [...new Set(matches)].slice(0, 5);
  }

  // Listen for extraction requests from background
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'extractContent') {
      try {
        const data = extractContent();
        sendResponse({ success: true, data });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    }
    return true; // Keep the message channel open for async response
  });
})();

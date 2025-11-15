document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const tabCountBadge = document.getElementById('tabCountBadge');
  const dupCountEl = document.getElementById('dupCount');
  const groupCountEl = document.getElementById('groupCount');
  const tabListEl = document.getElementById('tabList');
  const searchInput = document.getElementById('searchInput');

  const groupBtn = document.getElementById('groupBtn');
  const dedupBtn = document.getElementById('dedupBtn');
  const sortBtn = document.getElementById('sortBtn');

  let allTabs = [];

  // Initialize and load tabs
  async function loadTabs() {
    allTabs = await chrome.tabs.query({ currentWindow: true });
    
    // Get active groups in current window
    const groups = await chrome.tabGroups.query({ windowId: chrome.windows.WINDOW_ID_CURRENT });
    groupCountEl.textContent = groups.length;

    updateTabStats();
    renderTabList(allTabs);
  }

  // Update badge and stats card
  function updateTabStats() {
    tabCountBadge.textContent = `${allTabs.length} Tabs`;
    
    // Count duplicates (same URL)
    const urls = new Set();
    let dupCount = 0;
    allTabs.forEach(tab => {
      if (urls.has(tab.url)) {
        dupCount++;
      } else {
        urls.add(tab.url);
      }
    });
    dupCountEl.textContent = dupCount;
  }

  // Render tab elements
  function renderTabList(tabsToRender) {
    tabListEl.innerHTML = '';
    if (tabsToRender.length === 0) {
      tabListEl.innerHTML = '<div class="state-view"><p>No matching tabs found</p></div>';
      return;
    }

    tabsToRender.forEach(tab => {
      const item = document.createElement('div');
      item.className = 'tab-item';

      // Parse domain
      let domain = 'Unknown';
      try {
        if (tab.url) {
          const urlObj = new URL(tab.url);
          domain = urlObj.hostname.replace('www.', '');
        }
      } catch (e) {}

      // Favicon handling
      const favUrl = tab.favIconUrl;
      const iconHtml = favUrl 
        ? `<img class="tab-favicon" src="${favUrl}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex'">
           <div class="tab-favicon-fallback" style="display:none">${domain.substring(0, 2).toUpperCase()}</div>`
        : `<div class="tab-favicon-fallback">${domain.substring(0, 2).toUpperCase()}</div>`;

      item.innerHTML = `
        <div class="tab-info-wrapper" data-id="${tab.id}">
          ${iconHtml}
          <div class="tab-details">
            <span class="tab-title" title="${escapeHtml(tab.title || '')}">${escapeHtml(tab.title || 'New Tab')}</span>
            <span class="tab-domain">${domain}</span>
          </div>
        </div>
        <div class="tab-actions">
          <button class="btn-close" data-id="${tab.id}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      `;

      // Event Listeners
      item.querySelector('.tab-info-wrapper').addEventListener('click', () => {
        chrome.tabs.update(tab.id, { active: true });
        chrome.windows.update(tab.windowId, { focused: true });
      });

      item.querySelector('.btn-close').addEventListener('click', (e) => {
        e.stopPropagation();
        chrome.tabs.remove(tab.id, () => {
          loadTabs();
        });
      });

      tabListEl.appendChild(item);
    });
  }

  // Search Filter
  searchInput.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase();
    const filtered = allTabs.filter(tab => 
      (tab.title && tab.title.toLowerCase().includes(query)) || 
      (tab.url && tab.url.toLowerCase().includes(query))
    );
    renderTabList(filtered);
  });

  // Action: Auto-Group Tabs by domain
  groupBtn.addEventListener('click', async () => {
    const domainGroups = {};
    
    // Group tabs by domain host
    allTabs.forEach(tab => {
      if (tab.pinned) return; // Skip pinned tabs
      try {
        const urlObj = new URL(tab.url);
        const host = urlObj.hostname.replace('www.', '');
        // Only group standard websites, skip extension pages or chrome pages
        if (urlObj.protocol.startsWith('http')) {
          if (!domainGroups[host]) {
            domainGroups[host] = [];
          }
          domainGroups[host].push(tab.id);
        }
      } catch (e) {}
    });

    const colors = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
    let idx = 0;

    for (const [domain, tabIds] of Object.entries(domainGroups)) {
      if (tabIds.length >= 2) {
        // Group these tabs together
        const groupId = await chrome.tabs.group({ tabIds: tabIds });
        const color = colors[idx % colors.length];
        await chrome.tabGroups.update(groupId, { 
          title: domain, 
          color: color 
        });
        idx++;
      }
    }

    loadTabs();
  });

  // Action: Deduplicate Tabs
  dedupBtn.addEventListener('click', async () => {
    const seenUrls = {};
    const tabsToRemove = [];

    allTabs.forEach(tab => {
      if (seenUrls[tab.url]) {
        tabsToRemove.push(tab.id);
      } else {
        seenUrls[tab.url] = true;
      }
    });

    if (tabsToRemove.length > 0) {
      await chrome.tabs.remove(tabsToRemove);
      alert(`Closed ${tabsToRemove.length} duplicate tabs.`);
      loadTabs();
    } else {
      alert('No duplicate tabs found!');
    }
  });

  // Action: Sort Tabs A-Z
  sortBtn.addEventListener('click', async () => {
    // Sort logic
    const sorted = [...allTabs].sort((a, b) => {
      const titleA = (a.title || '').toLowerCase();
      const titleB = (b.title || '').toLowerCase();
      return titleA.localeCompare(titleB);
    });

    for (let i = 0; i < sorted.length; i++) {
      await chrome.tabs.move(sorted[i].id, { index: i });
    }

    loadTabs();
  });

  // Helper
  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  loadTabs();
});

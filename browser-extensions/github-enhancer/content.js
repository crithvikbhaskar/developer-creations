(function () {
  let sidebarEl = null;
  let toggleBtnEl = null;

  // Initialize extension elements
  function init() {
    // Only target GitHub profile pages (detect presence of profile class or avatar card)
    const isProfile = document.querySelector('.vcard-names') || document.querySelector('.js-profile-editable-area');
    if (!isProfile) {
      removeElements();
      return;
    }

    // Load configs from storage
    chrome.storage.local.get(['githubTheme', 'enableSidebar'], (config) => {
      applyTheme(config.githubTheme || 'default');
      
      const showSidebar = config.enableSidebar !== false;
      if (showSidebar) {
        injectElements();
      } else {
        removeElements();
      }
    });
  }

  // Inject UI elements onto the page
  function injectElements() {
    if (document.getElementById('auragit-sidebar-root')) return;

    // Scrape profile stats
    const stats = scrapeGitHubStats();

    // 1. Injected Sidebar Container
    sidebarEl = document.createElement('div');
    sidebarEl.id = 'auragit-sidebar-root';
    sidebarEl.className = 'auragit-sidebar';
    sidebarEl.innerHTML = `
      <div class="auragit-header">
        <h2>AuraGit Enhancer</h2>
        <button class="auragit-close-btn">&times;</button>
      </div>
      <div class="auragit-body">
        
        <!-- Stats Section -->
        <div class="auragit-section">
          <h3>Profile Snapshot</h3>
          <div class="auragit-stats-grid">
            <div class="auragit-stat-card">
              <div class="auragit-stat-val">${stats.contributions}</div>
              <div class="auragit-stat-lbl">Contributions</div>
            </div>
            <div class="auragit-stat-card">
              <div class="auragit-stat-val">${stats.followers}</div>
              <div class="auragit-stat-lbl">Followers</div>
            </div>
            <div class="auragit-stat-card">
              <div class="auragit-stat-val">${stats.following}</div>
              <div class="auragit-stat-lbl">Following</div>
            </div>
            <div class="auragit-stat-card">
              <div class="auragit-stat-val">${stats.repos}</div>
              <div class="auragit-stat-lbl">Repositories</div>
            </div>
          </div>
        </div>

        <!-- Markdown Badge Builder -->
        <div class="auragit-section">
          <h3>Sleek Badge Builder</h3>
          
          <div class="auragit-form-group">
            <label>Badge Label</label>
            <input type="text" id="badgeLabel" value="Skill">
          </div>
          
          <div class="auragit-form-group">
            <label>Badge Text</label>
            <input type="text" id="badgeText" value="Gemini AI">
          </div>

          <div class="auragit-form-group">
            <label>Color Accent</label>
            <select id="badgeColor">
              <option value="10b981">Emerald Green</option>
              <option value="3b82f6" selected>Electric Blue</option>
              <option value="a855f7">Amethyst Purple</option>
              <option value="f43f5e">Cherry Pink</option>
              <option value="f59e0b">Amber Gold</option>
            </select>
          </div>

          <div class="auragit-badge-preview">
            <img id="badgePreviewImg" src="https://img.shields.io/badge/Skill-Gemini_AI-3b82f6?style=flat-square">
          </div>

          <button id="auragitCopyBadgeBtn" class="auragit-btn">
            Copy Markdown Link
          </button>
        </div>

        <!-- Profile Utilities -->
        <div class="auragit-section">
          <h3>Quick Utilities</h3>
          <button id="auragitCopyReadmeBtn" class="auragit-btn" style="background: rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); color:#fff">
            Generate Template Profile README
          </button>
        </div>

      </div>
    `;

    // 2. Injected Floating Toggle button
    toggleBtnEl = document.createElement('button');
    toggleBtnEl.className = 'auragit-toggle-btn';
    toggleBtnEl.title = 'AuraGit Dashboard';
    toggleBtnEl.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>
    `;

    document.body.appendChild(sidebarEl);
    document.body.appendChild(toggleBtnEl);

    // Event Handlers
    toggleBtnEl.addEventListener('click', () => {
      sidebarEl.classList.toggle('open');
    });

    sidebarEl.querySelector('.auragit-close-btn').addEventListener('click', () => {
      sidebarEl.classList.remove('open');
    });

    // Setup Badge Builder Interactivity
    const labelIn = sidebarEl.querySelector('#badgeLabel');
    const textIn = sidebarEl.querySelector('#badgeText');
    const colorIn = sidebarEl.querySelector('#badgeColor');
    const previewImg = sidebarEl.querySelector('#badgePreviewImg');
    const copyBadgeBtn = sidebarEl.querySelector('#auragitCopyBadgeBtn');

    function updateBadgePreview() {
      const label = encodeURIComponent(labelIn.value.trim());
      const text = encodeURIComponent(textIn.value.trim());
      const color = colorIn.value;
      const url = `https://img.shields.io/badge/${label}-${text}-${color}?style=flat-square`;
      previewImg.src = url;
    }

    labelIn.addEventListener('input', updateBadgePreview);
    textIn.addEventListener('input', updateBadgePreview);
    colorIn.addEventListener('change', updateBadgePreview);

    copyBadgeBtn.addEventListener('click', () => {
      const label = labelIn.value.trim();
      const text = textIn.value.trim();
      const color = colorIn.value;
      const md = `![${label}](https://img.shields.io/badge/${encodeURIComponent(label)}-${encodeURIComponent(text)}-${color}?style=flat-square)`;
      
      navigator.clipboard.writeText(md).then(() => {
        const originalText = copyBadgeBtn.textContent;
        copyBadgeBtn.textContent = 'Copied!';
        setTimeout(() => copyBadgeBtn.textContent = originalText, 1500);
      });
    });

    // Copy Readme Template helper
    sidebarEl.querySelector('#auragitCopyReadmeBtn').addEventListener('click', () => {
      const readmeTemplate = `# Hi, I'm ${stats.userName || 'a Developer'}! 👋

## 🚀 About Me
- 🔭 I’m currently working on extension integrations and themes.
- ⚡ Stats: In the past year, I made **${stats.contributions}** contributions on GitHub.
- 💬 Ask me about UI design, CSS variables, and clean code architectures.

## 🛠️ Skills & Technologies
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![ChromeExtension](https://img.shields.io/badge/Chrome_Extension-4285F4?style=for-the-badge&logo=google-chrome&logoColor=white)

---
*Generated using AuraGit Profile Enhancer*`;

      navigator.clipboard.writeText(readmeTemplate).then(() => {
        alert('A premium README template has been copied to your clipboard!');
      });
    });
  }

  // Scrape stats from GitHub DOM safely
  function scrapeGitHubStats() {
    const stats = {
      contributions: '0',
      followers: '0',
      following: '0',
      repos: '0',
      userName: ''
    };

    try {
      // Scrape username
      const nameEl = document.querySelector('.vcard-fullname');
      if (nameEl) stats.userName = nameEl.textContent.trim();

      // Scrape contributions
      const contribEl = document.querySelector('.js-yearly-contributions h2');
      if (contribEl) {
        const match = contribEl.textContent.match(/[\d,]+/);
        if (match) stats.contributions = match[0];
      }

      // Scrape followers / following
      const followersLink = document.querySelector('a[href$="tab=followers"] span.text-bold');
      if (followersLink) stats.followers = followersLink.textContent.trim();

      const followingLink = document.querySelector('a[href$="tab=following"] span.text-bold');
      if (followingLink) stats.following = followingLink.textContent.trim();

      // Scrape Repositories count
      const reposBadge = document.querySelector('a[href$="tab=repositories"] span.Counter');
      if (reposBadge) {
        stats.repos = reposBadge.textContent.trim();
      } else {
        const repoNavBadge = document.querySelector('[data-tab-item="repositories"] .Counter');
        if (repoNavBadge) stats.repos = repoNavBadge.textContent.trim();
      }
    } catch (e) {
      console.warn('Scraping error: ', e);
    }

    return stats;
  }

  // Remove elements from DOM
  function removeElements() {
    const sidebar = document.getElementById('auragit-sidebar-root');
    if (sidebar) sidebar.remove();
    
    const toggle = document.querySelector('.auragit-toggle-btn');
    if (toggle) toggle.remove();
  }

  // Apply visual theme style classes to body
  function applyTheme(theme) {
    // Remove existing themes
    document.body.classList.remove(
      'auragit-theme-cyberpunk',
      'auragit-theme-neon',
      'auragit-theme-emerald',
      'auragit-theme-dracula'
    );

    if (theme !== 'default') {
      document.body.classList.add(`auragit-theme-${theme}`);
    }
  }

  // Listen for message instructions from Popup
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'updateTheme') {
      applyTheme(request.theme);
    } else if (request.action === 'toggleSidebar') {
      if (request.enabled) {
        injectElements();
      } else {
        removeElements();
      }
    }
    return true;
  });

  // Run on page transition (GitHub uses custom routing/PJAX, so observe changes)
  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    const url = location.href;
    if (url !== lastUrl) {
      lastUrl = url;
      // Re-run checks on location change
      setTimeout(init, 500);
    }
  });
  observer.observe(document, { subtree: true, childList: true });

  // Init
  init();
})();

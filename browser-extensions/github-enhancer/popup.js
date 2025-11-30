document.addEventListener('DOMContentLoaded', () => {
  const themeButtons = document.querySelectorAll('.theme-btn');
  const enableSidebarCheckbox = document.getElementById('enableSidebar');

  // Load configuration
  chrome.storage.local.get(['githubTheme', 'enableSidebar'], (result) => {
    // Theme default 'default'
    const theme = result.githubTheme || 'default';
    themeButtons.forEach(btn => {
      if (btn.getAttribute('data-theme') === theme) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Sidebar default enabled
    enableSidebarCheckbox.checked = result.enableSidebar !== false;
  });

  // Theme change
  themeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      themeButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const theme = btn.getAttribute('data-theme');
      chrome.storage.local.set({ githubTheme: theme }, () => {
        notifyTabs({ action: 'updateTheme', theme: theme });
      });
    });
  });

  // Sidebar toggled
  enableSidebarCheckbox.addEventListener('change', (e) => {
    const enabled = e.target.checked;
    chrome.storage.local.set({ enableSidebar: enabled }, () => {
      notifyTabs({ action: 'toggleSidebar', enabled: enabled });
    });
  });

  // Helper to notify active GitHub tab
  async function notifyTabs(message) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.url && tab.url.includes('github.com')) {
        chrome.tabs.sendMessage(tab.id, message, () => {
          // Ignore error if receiver isn't listening yet
          if (chrome.runtime.lastError) {}
        });
      }
    } catch (e) {}
  }
});

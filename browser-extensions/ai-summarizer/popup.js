document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsPane = document.getElementById('settingsPane');
  const apiKeyInput = document.getElementById('apiKey');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  
  const summaryLengthSelect = document.getElementById('summaryLength');
  const summaryFormatSelect = document.getElementById('summaryFormat');
  const summarizeBtn = document.getElementById('summarizeBtn');
  
  const idleState = document.getElementById('idleState');
  const loadingState = document.getElementById('loadingState');
  const errorState = document.getElementById('errorState');
  const errorText = document.getElementById('errorText');
  const outputState = document.getElementById('outputState');
  
  const summaryContent = document.getElementById('summaryContent');
  const copyBtn = document.getElementById('copyBtn');

  // Load API Key
  chrome.storage.local.get(['geminiApiKey'], (result) => {
    if (result.geminiApiKey) {
      apiKeyInput.value = result.geminiApiKey;
    } else {
      // Show settings pane if key is missing
      settingsPane.classList.remove('hidden');
    }
  });

  // Toggle Settings Pane
  settingsBtn.addEventListener('click', () => {
    settingsPane.classList.toggle('hidden');
  });

  // Save Settings
  saveSettingsBtn.addEventListener('click', () => {
    const key = apiKeyInput.value.trim();
    chrome.storage.local.set({ geminiApiKey: key }, () => {
      settingsPane.classList.add('hidden');
      alert('Gemini API key saved!');
    });
  });

  // Copy Summary
  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(summaryContent.innerText).then(() => {
      const originalSvg = copyBtn.innerHTML;
      copyBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
      setTimeout(() => {
        copyBtn.innerHTML = originalSvg;
      }, 1500);
    });
  });

  // Switch View Helper
  function showState(state) {
    idleState.classList.add('hidden');
    loadingState.classList.add('hidden');
    errorState.classList.add('hidden');
    outputState.classList.add('hidden');

    if (state === 'idle') idleState.classList.remove('hidden');
    else if (state === 'loading') loadingState.classList.remove('hidden');
    else if (state === 'error') errorState.classList.remove('hidden');
    else if (state === 'output') outputState.classList.remove('hidden');
  }

  // Summarize Action
  summarizeBtn.addEventListener('click', async () => {
    const res = await chrome.storage.local.get(['geminiApiKey']);
    const apiKey = res.geminiApiKey;

    if (!apiKey) {
      errorText.textContent = 'Please configure your Gemini API Key in Settings first!';
      showState('error');
      settingsPane.classList.remove('hidden');
      return;
    }

    showState('loading');

    try {
      // Get current active tab
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) {
        throw new Error('No active tab found.');
      }

      // Inject content script if not already injected
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        });
      } catch (err) {
        console.log('Script injection ignored or already done: ', err);
      }

      // Extract text content
      const pageInfo = await new Promise((resolve, reject) => {
        chrome.tabs.sendMessage(tab.id, { action: 'extractText' }, (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error('Cannot read page content on this page (e.g. system page or chrome store).'));
          } else {
            resolve(response);
          }
        });
      });

      if (!pageInfo || !pageInfo.text || pageInfo.text.trim().length < 50) {
        throw new Error('Not enough text content found on this webpage to summarize.');
      }

      // Setup Gemini parameters
      const length = summaryLengthSelect.value;
      const format = summaryFormatSelect.value;
      
      let promptInstructions = '';
      if (length === 'short') {
        promptInstructions += 'Provide a brief, high-level summary (TL;DR) of about 2-3 sentences. ';
      } else if (length === 'medium') {
        promptInstructions += 'Provide a balanced, mid-length summary highlighting the core points. ';
      } else {
        promptInstructions += 'Provide a detailed, comprehensive summary covering all key aspects, background context, and conclusions. ';
      }

      if (format === 'bullets') {
        promptInstructions += 'Output the summary strictly as a clean bulleted list of key takeaways, using markdown bullets (*).';
      } else {
        promptInstructions += 'Output the summary as 1-3 well-structured paragraphs.';
      }

      const prompt = `You are a professional reading assistant. Analyze the text below from the webpage titled "${pageInfo.title}".
Instructions: ${promptInstructions}
Do not mention "based on the text provided" or similar phrases. Go straight to the information.

Text to summarize:
${pageInfo.text}`;

      // Call Gemini API
      const apiURL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
      
      const response = await fetch(apiURL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: prompt }]
          }],
          generationConfig: {
            temperature: 0.2
          }
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || 'Failed to call Gemini API.');
      }

      const data = await response.json();
      const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!generatedText) {
        throw new Error('No summary returned from Gemini API.');
      }

      // Render markdown paragraphs/bullets in HTML simply
      summaryContent.innerHTML = formatText(generatedText);
      showState('output');

    } catch (error) {
      errorText.textContent = error.message;
      showState('error');
    }
  });

  // Basic markdown format parsing helper
  function formatText(text) {
    return text
      .split('\n')
      .map(line => {
        line = line.trim();
        if (line.startsWith('* ') || line.startsWith('- ')) {
          return `<li>${line.substring(2)}</li>`;
        }
        if (line.length === 0) return '';
        return `<p>${line}</p>`;
      })
      .join('')
      .replace(/(<li>.*?<\/li>)+/g, '<ul>$&</ul>'); // Wrap group of list items in ul
  }
});

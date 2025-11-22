document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsPane = document.getElementById('settingsPane');
  const apiKeyInput = document.getElementById('apiKey');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');

  const wrongUrlState = document.getElementById('wrongUrlState');
  const activeVideoState = document.getElementById('activeVideoState');
  const videoTitleEl = document.getElementById('videoTitle');

  const summarizeBtn = document.getElementById('summarizeBtn');
  const viewTranscriptBtn = document.getElementById('viewTranscriptBtn');

  const idleState = document.getElementById('idleState');
  const loadingState = document.getElementById('loadingState');
  const loadingMessage = document.getElementById('loadingMessage');
  const errorState = document.getElementById('errorState');
  const errorText = document.getElementById('errorText');
  const summaryState = document.getElementById('summaryState');
  const summaryContent = document.getElementById('summaryContent');
  const transcriptState = document.getElementById('transcriptState');
  const transcriptContent = document.getElementById('transcriptContent');

  const copySummaryBtn = document.getElementById('copySummaryBtn');
  const copyTranscriptBtn = document.getElementById('copyTranscriptBtn');

  let activeTab = null;
  let cachedTranscript = null;

  // Load settings
  chrome.storage.local.get(['geminiApiKey'], (result) => {
    if (result.geminiApiKey) {
      apiKeyInput.value = result.geminiApiKey;
    } else {
      settingsPane.classList.remove('hidden');
    }
  });

  // Toggle settings
  settingsBtn.addEventListener('click', () => {
    settingsPane.classList.toggle('hidden');
  });

  // Save settings
  saveSettingsBtn.addEventListener('click', () => {
    const key = apiKeyInput.value.trim();
    chrome.storage.local.set({ geminiApiKey: key }, () => {
      settingsPane.classList.add('hidden');
      alert('Gemini API key saved!');
    });
  });

  // Check current active tab is YouTube video
  async function checkActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && tab.url.includes('youtube.com/watch')) {
      activeTab = tab;
      wrongUrlState.classList.add('hidden');
      activeVideoState.classList.remove('hidden');
      
      // Update basic title from tab title
      videoTitleEl.textContent = tab.title.replace(' - YouTube', '');
    } else {
      wrongUrlState.classList.remove('hidden');
      activeVideoState.classList.add('hidden');
    }
  }

  // Switch UI states helper
  function showResultState(state) {
    idleState.classList.add('hidden');
    loadingState.classList.add('hidden');
    errorState.classList.add('hidden');
    summaryState.classList.add('hidden');
    transcriptState.classList.add('hidden');

    if (state === 'idle') idleState.classList.remove('hidden');
    else if (state === 'loading') loadingState.classList.remove('hidden');
    else if (state === 'error') errorState.classList.remove('hidden');
    else if (state === 'summary') summaryState.classList.remove('hidden');
    else if (state === 'transcript') transcriptState.classList.remove('hidden');
  }

  // Format seconds to [MM:SS]
  function formatSeconds(secs) {
    const hours = Math.floor(secs / 3600);
    const minutes = Math.floor((secs % 3600) / 60);
    const seconds = Math.floor(secs % 60);
    
    const mm = String(minutes).padStart(2, '0');
    const ss = String(seconds).padStart(2, '0');
    
    if (hours > 0) {
      return `${hours}:${mm}:${ss}`;
    }
    return `${mm}:${ss}`;
  }

  // Fetch YouTube Transcript
  async function fetchTranscript() {
    if (cachedTranscript) return cachedTranscript;

    showResultState('loading');
    loadingMessage.textContent = 'Extracting caption metadata...';

    try {
      // Execute in the MAIN world to access window.ytInitialPlayerResponse
      const result = await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        world: 'MAIN',
        func: async () => {
          try {
            const playerResponse = window.ytInitialPlayerResponse;
            const captionTracks = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
            
            if (!captionTracks || captionTracks.length === 0) {
              throw new Error('This YouTube video does not contain accessible transcription tracks or subtitles.');
            }
            
            // Prefer English (auto-generated or manual), or get first track
            let track = captionTracks.find(t => t.languageCode === 'en') || captionTracks[0];
            
            const res = await fetch(track.baseUrl);
            if (!res.ok) throw new Error('Failed to retrieve subtitle file.');
            const xml = await res.text();
            
            return {
              title: playerResponse?.videoDetails?.title || document.title,
              xml: xml
            };
          } catch (e) {
            return { error: e.message };
          }
        }
      });

      const data = result[0]?.result;
      if (!data) {
        throw new Error('Could not execute script on YouTube page.');
      }
      if (data.error) {
        throw new Error(data.error);
      }

      // Update actual video title
      videoTitleEl.textContent = data.title;

      // Parse XML
      loadingMessage.textContent = 'Parsing transcript XML...';
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(data.xml, 'text/xml');
      const textNodes = xmlDoc.getElementsByTagName('text');

      if (textNodes.length === 0) {
        throw new Error('Subtitles file is empty.');
      }

      const lines = [];
      for (let i = 0; i < textNodes.length; i++) {
        const node = textNodes[i];
        const start = parseFloat(node.getAttribute('start') || 0);
        const dur = parseFloat(node.getAttribute('dur') || 0);
        const text = node.textContent
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
        
        lines.push({ start, dur, text });
      }

      cachedTranscript = lines;
      return lines;

    } catch (e) {
      errorText.textContent = e.message;
      showResultState('error');
      throw e;
    }
  }

  // Display raw transcript
  viewTranscriptBtn.addEventListener('click', async () => {
    try {
      const lines = await fetchTranscript();
      transcriptContent.innerHTML = '';
      
      lines.forEach(line => {
        const item = document.createElement('div');
        item.className = 'transcript-line';
        item.innerHTML = `
          <span class="time-stamp">${formatSeconds(line.start)}</span>
          <span class="text-content">${escapeHtml(line.text)}</span>
        `;
        transcriptContent.appendChild(item);
      });
      showResultState('transcript');
    } catch (e) {
      // Error handled in fetchTranscript
    }
  });

  // Action: Summarize transcript via Gemini
  summarizeBtn.addEventListener('click', async () => {
    const res = await chrome.storage.local.get(['geminiApiKey']);
    const apiKey = res.geminiApiKey;

    if (!apiKey) {
      errorText.textContent = 'Please configure your Gemini API Key in Settings first!';
      showResultState('error');
      settingsPane.classList.remove('hidden');
      return;
    }

    try {
      const lines = await fetchTranscript();
      showResultState('loading');
      loadingMessage.textContent = 'Summarizing transcript via Gemini...';

      // Create timestamped text dump
      let textDump = '';
      lines.forEach(l => {
        textDump += `[${formatSeconds(l.start)}] ${l.text}\n`;
      });

      // Keep within reasonable model prompt context
      if (textDump.length > 30000) {
        textDump = textDump.substring(0, 30000) + '\n[Transcript truncated for size...]';
      }

      const prompt = `You are a YouTube Video Summarizer. Analyze the following transcript of a video named "${videoTitleEl.textContent}".
Extract the core teachings, timeline breakdown, and primary takeaways.

Structure your response into:
1. ### Key Takeaways
Provide a bulleted list of 4-6 crucial concepts discussed in this video.
2. ### Timeline Breakdown
Provide a timestamped list (e.g. "01:23 - Section Title: brief summary") dividing the video into logical segments.

Here is the transcript:
${textDump}`;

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
        const errJson = await response.json();
        throw new Error(errJson.error?.message || 'Failed to request summary from Gemini API.');
      }

      const data = await response.json();
      const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!generatedText) {
        throw new Error('No summary content returned from Gemini.');
      }

      summaryContent.innerHTML = formatMarkdown(generatedText);
      showResultState('summary');

    } catch (e) {
      errorText.textContent = e.message;
      showResultState('error');
    }
  });

  // Copy helpers
  copySummaryBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(summaryContent.innerText).then(() => {
      const original = copySummaryBtn.innerHTML;
      copySummaryBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
      setTimeout(() => copySummaryBtn.innerHTML = original, 1500);
    });
  });

  copyTranscriptBtn.addEventListener('click', () => {
    let transcriptText = '';
    cachedTranscript.forEach(l => {
      transcriptText += `[${formatSeconds(l.start)}] ${l.text}\n`;
    });
    navigator.clipboard.writeText(transcriptText).then(() => {
      const original = copyTranscriptBtn.innerHTML;
      copyTranscriptBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
      setTimeout(() => copyTranscriptBtn.innerHTML = original, 1500);
    });
  });

  // Basic markdown parser
  function formatMarkdown(text) {
    return text
      .split('\n')
      .map(line => {
        line = line.trim();
        if (line.startsWith('### ')) {
          return `<h3>${line.substring(4)}</h3>`;
        }
        if (line.startsWith('* ') || line.startsWith('- ')) {
          return `<li>${line.substring(2)}</li>`;
        }
        if (line.length === 0) return '';
        return `<p>${line}</p>`;
      })
      .join('')
      .replace(/(<li>.*?<\/li>)+/g, '<ul>$&</ul>');
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  checkActiveTab();
});

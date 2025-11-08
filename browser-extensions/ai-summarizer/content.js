// Extracts main text content from a page
function getPageContent() {
  const selectors = [
    'article', 
    'main', 
    '#content', 
    '.content', 
    '.post', 
    '.article',
    '#main',
    '#main-content'
  ];
  
  let contentElement = null;
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.innerText.trim().length > 500) {
      contentElement = el;
      break;
    }
  }
  
  if (!contentElement) {
    contentElement = document.body;
  }
  
  // Clone element to clean it without affecting the live page
  const clone = contentElement.cloneNode(true);
  
  // Remove scripts, styles, navs, footers, headers
  const toRemove = clone.querySelectorAll('script, style, nav, footer, header, iframe, noscript, .nav, .footer, .header, .comments, #comments');
  toRemove.forEach(el => el.remove());
  
  const text = clone.innerText
    .replace(/\s+/g, ' ')
    .trim();
    
  return {
    title: document.title,
    text: text.substring(0, 15000) // Keep within model context limits
  };
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractText') {
    sendResponse(getPageContent());
  }
  return true;
});

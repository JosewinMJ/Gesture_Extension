/**
 * Background Service Worker (background.js)
 * 
 * Listens for gesture trigger messages from content scripts and executes
 * privileged Chrome Extension API actions.
 */

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log("Background received gesture request:", request);

  const tabId = sender.tab ? sender.tab.id : null;

  if (!tabId && request.action !== 'new_tab') {
    console.warn("No active tab context for requested action:", request.action);
    return;
  }

  switch (request.action) {
    case 'close_tab':
      chrome.tabs.remove(tabId, () => {
        if (chrome.runtime.lastError) {
          console.error("Error closing tab:", chrome.runtime.lastError.message);
        }
      });
      break;

    case 'new_tab':
      chrome.tabs.create({}, () => {
        if (chrome.runtime.lastError) {
          console.error("Error creating tab:", chrome.runtime.lastError.message);
        }
      });
      break;

    case 'go_back':
      chrome.tabs.goBack(tabId, () => {
        if (chrome.runtime.lastError) {
          // Fallback if no history to go back to
          console.warn("Cannot go back:", chrome.runtime.lastError.message);
        }
      });
      break;

    case 'go_forward':
      chrome.tabs.goForward(tabId, () => {
        if (chrome.runtime.lastError) {
          // Fallback if no history to go forward to
          console.warn("Cannot go forward:", chrome.runtime.lastError.message);
        }
      });
      break;

    case 'zoom_in':
      chrome.tabs.getZoom(tabId, (currentZoom) => {
        const targetZoom = Math.min(3.0, currentZoom + 0.1);
        chrome.tabs.setZoom(tabId, targetZoom, () => {
          if (chrome.runtime.lastError) {
            console.error("Zoom in failed:", chrome.runtime.lastError.message);
          }
        });
      });
      break;

    case 'zoom_out':
      chrome.tabs.getZoom(tabId, (currentZoom) => {
        const targetZoom = Math.max(0.3, currentZoom - 0.1);
        chrome.tabs.setZoom(tabId, targetZoom, () => {
          if (chrome.runtime.lastError) {
            console.error("Zoom out failed:", chrome.runtime.lastError.message);
          }
        });
      });
      break;

    case 'refresh_page':
      chrome.tabs.reload(tabId, { bypassCache: false }, () => {
        if (chrome.runtime.lastError) {
          console.error("Refresh failed:", chrome.runtime.lastError.message);
        }
      });
      break;

    case 'take_screenshot':
      // Captures the visible tab and triggers a download
      chrome.tabs.captureVisibleTab(null, { format: 'png' }, (dataUrl) => {
        if (chrome.runtime.lastError) {
          console.error("Capture screenshot failed:", chrome.runtime.lastError.message);
          return;
        }

        const dateStr = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `gesture_screenshot_${dateStr}.png`;

        chrome.downloads.download({
          url: dataUrl,
          filename: filename,
          saveAs: false
        }, (downloadId) => {
          if (chrome.runtime.lastError) {
            console.error("Screenshot download failed:", chrome.runtime.lastError.message);
          } else {
            console.log(`Screenshot download started. ID: ${downloadId}`);
          }
        });
      });
      break;

    case 'save_page':
      // Triggers a download of the current webpage URL as HTML
      if (sender.tab && sender.tab.url && !sender.tab.url.startsWith('chrome://')) {
        let cleanTitle = (sender.tab.title || 'page')
          .replace(/[^a-z0-9]/gi, '_')
          .toLowerCase()
          .substring(0, 50);
        
        chrome.downloads.download({
          url: sender.tab.url,
          filename: `${cleanTitle}.html`,
          saveAs: true // Show Save As dialog
        }, (downloadId) => {
          if (chrome.runtime.lastError) {
            console.error("Save page download failed:", chrome.runtime.lastError.message);
          }
        });
      }
      break;

    default:
      console.warn("Unknown background action:", request.action);
  }
});

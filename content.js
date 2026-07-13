/**
 * Content Script (content.js)
 * 
 * Runs in the isolated world. Sets up the floating preview UI, manages settings,
 * listens to landmarks from the main world, dispatches actions, and draws toast notifications.
 */

(function () {
  // Prevent duplicate execution
  if (window.__gestureControlLoaded) return;
  window.__gestureControlLoaded = true;

  console.log("Webcam Gesture Control extension injected.");

  // State variables
  let isEnabled = false;
  let sensitivity = 'medium';
  let lastGestureTime = 0;
  let debounceDelay = 1000; // ms between gesture triggers (default 1.0s)
  let isMinimized = false;
  let isCameraOn = false;

  // UI Elements
  let container = null;
  let videoEl = null;
  let canvasEl = null;
  let gestureTextOverlay = null;
  let statusIndicator = null;
  let searchBarEl = null;

  let bootstrapConfirmed = false;

  // Initialize from chrome storage settings
  chrome.storage.sync.get({
    gestureEnabled: true,
    sensitivity: 'medium',
    cooldownDelay: 1000,
    customGestures: []
  }, (items) => {
    isEnabled = items.gestureEnabled;
    sensitivity = items.sensitivity;
    debounceDelay = items.cooldownDelay;
    customTemplates = items.customGestures || [];
    
    if (isEnabled) {
      createPreviewUI();
      startTracking();
    }
  });

  // Listen for storage changes from the popup
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync') {
      if (changes.gestureEnabled !== undefined) {
        isEnabled = changes.gestureEnabled.newValue;
        if (isEnabled) {
          if (!container) {
            createPreviewUI();
          } else {
            container.style.display = 'flex';
          }
          setTimeout(startTracking, 300);
        } else {
          stopTracking();
          if (container) {
            container.style.display = 'none';
          }
        }
      }
      if (changes.sensitivity !== undefined) {
        sensitivity = changes.sensitivity.newValue;
      }
      if (changes.cooldownDelay !== undefined) {
        debounceDelay = changes.cooldownDelay.newValue;
      }
      if (changes.customGestures !== undefined) {
        customTemplates = changes.customGestures.newValue || [];
      }
    }
  });

  // Create floating camera preview UI
  function createPreviewUI() {
    if (document.getElementById('gesture-control-container')) return;

    container = document.createElement('div');
    container.id = 'gesture-control-container';
    container.className = 'gesture-control-theme';
    
    // Frosted glass UI
    container.innerHTML = `
      <div id="gesture-control-header">
        <span class="gesture-title"><span id="gesture-status-dot"></span> Gesture Cam</span>
        <div class="gesture-controls">
          <button id="gesture-minimize-btn" title="Minimize">🗕</button>
        </div>
      </div>
      <div id="gesture-video-wrapper">
        <video id="gesture-control-video" width="160" height="120" autoplay muted playsinline></video>
        <canvas id="gesture-control-canvas" width="160" height="120"></canvas>
        <div id="gesture-status-overlay">Initializing MediaPipe...</div>
      </div>
      <div id="gesture-text-overlay">No Gesture</div>
    `;

    document.body.appendChild(container);

    videoEl = document.getElementById('gesture-control-video');
    canvasEl = document.getElementById('gesture-control-canvas');
    gestureTextOverlay = document.getElementById('gesture-text-overlay');
    statusIndicator = document.getElementById('gesture-status-dot');

    // Drag handle setup
    const header = document.getElementById('gesture-control-header');
    makeDraggable(container, header);

    // Minimize toggle setup
    const minBtn = document.getElementById('gesture-minimize-btn');
    minBtn.addEventListener('click', toggleMinimize);
  }

  // Draggable logic for preview container
  function makeDraggable(el, dragHandle) {
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    
    dragHandle.onmousedown = dragMouseDown;

    function dragMouseDown(e) {
      e.preventDefault();
      // Get initial mouse cursor position
      pos3 = e.clientX;
      pos4 = e.clientY;
      document.onmouseup = closeDragElement;
      document.onmousemove = elementDrag;
    }

    function elementDrag(e) {
      e.preventDefault();
      // Calculate delta movement
      pos1 = pos3 - e.clientX;
      pos2 = pos4 - e.clientY;
      pos3 = e.clientX;
      pos4 = e.clientY;

      // Set element's new position
      let newTop = el.offsetTop - pos2;
      let newLeft = el.offsetLeft - pos1;

      // Boundary check to keep on screen
      const margin = 10;
      newTop = Math.max(margin, Math.min(window.innerHeight - el.offsetHeight - margin, newTop));
      newLeft = Math.max(margin, Math.min(window.innerWidth - el.offsetWidth - margin, newLeft));

      el.style.top = newTop + "px";
      el.style.left = newLeft + "px";
      el.style.bottom = 'auto';
      el.style.right = 'auto';
    }

    function closeDragElement() {
      // Stop moving when mouse button is released
      document.onmouseup = null;
      document.onmousemove = null;
    }
  }

  // Toggle Minimize view
  function toggleMinimize() {
    isMinimized = !isMinimized;
    const wrapper = document.getElementById('gesture-video-wrapper');
    const overlay = document.getElementById('gesture-text-overlay');
    const minBtn = document.getElementById('gesture-minimize-btn');

    if (isMinimized) {
      wrapper.style.display = 'none';
      overlay.style.display = 'none';
      container.classList.add('minimized');
      minBtn.innerText = '🗖';
      minBtn.title = 'Restore';
    } else {
      wrapper.style.display = 'block';
      overlay.style.display = 'block';
      container.classList.remove('minimized');
      minBtn.innerText = '🗕';
      minBtn.title = 'Minimize';
    }
  }

  let isTracking = false;

  // Custom motion gesture recognition state
  let customTemplates = [];
  let isPinching = false;
  let pinchPath = [];

  // Inject gesture_bootstrap.js into webpage's main world
  function injectBootstrapScript() {
    if (document.getElementById('gesture-bootstrap-script')) return;
    const script = document.createElement('script');
    script.id = 'gesture-bootstrap-script';
    script.src = chrome.runtime.getURL('gesture_bootstrap.js');
    (document.head || document.documentElement).appendChild(script);
  }

  // Listener for messages from the main world bootstrap script
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || !msg.type) return;

    switch (msg.type) {
      case 'GESTURE_BOOTSTRAPPED':
        bootstrapConfirmed = true;
        if (isEnabled && isTracking) {
          window.postMessage({ type: 'START_GESTURE_TRACKING' }, '*');
        }
        break;

      case 'GESTURE_TRACKING_STARTED':
        isCameraOn = true;
        updateStatusIndicator(true);
        const statusOverlay = document.getElementById('gesture-status-overlay');
        if (statusOverlay) statusOverlay.style.display = 'none';
        break;

      case 'GESTURE_TRACKING_STOPPED':
        isCameraOn = false;
        updateStatusIndicator(false, 'disabled');
        break;

      case 'GESTURE_TRACKING_ERROR':
        isCameraOn = false;
        const errOverlay = document.getElementById('gesture-status-overlay');
        if (errOverlay) {
          errOverlay.style.display = 'flex';
          if (msg.error === 'PERMISSION_DENIED') {
            errOverlay.innerHTML = 'Camera access denied.<br>Grant permission in popup.';
            updateStatusIndicator(false, 'error');
          } else if (msg.error === 'CSP_BLOCKED') {
            errOverlay.innerHTML = 'Blocked by CSP.<br>Cannot load model.';
            updateStatusIndicator(false, 'csp');
          } else {
            errOverlay.innerHTML = 'Camera error.<br>Please try again.';
            updateStatusIndicator(false, 'error');
          }
        }
        break;

      case 'HANDS_LANDMARKS':
        if (!isEnabled || !isCameraOn) return;

        // Mirror the landmarks horizontally (x = 1 - x) to match mirrored view
        const mirroredLandmarks = (msg.multiHandLandmarks || []).map(hand => {
          return hand.map(pt => ({ x: 1.0 - pt.x, y: pt.y, z: pt.z }));
        });

        // Run detector
        const detection = GestureDetector.detect(mirroredLandmarks, msg.multiHandedness || [], sensitivity);
        
        if (detection.gesture) {
          updateOverlayText(detection.gesture);
          processGestureTrigger(detection.gesture);
        } else {
          updateOverlayText(null);
        }

        // Custom Gesture Recognition Logic
        let isPinchDetected = false;
        let activeIndexTip = null;

        if (msg.multiHandLandmarks && msg.multiHandLandmarks.length > 0) {
          const primaryHand = msg.multiHandLandmarks[0];
          activeIndexTip = primaryHand[8]; // Index finger tip
          isPinchDetected = (detection.gesture === 'pinch');
        }

        if (isPinchDetected && activeIndexTip) {
          if (!isPinching) {
            isPinching = true;
            pinchPath = [];
          }
          if (canvasEl) {
            pinchPath.push({ x: activeIndexTip.x * canvasEl.width, y: activeIndexTip.y * canvasEl.height });
          }
        } else {
          if (isPinching) {
            isPinching = false;
            if (pinchPath.length >= 5) {
              recognizeAndTriggerCustomGesture(pinchPath);
            }
            pinchPath = [];
          }
        }

        // Draw the pinch trail overlay
        if (canvasEl && pinchPath && pinchPath.length > 1) {
          const ctx = canvasEl.getContext('2d');
          if (ctx) {
            ctx.beginPath();
            ctx.moveTo(pinchPath[0].x, pinchPath[0].y);
            for (let i = 1; i < pinchPath.length; i++) {
              ctx.lineTo(pinchPath[i].x, pinchPath[i].y);
            }
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#00f0ff';
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#00f0ff';
            ctx.stroke();
            ctx.shadowBlur = 0; // reset
          }
        }
        break;
    }
  });

  // Start tracking via main world script
  function startTracking() {
    if (isTracking) return;
    isTracking = true;

    if (!container) {
      createPreviewUI();
    } else {
      container.style.display = 'flex';
    }

    const statusOverlay = document.getElementById('gesture-status-overlay');
    if (statusOverlay) {
      statusOverlay.style.display = 'flex';
      statusOverlay.innerText = "Loading Model...";
    }

    if (!bootstrapConfirmed) {
      injectBootstrapScript();
    } else {
      window.postMessage({ type: 'START_GESTURE_TRACKING' }, '*');
    }
  }

  // Stop tracking
  function stopTracking() {
    isTracking = false;
    isCameraOn = false;

    window.postMessage({ type: 'STOP_GESTURE_TRACKING' }, '*');

    updateStatusIndicator(false, 'disabled');
  }

  // Update connection status dot colors
  function updateStatusIndicator(active, type) {
    if (!statusIndicator) return;
    statusIndicator.className = '';
    
    if (active) {
      statusIndicator.classList.add('active'); // Green
    } else {
      if (type === 'error') {
        statusIndicator.classList.add('error'); // Red
      } else if (type === 'csp') {
        statusIndicator.classList.add('csp'); // Orange
      } else {
        statusIndicator.classList.add('inactive'); // Slate grey
      }
    }
  }

  // Display gesture status in overlay
  function updateOverlayText(gesture) {
    if (!gestureTextOverlay) return;

    if (!gesture) {
      gestureTextOverlay.innerText = "No Gesture";
      gestureTextOverlay.style.color = 'rgba(255, 255, 255, 0.7)';
      return;
    }

    const mapping = GESTURE_MAP[gesture];
    if (mapping) {
      gestureTextOverlay.innerText = mapping.name;
      gestureTextOverlay.style.color = '#00f0ff'; // Cyan active glow
    }
  }

  // --- GESTURE TRIGGERS ---

  const GESTURE_MAP = {
    'fist': { name: '✊ Undo', action: 'undo' },
    'open_palm': { name: '✋ Redo', action: 'redo' },
    'pointing_up': { name: '👆 Scroll Up', action: 'scroll_up' },
    'pointing_down': { name: '👇 Scroll Down', action: 'scroll_down' },
    'swipe_left': { name: '👈 Back', action: 'go_back', isBackground: true },
    'swipe_right': { name: '👉 Forward', action: 'go_forward', isBackground: true },
    'swipe_up': { name: '↕️ Scroll Up (Swipe)', action: 'scroll_up' },
    'swipe_down': { name: '↕️ Scroll Down (Swipe)', action: 'scroll_down' },
    'peace_sign': { name: '✌️ Copy', action: 'copy' },
    'three_fingers': { name: '🤟 Paste', action: 'paste' },
    'pinky_thumb_out': { name: '🤙 Cut', action: 'cut' },
    'thumbs_up': { name: '👍 Save Page', action: 'save_page', isBackground: true },
    'thumbs_down': { name: '👎 Close Tab', action: 'close_tab', isBackground: true },
    'pinch': { name: '🤏 Custom Motion', action: 'draw' }, // Handled separately as a unistroke draw trigger
    'four_fingers': { name: '🖐️ New Tab', action: 'new_tab', isBackground: true },
    'crossed_fingers': { name: '🤞 Find on Page', action: 'find_on_page' },
    'ok_sign': { name: '👌 Screenshot', action: 'take_screenshot', isBackground: true },
    'zoom_in': { name: '🔍 Zoom In', action: 'zoom_in', isBackground: true },
    'zoom_out': { name: '🔍 Zoom Out', action: 'zoom_out', isBackground: true },
    'refresh_page': { name: '🔄 Refresh', action: 'refresh_page', isBackground: true }
  };

  function processGestureTrigger(gesture) {
    const mapping = GESTURE_MAP[gesture];
    if (!mapping) return;

    if (mapping.action === 'draw') {
      return; // Drawing action is tracked and recognized separately
    }

    const now = Date.now();
    if (now - lastGestureTime < debounceDelay) return;

    lastGestureTime = now;
    console.log(`%cTriggered Gesture: ${gesture} -> ${mapping.name}`, "color: #00f0ff; font-weight: bold; font-size: 14px;");

    // Persist last triggered gesture in chrome storage for popup sync
    chrome.storage.sync.set({ lastGesture: mapping.name, lastGestureTime: now });

    // Show toast feedback overlay
    showToast(mapping.name);

    if (mapping.isBackground) {
      // Forward background events (zoom, new/close tab, history, screenshots)
      chrome.runtime.sendMessage({ action: mapping.action });
    } else {
      // Handle local DOM-level actions
      executeLocalAction(mapping.action);
    }
  }

  // --- RECOGNITION AND EXECUTION OF CUSTOM MOVEMENT GESTURES ---
  function recognizeAndTriggerCustomGesture(path) {
    if (!customTemplates || customTemplates.length === 0) {
      console.log("No custom templates loaded to match.");
      return;
    }

    const match = GestureDetector.DollarOne.recognize(path, customTemplates);
    console.log("DollarOne Match Result:", match);

    if (match && match.name && match.score > 0.82) {
      const matchedTemplate = customTemplates.find(t => t.name === match.name);
      if (matchedTemplate) {
        const actionCode = matchedTemplate.action;
        const now = Date.now();
        if (now - lastGestureTime < debounceDelay) return;
        lastGestureTime = now;

        const displayName = `✨ Custom: ${matchedTemplate.name}`;
        console.log(`%cTriggered Custom Gesture: ${matchedTemplate.name} (${match.score.toFixed(2)}) -> ${actionCode}`, "color: #00f0ff; font-weight: bold; font-size: 14px;");

        // Persist last triggered gesture in chrome storage for popup sync
        chrome.storage.sync.set({ lastGesture: displayName, lastGestureTime: now });

        // Show toast feedback overlay
        showToast(displayName);

        const backgroundActions = ['go_back', 'go_forward', 'save_page', 'close_tab', 'new_tab', 'take_screenshot', 'zoom_in', 'zoom_out', 'refresh_page'];
        if (backgroundActions.includes(actionCode)) {
          chrome.runtime.sendMessage({ action: actionCode });
        } else {
          executeLocalAction(actionCode);
        }
      }
    } else {
      console.log("No custom gesture match found (best score:", match ? match.score.toFixed(2) : 0, ")");
    }
  }

  // Dispatch custom keyboard events to active fields as a fallback
  function dispatchKeyShortcut(key, ctrl = true, shift = false) {
    const activeEl = document.activeElement || document.body;
    
    // Dispatch Keydown
    const downEvent = new KeyboardEvent('keydown', {
      key: key,
      code: `Key${key.toUpperCase()}`,
      ctrlKey: ctrl,
      metaKey: ctrl,
      shiftKey: shift,
      bubbles: true,
      cancelable: true
    });
    activeEl.dispatchEvent(downEvent);

    // Dispatch Keypress
    const pressEvent = new KeyboardEvent('keypress', {
      key: key,
      code: `Key${key.toUpperCase()}`,
      ctrlKey: ctrl,
      metaKey: ctrl,
      shiftKey: shift,
      bubbles: true,
      cancelable: true
    });
    activeEl.dispatchEvent(pressEvent);

    // Dispatch Keyup
    const upEvent = new KeyboardEvent('keyup', {
      key: key,
      code: `Key${key.toUpperCase()}`,
      ctrlKey: ctrl,
      metaKey: ctrl,
      shiftKey: shift,
      bubbles: true,
      cancelable: true
    });
    activeEl.dispatchEvent(upEvent);
  }

  // Executes browser viewport/page DOM modifications
  function executeLocalAction(action) {
    switch (action) {
      case 'undo':
        dispatchKeyShortcut('z');
        try { document.execCommand('undo'); } catch (e) {}
        break;

      case 'redo':
        dispatchKeyShortcut('y');
        try { document.execCommand('redo'); } catch (e) {}
        break;

      case 'scroll_up':
        window.scrollBy({
          top: -window.innerHeight * 0.4,
          behavior: 'smooth'
        });
        break;

      case 'scroll_down':
        window.scrollBy({
          top: window.innerHeight * 0.4,
          behavior: 'smooth'
        });
        break;

      case 'copy':
        const selText = window.getSelection().toString();
        if (selText) {
          navigator.clipboard.writeText(selText)
            .then(() => console.log("Text copied to clipboard."))
            .catch(err => console.error("Clipboard write blocked:", err));
        } else {
          showToast("✌️ Copy: Select text first!");
        }
        break;

      case 'paste':
        navigator.clipboard.readText()
          .then(clipText => {
            const activeEl = document.activeElement;
            if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)) {
              // Standard inputs
              if (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') {
                const start = activeEl.selectionStart;
                const end = activeEl.selectionEnd;
                activeEl.value = activeEl.value.substring(0, start) + clipText + activeEl.value.substring(end);
                activeEl.selectionStart = activeEl.selectionEnd = start + clipText.length;
              } else {
                // Content editable elements
                const selection = window.getSelection();
                if (selection.rangeCount) {
                  selection.deleteFromDocument();
                  selection.getRangeAt(0).insertNode(document.createTextNode(clipText));
                }
              }
            } else {
              showToast("🤟 Paste: Focus a input field first!");
            }
          })
          .catch(err => {
            console.warn("Clipboard read blocked:", err);
            // Fallback key event
            dispatchKeyShortcut('v');
          });
        break;

      case 'cut':
        const selectionText = window.getSelection().toString();
        if (selectionText) {
          navigator.clipboard.writeText(selectionText)
            .then(() => {
              const activeEl = document.activeElement;
              if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
                const start = activeEl.selectionStart;
                const end = activeEl.selectionEnd;
                activeEl.value = activeEl.value.substring(0, start) + activeEl.value.substring(end);
                activeEl.selectionStart = activeEl.selectionEnd = start;
              } else {
                try { document.execCommand('delete'); } catch(e) {}
              }
            })
            .catch(err => console.error("Cut write blocked:", err));
        } else {
          showToast("🤙 Cut: Select text first!");
        }
        break;

      case 'select_all':
        const activeInput = document.activeElement;
        if (activeInput && (activeInput.tagName === 'INPUT' || activeInput.tagName === 'TEXTAREA')) {
          activeInput.select();
        } else {
          const range = document.createRange();
          range.selectNodeContents(document.body);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
        break;

      case 'find_on_page':
        toggleCustomSearchBar();
        break;
    }
  }

  // --- FLOATING TOAST NOTIFICATION ---

  function showToast(message) {
    // Remove existing toast
    const oldToast = document.getElementById('gesture-toast');
    if (oldToast) oldToast.remove();

    const toast = document.createElement('div');
    toast.id = 'gesture-toast';
    toast.innerHTML = `<span class="gesture-toast-glow"></span><span class="gesture-toast-text">${message}</span>`;
    document.body.appendChild(toast);

    // Fade out and remove after 2 seconds
    setTimeout(() => {
      toast.classList.add('fade-out');
      setTimeout(() => toast.remove(), 400);
    }, 1800);
  }

  // --- CUSTOM SEARCH BAR (FIND ON PAGE) ---

  function toggleCustomSearchBar() {
    searchBarEl = document.getElementById('gesture-search-bar');
    
    if (searchBarEl) {
      searchBarEl.classList.add('search-exit');
      setTimeout(() => {
        searchBarEl.remove();
        searchBarEl = null;
      }, 300);
      return;
    }

    searchBarEl = document.createElement('div');
    searchBarEl.id = 'gesture-search-bar';
    searchBarEl.innerHTML = `
      <input type="text" id="gesture-search-input" placeholder="Find on page..." autocomplete="off">
      <div class="search-actions">
        <button id="gesture-search-prev" title="Find Previous">▲</button>
        <button id="gesture-search-next" title="Find Next">▼</button>
        <button id="gesture-search-close" title="Close">✕</button>
      </div>
    `;

    document.body.appendChild(searchBarEl);

    const input = document.getElementById('gesture-search-input');
    const prevBtn = document.getElementById('gesture-search-prev');
    const nextBtn = document.getElementById('gesture-search-next');
    const closeBtn = document.getElementById('gesture-search-close');

    input.focus();

    // Key event listener
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        window.find(input.value, false, e.shiftKey, true, false, true, false);
      } else if (e.key === 'Escape') {
        toggleCustomSearchBar();
      }
    });

    input.addEventListener('input', () => {
      if (input.value) {
        // Reset selection and find first occurrence
        window.find(input.value, false, false, true, false, true, false);
      }
    });

    prevBtn.addEventListener('click', () => {
      if (input.value) {
        window.find(input.value, false, true, true, false, true, false);
      }
    });

    nextBtn.addEventListener('click', () => {
      if (input.value) {
        window.find(input.value, false, false, true, false, true, false);
      }
    });

    closeBtn.addEventListener('click', toggleCustomSearchBar);
  }

})();

/**
 * Webcam Calibration Playground (webcam_setup.js)
 * 
 * Requests camera access, boots MediaPipe Hands locally, renders the neon tracking
 * skeleton, and updates the checklist playground as gestures are successfully verified.
 */

document.addEventListener('DOMContentLoaded', () => {
  const debugOutput = document.getElementById('debug-log-output');
  function logDebug(msg, isError = false) {
    console.log(msg);
    if (debugOutput) {
      if (debugOutput.innerText === 'Waiting for camera access...') {
        debugOutput.innerText = '';
      }
      const p = document.createElement('div');
      p.style.color = isError ? '#ff4444' : '#33ff33';
      p.style.marginBottom = '4px';
      p.innerText = `[${new Date().toLocaleTimeString()}] ${msg}`;
      debugOutput.appendChild(p);
      debugOutput.scrollTop = debugOutput.scrollHeight;
    }
  }

  window.addEventListener('error', (e) => {
    logDebug(`Error: ${e.message} at ${e.filename}:${e.lineno}`, true);
  });
  window.addEventListener('unhandledrejection', (e) => {
    logDebug(`Unhandled Rejection: ${e.reason}`, true);
  });

  logDebug("Page loaded. Initializing variables...");

  const requestBtn = document.getElementById('request-btn');
  const closeBtn = document.getElementById('close-btn');
  const setupSteps = document.getElementById('setup-steps');
  const previewBox = document.getElementById('test-preview-box');
  
  const video = document.getElementById('test-video');
  const canvas = document.getElementById('test-canvas');
  const ctx = canvas.getContext('2d');
  
  const successAlert = document.getElementById('success-alert');
  const errorAlert = document.getElementById('error-alert');
  
  const liveStateBadge = document.getElementById('live-state-badge');
  const currentGestureIndicator = document.getElementById('current-gesture-indicator');

  let activeStream = null;
  let handsInstance = null;
  let animationFrameId = null;
  let isTracking = false;

  let isRecordingGesture = false;
  let isPinching = false;
  let recordedPath = [];
  let savedCustomGestures = [];

  // Counter maps to track hits per gesture
  const gestureHits = {};
  const allGestureIds = [
    'fist', 'open_palm', 'pointing_up', 'pointing_down', 'swipe_left', 'swipe_right',
    'peace_sign', 'three_fingers', 'pinky_thumb_out', 'thumbs_up', 'thumbs_down',
    'pinch', 'four_fingers', 'crossed_fingers', 'ok_sign', 'zoom_in', 'zoom_out', 'refresh_page'
  ];
  
  allGestureIds.forEach(id => {
    gestureHits[id] = 0;
  });

  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4], // Thumb
    [0, 5], [5, 6], [6, 7], [7, 8], // Index
    [9, 10], [10, 11], [11, 12],    // Middle
    [13, 14], [14, 15], [15, 16],   // Ring
    [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
    [5, 9], [9, 13], [13, 17] // Knuckles
  ];

  // Helper: Load script from CDN
  function loadCDNScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = (err) => reject(err);
      document.head.appendChild(script);
    });
  }

  // Draw hand outline on canvas overlay
  function drawSkeleton(multiHandLandmarks) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw custom gesture path if we have one
    if (recordedPath && recordedPath.length > 1) {
      ctx.beginPath();
      ctx.moveTo(recordedPath[0].x, recordedPath[0].y);
      for (let i = 1; i < recordedPath.length; i++) {
        ctx.lineTo(recordedPath[i].x, recordedPath[i].y);
      }
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#00f0ff';
      ctx.shadowBlur = 12;
      ctx.shadowColor = '#00f0ff';
      ctx.stroke();
      ctx.shadowBlur = 0; // reset
    }

    if (!multiHandLandmarks) return;

    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.8)'; // Purple connections
    ctx.shadowBlur = 4;
    ctx.shadowColor = 'rgba(168, 85, 247, 0.5)';

    for (const hand of multiHandLandmarks) {
      // Draw lines
      for (const conn of HAND_CONNECTIONS) {
        const p1 = hand[conn[0]];
        const p2 = hand[conn[1]];
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.x * canvas.width, p1.y * canvas.height);
          ctx.lineTo(p2.x * canvas.width, p2.y * canvas.height);
          ctx.stroke();
        }
      }

      // Draw dots
      ctx.shadowBlur = 6;
      ctx.shadowColor = 'rgba(0, 240, 255, 0.8)'; // Cyan glow
      
      for (let i = 0; i < hand.length; i++) {
        const p = hand[i];
        ctx.beginPath();
        ctx.arc(p.x * canvas.width, p.y * canvas.height, i === 4 || i === 8 || i === 12 || i === 16 || i === 20 ? 5 : 3.5, 0, 2 * Math.PI);
        ctx.fillStyle = (i === 4 || i === 8 || i === 12 || i === 16 || i === 20) ? '#00f0ff' : '#a855f7';
        ctx.fill();
      }
    }
    ctx.shadowBlur = 0; // reset
  }

  // Active gesture highlights in playground
  let lastHighlightedId = null;

  function updatePlaygroundUI(detectedGesture) {
    if (!detectedGesture) {
      currentGestureIndicator.innerText = "No Gesture";
      currentGestureIndicator.style.background = 'rgba(255, 255, 255, 0.05)';
      currentGestureIndicator.style.color = 'var(--text-muted)';
      currentGestureIndicator.style.borderColor = 'var(--card-border)';
      
      if (lastHighlightedId) {
        const el = document.getElementById(`g-${lastHighlightedId}`);
        if (el) el.classList.remove('detected');
        lastHighlightedId = null;
      }
      return;
    }

    currentGestureIndicator.innerText = `Detected: ${detectedGesture.toUpperCase().replace('_', ' ')}`;
    currentGestureIndicator.style.background = 'rgba(16, 185, 129, 0.15)';
    currentGestureIndicator.style.color = 'var(--success)';
    currentGestureIndicator.style.borderColor = 'rgba(16, 185, 129, 0.3)';

    // Update hits count (debounce locally so it doesn't count 30 times a second)
    if (detectedGesture !== lastHighlightedId) {
      // Remove old highlight
      if (lastHighlightedId) {
        const el = document.getElementById(`g-${lastHighlightedId}`);
        if (el) el.classList.remove('detected');
      }

      // Highlight new card
      const cardEl = document.getElementById(`g-${detectedGesture}`);
      if (cardEl) {
        cardEl.classList.add('detected');
        
        // Increment hits counter
        gestureHits[detectedGesture]++;
        const counterEl = document.getElementById(`c-${detectedGesture}`);
        if (counterEl) {
          counterEl.innerText = `${gestureHits[detectedGesture]} hits`;
        }
      }

      lastHighlightedId = detectedGesture;
    }
  }

  let frameCount = 0;
  let lastFpsTime = Date.now();
  let lastHandLogTime = 0;

  // Frame processing loop
  async function detectLoop() {
    if (!isTracking) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      frameCount++;
      const now = Date.now();
      if (now - lastFpsTime >= 3000) {
        const fps = (frameCount / ((now - lastFpsTime) / 1000)).toFixed(1);
        logDebug(`Processing frames at ${fps} FPS. Video dimensions: ${video.videoWidth}x${video.videoHeight}`);
        frameCount = 0;
        lastFpsTime = now;
      }
      try {
        await handsInstance.send({ image: video });
      } catch (err) {
        logDebug("Frame process error: " + err.message, true);
      }
    } else {
      const now = Date.now();
      if (now - lastFpsTime >= 3000) {
        logDebug(`Waiting for video data... readyState: ${video.readyState}`);
        lastFpsTime = now;
      }
    }

    animationFrameId = requestAnimationFrame(detectLoop);
  }

  // Main tracking startup
  async function startCalibrator() {
    logDebug("Starting calibrator...");
    liveStateBadge.innerText = "LOADING MODEL...";
    liveStateBadge.style.background = "rgba(168, 85, 247, 0.8)";

    try {
      // Load MediaPipe Hands locally
      if (!window.Hands) {
        logDebug("Loading MediaPipe Hands script locally...");
        await loadCDNScript(chrome.runtime.getURL('mediapipe/hands.js'));
        logDebug("MediaPipe Hands script loaded successfully.");
      }

      if (!handsInstance) {
        logDebug("Creating Hands instance...");
        handsInstance = new Hands({
          locateFile: (file) => {
            const url = chrome.runtime.getURL(`mediapipe/${file}`);
            logDebug(`Loading local model asset: ${file}`);
            return url;
          }
        });

        logDebug("Configuring Hands options...");
        handsInstance.setOptions({
          maxNumHands: 2,
          modelComplexity: 1,
          minDetectionConfidence: 0.70,
          minTrackingConfidence: 0.70
        });

        handsInstance.onResults((results) => {
          if (!isTracking) return;

          const handsCount = results.multiHandLandmarks ? results.multiHandLandmarks.length : 0;
          if (handsCount > 0) {
            const now = Date.now();
            if (now - lastHandLogTime > 4000) {
              logDebug(`Model processed: detected ${handsCount} hand(s).`);
              lastHandLogTime = now;
            }
          }

          // Draw neon skeleton on canvas overlay
          drawSkeleton(results.multiHandLandmarks);

          // Detect logic (mirroring coordinates horizontally first)
          const mirroredLandmarks = (results.multiHandLandmarks || []).map(hand => {
            return hand.map(pt => ({ x: 1.0 - pt.x, y: pt.y, z: pt.z }));
          });

          const detection = GestureDetector.detect(mirroredLandmarks, results.multiHandedness || [], 'medium');
          updatePlaygroundUI(detection.gesture);

          // Handle Custom Gesture Recording
          if (isRecordingGesture && results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            const isPinchDetected = (detection.gesture === 'pinch');
            const hand = results.multiHandLandmarks[0];
            const indexTip = hand[8]; // Index finger tip

            if (isPinchDetected) {
              if (!isPinching) {
                isPinching = true;
                recordedPath = [];
                updateBuilderStatus("Drawing... Release pinch when finished.", "drawing");
              }
              recordedPath.push({ x: indexTip.x * canvas.width, y: indexTip.y * canvas.height });
            } else {
              if (isPinching) {
                isPinching = false;
                if (recordedPath.length > 5) {
                  isRecordingGesture = false;
                  updateBuilderStatus("Gesture Captured! Enter name and action below.", "captured");
                  document.getElementById('builder-form').style.display = 'flex';
                  document.getElementById('record-custom-btn').style.display = 'none';
                } else {
                  updateBuilderStatus("Drawing too short. Click Start Recording and try again.", "ready");
                  recordedPath = [];
                }
              }
            }
          }
        });
        logDebug("Hands callbacks configured.");
      }

      // Start webcam getUserMedia
      logDebug("Requesting camera stream...");
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: false, 
        video: { width: 320, height: 240, frameRate: { ideal: 30 } } 
      });

      logDebug("Camera access granted. Attaching stream...");
      activeStream = stream;
      video.srcObject = stream;
      video.play();

      isTracking = true;
      liveStateBadge.innerText = "CALIBRATION READY";
      liveStateBadge.style.background = "rgba(16, 185, 129, 0.8)";
      
      // Keep premium logo icon intact
      document.getElementById('panel-desc').innerText = "Model loaded successfully. Lift your hand and test each gesture listed in the playground grid below.";
      
      setupSteps.style.display = 'none';
      requestBtn.style.display = 'none';
      previewBox.style.display = 'block';
      closeBtn.style.display = 'block';
      successAlert.style.display = 'block';

      logDebug("Initialization complete! Starting frame detection loop.");
      // Start loop
      detectLoop();

    } catch (err) {
      logDebug("Error during setup: " + err.message, true);
      console.error("Camera Setup or MediaPipe load error:", err);
      errorAlert.style.display = 'block';
      successAlert.style.display = 'none';
      liveStateBadge.innerText = "MODEL ERROR";
      liveStateBadge.style.background = "rgba(239, 68, 68, 0.8)";
    }
  }

  // Bind allow camera trigger
  requestBtn.addEventListener('click', startCalibrator);

  // Bind close setup trigger
  closeBtn.addEventListener('click', () => {
    isTracking = false;
    
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }

    if (activeStream) {
      activeStream.getTracks().forEach(track => track.stop());
      activeStream = null;
    }

    if (chrome && chrome.tabs && chrome.tabs.getCurrent) {
      chrome.tabs.getCurrent((tab) => {
        if (tab) {
          chrome.tabs.remove(tab.id);
        } else {
          window.close();
        }
      });
    } else {
      window.close();
    }
  });

  // --- CUSTOM MOTION GESTURE BUILDER ---
  function updateBuilderStatus(text, state) {
    const el = document.getElementById('builder-status');
    if (!el) return;
    el.innerText = `Status: ${text}`;
    el.className = 'gesture-builder-status';
    if (state) {
      el.classList.add(state);
    }
  }

  const tabStatic = document.getElementById('tab-static');
  const tabCustom = document.getElementById('tab-custom');
  const staticHeader = document.getElementById('static-header');
  const staticPanel = document.getElementById('static-panel');
  const customPanel = document.getElementById('custom-panel');

  if (tabStatic && tabCustom && staticHeader && staticPanel && customPanel) {
    tabStatic.addEventListener('click', () => {
      tabStatic.classList.add('active');
      tabCustom.classList.remove('active');
      staticHeader.style.display = 'flex';
      staticPanel.style.display = 'grid';
      customPanel.style.display = 'none';
    });

    tabCustom.addEventListener('click', () => {
      tabCustom.classList.add('active');
      tabStatic.classList.remove('active');
      staticHeader.style.display = 'none';
      staticPanel.style.display = 'none';
      customPanel.style.display = 'flex';
    });
  }

  const recordBtn = document.getElementById('record-custom-btn');
  const saveBtn = document.getElementById('save-custom-btn');
  const customNameInput = document.getElementById('custom-gesture-name');
  const customActionSelect = document.getElementById('custom-gesture-action');
  const savedList = document.getElementById('saved-gestures-list');

  if (recordBtn) {
    recordBtn.addEventListener('click', () => {
      isRecordingGesture = true;
      isPinching = false;
      recordedPath = [];
      document.getElementById('builder-form').style.display = 'none';
      updateBuilderStatus("Pinch index & thumb, then draw your shape in the air!", "drawing");
    });
  }

  function loadCustomGestures() {
    chrome.storage.sync.get({ customGestures: [] }, (items) => {
      savedCustomGestures = items.customGestures || [];
      renderSavedGestures();
    });
  }

  function renderSavedGestures() {
    if (!savedList) return;
    savedList.innerHTML = '';
    if (savedCustomGestures.length === 0) {
      savedList.innerHTML = `<div style="font-size: 11px; color: var(--text-muted); padding: 10px; text-align: center; border: 1px dashed var(--card-border); border-radius: 8px;">No custom gestures saved yet.</div>`;
      return;
    }

    savedCustomGestures.forEach((g, idx) => {
      const item = document.createElement('div');
      item.className = 'saved-gesture-item';
      item.innerHTML = `
        <div class="saved-gesture-info" style="display: flex; flex-direction: column; gap: 2px; text-align: left;">
          <span class="saved-gesture-name" style="font-size: 12px; font-weight: 700; color: #fff;">${g.name}</span>
          <span class="saved-gesture-action" style="font-size: 10px; color: var(--text-muted);">Action: ${g.action.replace('_', ' ').toUpperCase()}</span>
        </div>
        <button class="btn-danger delete-gesture-btn" data-idx="${idx}" style="padding: 4px 8px; font-size: 10px; border-radius: 4px;">Delete</button>
      `;
      savedList.appendChild(item);
    });

    // Bind delete triggers
    document.querySelectorAll('.delete-gesture-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = parseInt(e.target.getAttribute('data-idx'));
        deleteCustomGesture(idx);
      });
    });
  }

  function deleteCustomGesture(idx) {
    savedCustomGestures.splice(idx, 1);
    chrome.storage.sync.set({ customGestures: savedCustomGestures }, () => {
      renderSavedGestures();
      logDebug("Custom gesture deleted.");
    });
  }

  if (saveBtn && customNameInput && customActionSelect) {
    saveBtn.addEventListener('click', () => {
      const name = customNameInput.value.trim();
      const action = customActionSelect.value;

      if (!name) {
        alert("Please enter a name for your custom gesture.");
        return;
      }

      if (recordedPath.length < 5) {
        alert("Please record a valid gesture path first.");
        return;
      }

      const normalizedPoints = GestureDetector.DollarOne.preprocess(recordedPath);
      
      const newGesture = {
        name: name,
        action: action,
        points: normalizedPoints
      };

      savedCustomGestures.push(newGesture);
      chrome.storage.sync.set({ customGestures: savedCustomGestures }, () => {
        loadCustomGestures();
        
        customNameInput.value = '';
        recordedPath = [];
        document.getElementById('builder-form').style.display = 'none';
        recordBtn.style.display = 'inline-block';
        updateBuilderStatus("Ready to Record", "ready");
        logDebug(`Custom gesture "${name}" saved successfully!`);
      });
    });
  }

  loadCustomGestures();
});

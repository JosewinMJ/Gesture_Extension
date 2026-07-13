/**
 * Popup Logic (popup.js)
 * 
 * Manages configuration storage, slider indicators, webcam permission queries,
 * and live-syncing the last detected gesture status.
 */

document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const toggleCheckbox = document.getElementById('gesture-enable-toggle');
  const sensitivitySlider = document.getElementById('sensitivity-slider');
  const labelLow = document.getElementById('label-low');
  const labelMed = document.getElementById('label-med');
  const labelHigh = document.getElementById('label-high');

  const cooldownSlider = document.getElementById('cooldown-slider');
  const labelCooldown = document.getElementById('label-cooldown');
  
  const lastEmoji = document.getElementById('last-gesture-emoji');
  const lastName = document.getElementById('last-gesture-name');
  const lastTime = document.getElementById('last-gesture-time');
  
  const permissionStatus = document.getElementById('permission-status');
  const grantBtn = document.getElementById('grant-permission-btn');
  
  const headerDot = document.getElementById('header-status-dot');
  const headerText = document.getElementById('header-status-text');

  const sensitivityMap = {
    '1': 'low',
    '2': 'medium',
    '3': 'high'
  };

  const reverseSensitivityMap = {
    'low': 1,
    'medium': 2,
    'high': 3
  };

  // 1. Load initial settings
  chrome.storage.sync.get({
    gestureEnabled: true,
    sensitivity: 'medium',
    cooldownDelay: 1000,
    lastGesture: '',
    lastGestureTime: 0
  }, (items) => {
    toggleCheckbox.checked = items.gestureEnabled;
    updateHeaderStatus(items.gestureEnabled);

    const sliderValue = reverseSensitivityMap[items.sensitivity] || 2;
    sensitivitySlider.value = sliderValue;
    updateSliderLabels(sliderValue);

    cooldownSlider.value = items.cooldownDelay;
    updateCooldownLabel(items.cooldownDelay);

    updateLastGestureUI(items.lastGesture, items.lastGestureTime);
  });

  // 2. Save enable/disable switch
  toggleCheckbox.addEventListener('change', () => {
    const isEnabled = toggleCheckbox.checked;
    chrome.storage.sync.set({ gestureEnabled: isEnabled }, () => {
      updateHeaderStatus(isEnabled);
    });
  });

  // 3. Save sensitivity slider
  sensitivitySlider.addEventListener('input', () => {
    const val = sensitivitySlider.value;
    updateSliderLabels(val);
    const sensitivityName = sensitivityMap[val];
    chrome.storage.sync.set({ sensitivity: sensitivityName });
  });

  // 3b. Save cooldown slider
  cooldownSlider.addEventListener('input', () => {
    const val = parseInt(cooldownSlider.value);
    updateCooldownLabel(val);
    chrome.storage.sync.set({ cooldownDelay: val });
  });

  function updateCooldownLabel(val) {
    if (labelCooldown) {
      labelCooldown.innerText = `${(val / 1000).toFixed(1)}s`;
    }
  }

  // 4. Check Camera Permissions
  checkCameraPermission();

  // 5. Setup Grant Permission redirect
  grantBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('webcam_setup.html') });
  });

  // 6. Listen for real-time gesture updates from content script
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'sync') {
      if (changes.lastGesture) {
        const gesture = changes.lastGesture.newValue;
        const time = changes.lastGestureTime ? changes.lastGestureTime.newValue : Date.now();
        updateLastGestureUI(gesture, time);
      }
      if (changes.gestureEnabled) {
        const enabled = changes.gestureEnabled.newValue;
        toggleCheckbox.checked = enabled;
        updateHeaderStatus(enabled);
      }
      if (changes.cooldownDelay) {
        const val = changes.cooldownDelay.newValue;
        cooldownSlider.value = val;
        updateCooldownLabel(val);
      }
    }
  });

  // Helper: Update Header status indicator
  function updateHeaderStatus(enabled) {
    if (enabled) {
      headerDot.className = 'status-dot active';
      headerText.innerText = 'Active';
      headerText.style.color = 'var(--success)';
    } else {
      headerDot.className = 'status-dot';
      headerText.innerText = 'Inactive';
      headerText.style.color = 'var(--text-muted)';
    }
  }

  // Helper: Update range slider labels
  function updateSliderLabels(val) {
    labelLow.classList.remove('selected');
    labelMed.classList.remove('selected');
    labelHigh.classList.remove('selected');

    if (val == 1) labelLow.classList.add('selected');
    else if (val == 2) labelMed.classList.add('selected');
    else if (val == 3) labelHigh.classList.add('selected');
  }

  // Helper: Update the displayed last gesture
  function updateLastGestureUI(gesture, timestamp) {
    if (!gesture) {
      lastEmoji.innerText = '💤';
      lastName.innerText = 'No Gestures Yet';
      lastTime.innerText = 'Perform a gesture to start';
      return;
    }

    // Extract emoji and name
    const spaceIndex = gesture.indexOf(' ');
    if (spaceIndex !== -1) {
      const emoji = gesture.substring(0, spaceIndex);
      const name = gesture.substring(spaceIndex + 1);
      lastEmoji.innerText = emoji;
      lastName.innerText = name;
    } else {
      lastEmoji.innerText = '👉';
      lastName.innerText = gesture;
    }

    // Format time
    if (timestamp) {
      const date = new Date(timestamp);
      const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      lastTime.innerText = `Detected at ${timeStr}`;
    } else {
      lastTime.innerText = 'Detected just now';
    }
  }

  // Helper: Query browser for camera permission
  function checkCameraPermission() {
    if (!navigator.permissions || !navigator.permissions.query) {
      permissionStatus.innerText = 'Unknown';
      permissionStatus.className = 'status-text';
      return;
    }

    // Query permissions state
    navigator.permissions.query({ name: 'camera' }).then((result) => {
      handlePermissionState(result.state);
      
      // Update when user changes browser settings
      result.onchange = () => {
        handlePermissionState(result.state);
      };
    }).catch(err => {
      console.warn("Permissions query error, falling back to enumerateDevices:", err);
      // Fallback check
      navigator.mediaDevices.enumerateDevices().then(devices => {
        const hasCam = devices.some(d => d.kind === 'videoinput');
        const hasLabel = devices.some(d => d.kind === 'videoinput' && d.label);
        if (hasLabel) {
          handlePermissionState('granted');
        } else if (hasCam) {
          handlePermissionState('prompt');
        } else {
          handlePermissionState('denied');
        }
      });
    });
  }

  function handlePermissionState(state) {
    const card = document.getElementById('camera-permission-card');
    const helpText = document.getElementById('permission-help-text');
    
    permissionStatus.className = 'status-text';
    permissionStatus.style.color = ''; // Reset custom color
    
    if (card) {
      card.classList.remove('granted-state', 'denied-state');
    }
    
    if (state === 'granted') {
      permissionStatus.innerText = 'CONNECTED';
      permissionStatus.classList.add('granted');
      if (card) card.classList.add('granted-state');
      if (helpText) helpText.innerText = 'Camera is connected and tracking gestures.';
      grantBtn.style.display = 'none';
    } else if (state === 'prompt') {
      permissionStatus.innerText = 'REQUIRED';
      permissionStatus.classList.add('denied');
      permissionStatus.style.color = '#f59e0b'; // Amber
      if (card) card.classList.add('denied-state');
      if (helpText) helpText.innerText = 'Please click below to authorize camera access.';
      grantBtn.style.display = 'inline-block';
      grantBtn.innerText = 'Enable Camera Access';
    } else {
      permissionStatus.innerText = 'BLOCKED';
      permissionStatus.classList.add('denied');
      if (card) card.classList.add('denied-state');
      if (helpText) helpText.innerText = 'Camera blocked. Please configure permission in browser settings.';
      grantBtn.style.display = 'inline-block';
      grantBtn.innerText = 'Configure Camera Settings';
    }
  }
});

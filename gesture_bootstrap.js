/**
 * Gesture Bootstrap Script (gesture_bootstrap.js)
 * 
 * Injected into the page's MAIN world to load MediaPipe from CDN,
 * interface with the camera, run the hand tracking model, and draw 
 * real-time feedback on the canvas. Relays landmarks back to the content script.
 */

(function () {
  // Prevent duplicate runs
  if (window.__gestureControlBootstrapped) return;
  window.__gestureControlBootstrapped = true;

  // Find extension base URL from injected script element
  const scriptUrl = document.currentScript ? document.currentScript.src : '';
  const extensionBaseUrl = scriptUrl.substring(0, scriptUrl.lastIndexOf('/') + 1);

  console.log("Gesture Control bootstrap script loaded in main world. Base URL:", extensionBaseUrl);

  let handsInstance = null;
  let activeStream = null;
  let animationFrameId = null;
  let isTracking = false;

  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4], // Thumb
    [0, 5], [5, 6], [6, 7], [7, 8], // Index
    [9, 10], [10, 11], [11, 12],    // Middle
    [13, 14], [14, 15], [15, 16],   // Ring
    [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
    [5, 9], [9, 13], [13, 17] // Knuckles
  ];

  // Helper: Dynamically load CDN script
  function loadCDNScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = (err) => {
        console.error("Failed to load script:", src, err);
        reject(new Error(`Blocked or failed to load: ${src}`));
      };
      document.head.appendChild(script);
    });
  }

  // Load MediaPipe libraries locally from extension resources
  async function initMediaPipe() {
    if (window.Hands) return;

    try {
      console.log("Loading MediaPipe Hands locally...");
      const handsJsUrl = extensionBaseUrl ? `${extensionBaseUrl}mediapipe/hands.js` : 'mediapipe/hands.js';
      await loadCDNScript(handsJsUrl);
      console.log("MediaPipe Hands script loaded successfully.");
    } catch (error) {
      window.postMessage({ type: 'GESTURE_TRACKING_ERROR', error: 'CSP_BLOCKED', details: error.message }, '*');
      throw error;
    }
  }

  // Draw landmarks onto canvas overlay
  function drawHandLandmarks(ctx, multiHandLandmarks) {
    if (!ctx) return;
    const width = ctx.canvas.width;
    const height = ctx.canvas.height;
    ctx.clearRect(0, 0, width, height);

    if (!multiHandLandmarks) return;

    // Draw connection lines
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(128, 90, 213, 0.8)'; // Neon Purple
    ctx.shadowBlur = 4;
    ctx.shadowColor = 'rgba(128, 90, 213, 0.5)';

    for (const landmarks of multiHandLandmarks) {
      for (const conn of HAND_CONNECTIONS) {
        const p1 = landmarks[conn[0]];
        const p2 = landmarks[conn[1]];
        if (p1 && p2) {
          ctx.beginPath();
          ctx.moveTo(p1.x * width, p1.y * height);
          ctx.lineTo(p2.x * width, p2.y * height);
          ctx.stroke();
        }
      }

      // Draw landmark joints
      ctx.shadowBlur = 6;
      ctx.shadowColor = 'rgba(0, 240, 255, 0.8)'; // Cyan glow
      
      for (let i = 0; i < landmarks.length; i++) {
        const p = landmarks[i];
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, i === 4 || i === 8 || i === 12 || i === 16 || i === 20 ? 5 : 3.5, 0, 2 * Math.PI);
        // Highlight finger tips in cyan, others in purple/blue
        ctx.fillStyle = (i === 4 || i === 8 || i === 12 || i === 16 || i === 20) ? '#00f0ff' : '#a855f7';
        ctx.fill();
      }
    }
    // Reset shadow
    ctx.shadowBlur = 0;
  }

  // Process frames from video and send to MediaPipe Hands
  async function processVideoFrame(video, canvas, ctx) {
    if (!isTracking) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      try {
        await handsInstance.send({ image: video });
      } catch (err) {
        console.error("Error sending frame to MediaPipe:", err);
      }
    }

    animationFrameId = requestAnimationFrame(() => processVideoFrame(video, canvas, ctx));
  }

  // Start hand tracking
  async function startTracking() {
    if (isTracking) return;

    const video = document.getElementById('gesture-control-video');
    const canvas = document.getElementById('gesture-control-canvas');
    if (!video || !canvas) {
      console.warn("Required DOM elements not found. Postponing camera start.");
      return;
    }

    const ctx = canvas.getContext('2d');

    try {
      await initMediaPipe();

      if (!handsInstance) {
        handsInstance = new Hands({
          locateFile: (file) => extensionBaseUrl ? `${extensionBaseUrl}mediapipe/${file}` : `mediapipe/${file}`
        });

        handsInstance.setOptions({
          maxNumHands: 2,
          modelComplexity: 1,
          minDetectionConfidence: 0.70,
          minTrackingConfidence: 0.70
        });

        handsInstance.onResults((results) => {
          if (!isTracking) return;

          // Draw skeleton on canvas
          drawHandLandmarks(ctx, results.multiHandLandmarks);

          // Prepare data to send to the content script
          const messageData = {
            type: 'HANDS_LANDMARKS',
            multiHandLandmarks: results.multiHandLandmarks || [],
            multiHandedness: results.multiHandedness || [],
            time: Date.now()
          };

          // Post to content script via window messaging
          window.postMessage(messageData, '*');
        });
      }

      // Request webcam stream
      console.log("Requesting user camera stream...");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 30 }
        }
      });

      activeStream = stream;
      video.srcObject = stream;
      video.play();

      isTracking = true;
      window.postMessage({ type: 'GESTURE_TRACKING_STARTED' }, '*');

      // Start processing loop
      processVideoFrame(video, canvas, ctx);

    } catch (error) {
      console.error("Start tracking failed:", error);
      isTracking = false;
      
      let errorType = 'CAMERA_ERROR';
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        errorType = 'PERMISSION_DENIED';
      } else if (error.message.includes('Blocked')) {
        errorType = 'CSP_BLOCKED';
      }

      window.postMessage({ type: 'GESTURE_TRACKING_ERROR', error: errorType, details: error.message }, '*');
    }
  }

  // Stop hand tracking
  function stopTracking() {
    isTracking = false;
    
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }

    if (activeStream) {
      activeStream.getTracks().forEach(track => track.stop());
      activeStream = null;
    }

    const video = document.getElementById('gesture-control-video');
    if (video) {
      video.srcObject = null;
    }

    const canvas = document.getElementById('gesture-control-canvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    console.log("Gesture Control tracking stopped, camera stream released.");
    window.postMessage({ type: 'GESTURE_TRACKING_STOPPED' }, '*');
  }

  // Listener for messages from the content script
  window.addEventListener('message', (event) => {
    // Only accept messages from the same window context
    if (event.source !== window) return;

    if (event.data && event.data.type === 'START_GESTURE_TRACKING') {
      startTracking();
    } else if (event.data && event.data.type === 'STOP_GESTURE_TRACKING') {
      stopTracking();
    }
  });

  // Signal content script that main world loader is initialized
  window.postMessage({ type: 'GESTURE_BOOTSTRAPPED' }, '*');

})();


# ✋ Webcam Gesture Control Chrome Extension

Control your web browser and navigate pages hands-free using real-time hand gestures. Powered by Google MediaPipe WebAssembly model tracking and custom stroke stroke recognition, this extension lets you navigate, scroll, zoom, copy/paste, and trigger custom actions without touching your mouse or keyboard.

---

## ✨ Features

- **18 Pre-configured Gestures**: Control tabs, copy/paste, scroll pages, zoom, refresh, and go back/forward using simple hand postures.
- **Custom Motion Gestures**: Record and train custom drawing actions (like drawing a circle or a checkmark in the air) to trigger specialized browser commands.
- **Obsidian Glassmorphism Dashboard**: Fully redesigned premium popup interface with interactive sliders, customizable trigger cooldown, and real-time feedback.
- **Interactive Calibration Setup**: Step-by-step camera authorization flow, live skeleton joint trackers, and hitting logs console.
- **Laser Scanning Viewfinder**: Injected floating page webcam feed with high-tech laser alignment scanner overlays.

---

## 📂 Project Structure

- **`manifest.json`**: Chrome extension version 3 entry point. Defines background workers, permissions, and injected scripts.
- **`popup.html` & `popup.js`**: Redesigned modern dashboard menu containing status info, sensitivity settings, cooldown adjustments, and gesture directory list.
- **`webcam_setup.html` & `webcam_setup.js`**: Calibration onboarding board enabling webcam verification, static hit testing, and custom path recording.
- **`gesture_detector.js`**: Main recognition engine analyzing fingers coordinates, joint angles, and standard classifiers. Includes a **$1 UniStroke DollarOne** stroke-matching algorithm for drawing custom shapes.
- **`content.js`**: Isolated injected script that runs on web pages. Mounts the floating video drawer, processes frames, and executes shortcuts.
- **`background.js`**: Extension service worker listening for tab actions (e.g. navigation, new tab opening, zooming, tab closing, screenshots).
- **`styles.css`**: Injected layout styles for the floating preview webcam frame, toast banners, and the floating spotlight search bar.

---

## ✋ Standard Gesture Directory

| Gesture | Icon | Action Triggered | Category |
| :--- | :---: | :--- | :---: |
| **Fist** | ✊ | Undo (`Ctrl+Z`) | Single Hand |
| **Open Palm** | ✋ | Redo (`Ctrl+Y`) | Single Hand |
| **Index Up** | 👆 | Scroll Page Up | Single Hand |
| **Index Down** | 👇 | Scroll Page Down | Single Hand |
| **Swipe Left** | 👈 | Go History Back | Single Hand |
| **Swipe Right** | 👉 | Go History Forward | Single Hand |
| **Peace / V Sign** | ✌️ | Copy Selected Text (`Ctrl+C`) | Single Hand |
| **Three Fingers** | 🤟 | Paste Text (`Ctrl+V`) | Single Hand |
| **Pinky & Thumb** | 🤙 | Cut Selected Text (`Ctrl+X`) | Single Hand |
| **Thumbs Up** | 👍 | Save Webpage (`Ctrl+S`) | Single Hand |
| **Thumbs Down** | 👎 | Close Active Tab | Single Hand |
| **Pinch** | 🤏 | Select All (`Ctrl+A`) / Draw Custom Gesture | Single Hand |
| **Four Fingers** | 🖐️ | Open New Tab | Single Hand |
| **Crossed Fingers** | 🤞 | Trigger Page Search Spotlight | Single Hand |
| **OK Sign** | 👌 | Capture Webpage Screenshot | Single Hand |
| **Both Fists** | ✊✊ | Zoom Page In | Two Hands |
| **Both Palms** | ✋✋ | Zoom Page Out | Two Hands |
| **Fist + Palm** | ✊✋ | Refresh Current Page | Two Hands |

---

## 🎨 Training Custom Motion Gestures

Create shapes in the air to trigger actions:
1. Open the **Onboarding/Calibration** page (via popup link).
2. Switch to the **Custom Motion Gestures** tab.
3. Click **Start Recording**.
4. Hold a **Pinch (🤏)** posture in front of the camera and draw your shape (e.g. circle, square, triangle, checkmark).
5. Release the pinch when finished.
6. Enter a name (e.g., "Refresh", "Close Tab"), assign it a browser action, and click **Save Custom Gesture**.

---

## 🚀 Installation & Setup

To load this extension in your Google Chrome browser:
1. Open Chrome and navigate to **`chrome://extensions/`**.
2. Enable **Developer mode** in the top-right corner.
3. Click the **"Load unpacked"** button in the top-left.
4. Select the project directory (`extension_gesture`).
5. Pin the extension to your toolbar, open a regular page (e.g., [google.com](https://www.google.com)), open the popup, and turn **Enable Gestures** to **ON**.

---

## ⚠️ Notes & Troubleshooting

### Why is Chrome showing "Errors" on the extension dashboard?
If you see the warning: `Successfully created a WebGL context with major version 3...` under the errors tab in `chrome://extensions/`, this is a **harmless info message** from Google's MediaPipe model writing initialization stats to the browser's standard error console. It does not affect functionality or design. You can safely ignore or click **"Clear all"**.

### Caching changes
When editing or updating popup styles, reload the extension by clicking the circular reload arrow icon (🔄) on the extension card in `chrome://extensions/`. Close and reopen the popup to clear Chrome's cache.

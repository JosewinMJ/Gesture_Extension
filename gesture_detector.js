/**
 * Gesture Detector Library
 * 
 * Implements rule-based, scale-invariant heuristics to recognize 15 single-hand 
 * gestures and 3 two-hand gestures using 21 MediaPipe hand landmarks.
 */

const GestureDetector = (function () {
  
  // Helper: Calculate 2D Euclidean distance between two landmarks
  function dist2D(p1, p2) {
    return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
  }

  // Helper: Calculate vector magnitude
  function limit(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  // Detect extension state for index, middle, ring, pinky fingers.
  // We compare the distance of the tip to the MCP (base) against the distance of the PIP to the MCP.
  // If the tip is significantly further from the MCP joint than the PIP, the finger is extended.
  // This is highly scale-invariant and rotation-independent.
  function isFingerExtended(landmarks, mcpIdx, pipIdx, dipIdx, tipIdx) {
    const wrist = landmarks[0];
    const pip = landmarks[pipIdx];
    const tip = landmarks[tipIdx];
    
    if (!wrist || !pip || !tip) return false;

    const dTipWrist = dist2D(tip, wrist);
    const dPipWrist = dist2D(pip, wrist);
    
    // Extended finger tip is significantly further from the wrist than the PIP joint.
    // If folded, the tip curls in and its distance to the wrist drops.
    return dTipWrist > dPipWrist * 1.12;
  }

  // Detect if the thumb is extended.
  // The thumb behaves differently than other fingers, moving sideways.
  // We use the distance from the Thumb Tip to the Index MCP relative to palm width.
  function isThumbExtended(landmarks) {
    const wrist = landmarks[0];
    const thumbTip = landmarks[4];
    const thumbIp = landmarks[3];
    const indexMcp = landmarks[5];
    const pinkyMcp = landmarks[17];
    
    if (!wrist || !thumbTip || !thumbIp || !indexMcp || !pinkyMcp) return false;

    const palmWidth = dist2D(indexMcp, pinkyMcp);
    const dTipIndexMcp = dist2D(thumbTip, indexMcp);
    const dIpIndexMcp = dist2D(thumbIp, indexMcp);
    
    // The thumb tip should be stretched away from the index finger base (larger than IP joint to index base),
    // and its absolute distance should be substantial compared to the palm width.
    return dTipIndexMcp > dIpIndexMcp && dTipIndexMcp > palmWidth * 0.50;
  }

  // Detect individual finger states
  function getFingerStates(landmarks) {
    return {
      thumb: isThumbExtended(landmarks),
      index: isFingerExtended(landmarks, 5, 6, 7, 8),
      middle: isFingerExtended(landmarks, 9, 10, 11, 12),
      ring: isFingerExtended(landmarks, 13, 14, 15, 16),
      pinky: isFingerExtended(landmarks, 17, 18, 19, 20)
    };
  }

  // --- SINGLE HAND GESTURES ---

  // 1. Fist: All fingers folded
  function isFist(states) {
    return !states.thumb && !states.index && !states.middle && !states.ring && !states.pinky;
  }

  // 2. Open Palm: All fingers extended
  function isOpenPalm(states) {
    return states.thumb && states.index && states.middle && states.ring && states.pinky;
  }

  // 3. Index Pointing Up
  function isPointingUp(landmarks, states) {
    const indexMcp = landmarks[5];
    const indexTip = landmarks[8];
    if (!indexMcp || !indexTip) return false;

    // Index extended, others folded
    const fingersMatched = states.index && !states.middle && !states.ring && !states.pinky;
    
    // Vertically pointing up: index tip Y is less than index MCP Y, and vertical motion is dominant.
    const isUp = indexTip.y < indexMcp.y && Math.abs(indexTip.y - indexMcp.y) > Math.abs(indexTip.x - indexMcp.x) * 1.5;
    
    return fingersMatched && isUp;
  }

  // 4. Index Pointing Down
  function isPointingDown(landmarks, states) {
    const indexMcp = landmarks[5];
    const indexTip = landmarks[8];
    if (!indexMcp || !indexTip) return false;

    // Index extended, others folded
    const fingersMatched = states.index && !states.middle && !states.ring && !states.pinky;
    
    // Vertically pointing down: index tip Y is greater than index MCP Y, and vertical motion is dominant.
    const isDown = indexTip.y > indexMcp.y && Math.abs(indexTip.y - indexMcp.y) > Math.abs(indexTip.x - indexMcp.x) * 1.5;
    
    return fingersMatched && isDown;
  }

  // 7. Peace Sign: Index and Middle extended, Ring and Pinky folded
  function isPeaceSign(states) {
    return states.index && states.middle && !states.ring && !states.pinky;
  }

  // 8. Three Fingers Up: Index, Middle, Ring extended, Pinky folded
  function isThreeFingers(states) {
    return states.index && states.middle && states.ring && !states.pinky && !states.thumb;
  }

  // 9. Pinky + Thumb Out (Call Me / Shaka)
  function isPinkyThumbOut(states) {
    return states.thumb && states.pinky && !states.index && !states.middle && !states.ring;
  }

  // 10. Thumbs Up
  function isThumbsUp(landmarks, states) {
    const thumbMcp = landmarks[2];
    const thumbTip = landmarks[4];
    if (!thumbMcp || !thumbTip) return false;

    // Thumb extended, others folded
    const fingersMatched = states.thumb && !states.index && !states.middle && !states.ring && !states.pinky;
    
    // Thumb pointing up
    const isUp = thumbTip.y < thumbMcp.y && Math.abs(thumbTip.y - thumbMcp.y) > Math.abs(thumbTip.x - thumbMcp.x) * 1.0;
    
    return fingersMatched && isUp;
  }

  // 11. Thumbs Down
  function isThumbsDown(landmarks, states) {
    const thumbMcp = landmarks[2];
    const thumbTip = landmarks[4];
    if (!thumbMcp || !thumbTip) return false;

    // Thumb extended, others folded
    const fingersMatched = states.thumb && !states.index && !states.middle && !states.ring && !states.pinky;
    
    // Thumb pointing down
    const isDown = thumbTip.y > thumbMcp.y && Math.abs(thumbTip.y - thumbMcp.y) > Math.abs(thumbTip.x - thumbMcp.x) * 1.0;
    
    return fingersMatched && isDown;
  }

  // 12. Pinch: Thumb tip and Index tip touching, other fingers folded (to differentiate from OK Sign)
  function isPinch(landmarks, states) {
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    if (!thumbTip || !indexTip) return false;

    const dThumbIndex = dist2D(thumbTip, indexTip);
    
    // Very close together and middle, ring, pinky are closed
    return dThumbIndex < 0.035 && !states.middle && !states.ring && !states.pinky;
  }

  // 13. Four Fingers Spread: Index, Middle, Ring, Pinky extended, Thumb folded
  function isFourFingers(states) {
    return !states.thumb && states.index && states.middle && states.ring && states.pinky;
  }

  // 14. Crossed Fingers: Index and Middle extended. Their horizontal order is crossed.
  // E.g., Index Tip X and Middle Tip X are swapped relative to their MCP joints.
  function isCrossedFingers(landmarks, states) {
    if (!states.index || !states.middle || states.ring || states.pinky) return false;

    const indexMcp = landmarks[5];
    const indexTip = landmarks[8];
    const middleMcp = landmarks[9];
    const middleTip = landmarks[12];

    if (!indexMcp || !indexTip || !middleMcp || !middleTip) return false;

    const xMcpDiff = indexMcp.x - middleMcp.x;
    const xTipDiff = indexTip.x - middleTip.x;

    // If their tip difference has opposite sign of MCP base difference, they are crossed
    const isCrossed = (xMcpDiff * xTipDiff) < -0.005;
    
    return isCrossed;
  }

  // 15. OK Sign: Thumb and Index tip touching, Middle, Ring, Pinky extended
  function isOkSign(landmarks, states) {
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    if (!thumbTip || !indexTip) return false;

    const dThumbIndex = dist2D(thumbTip, indexTip);
    
    // Thumb and index touching + middle, ring, pinky extended
    return dThumbIndex < 0.04 && states.middle && states.ring && states.pinky;
  }

  // Track Swipe Gestures (Stateful)
  let handHistory = []; // Array of {x, y, time}
  const HISTORY_MAX_TIME = 400; // ms to keep history

  function processSwipe(center, sensitivity) {
    const now = Date.now();
    handHistory.push({ x: center.x, y: center.y, time: now });

    // Clean up old history
    handHistory = handHistory.filter(pt => now - pt.time <= HISTORY_MAX_TIME);

    if (handHistory.length < 5) return null;

    const startPt = handHistory[0];
    const endPt = handHistory[handHistory.length - 1];

    const dx = endPt.x - startPt.x;
    const dy = endPt.y - startPt.y;
    const dt = endPt.time - startPt.time;

    if (dt < 100) return null; // Avoid tiny jitters

    // Sensitivity maps to movement threshold
    // High sensitivity = low threshold (easier to swipe)
    // Low sensitivity = high threshold (must move hand a lot)
    let threshold = 0.18; // Medium default
    if (sensitivity === 'high') threshold = 0.12;
    if (sensitivity === 'low') threshold = 0.25;

    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    // Velocity must be high
    if (absDx > threshold && absDx > absDy * 1.5) {
      // Swipe Left or Right
      // Note: Coordinates are mirrored by content script before this step.
      const direction = dx < 0 ? 'swipe_left' : 'swipe_right';
      handHistory = [];
      return direction;
    } else if (absDy > threshold && absDy > absDx * 1.5) {
      // Swipe Up or Down
      const direction = dy < 0 ? 'swipe_up' : 'swipe_down';
      handHistory = [];
      return direction;
    }

    return null;
  }

  // Main Detection entry point
  // multiHandLandmarks: array of landmark arrays from MediaPipe
  // multiHandedness: array of handedness objects { score, index, label } from MediaPipe
  // sensitivity: 'low' | 'medium' | 'high'
  function detect(multiHandLandmarks, multiHandedness, sensitivity = 'medium') {
    multiHandedness = multiHandedness || [];
    if (!multiHandLandmarks || multiHandLandmarks.length === 0) {
      handHistory = []; // Reset swipe history when no hands are in view
      return { gesture: null, confidence: 0 };
    }

    const numHands = multiHandLandmarks.length;

    // --- TWO HAND GESTURES ---
    if (numHands === 2) {
      const hand1 = multiHandLandmarks[0];
      const hand2 = multiHandLandmarks[1];
      const label1 = multiHandedness[0]?.label; // "Left" or "Right" (anatomical)
      const label2 = multiHandedness[1]?.label;

      const states1 = getFingerStates(hand1);
      const states2 = getFingerStates(hand2);

      const isFist1 = isFist(states1);
      const isFist2 = isFist(states2);
      const isOpen1 = isOpenPalm(states1);
      const isOpen2 = isOpenPalm(states2);

      // 16. Both Fists -> Zoom In
      if (isFist1 && isFist2) {
        return { gesture: 'zoom_in', confidence: 1.0, isTwoHanded: true };
      }

      // 17. Both Open Palms -> Zoom Out
      if (isOpen1 && isOpen2) {
        return { gesture: 'zoom_out', confidence: 1.0, isTwoHanded: true };
      }

      // 18. Left Fist + Right Open Palm -> Refresh
      // Note: Anatomical Left Hand is a fist, Right Hand is open
      const leftHandIdx = label1 === 'Left' ? 0 : (label2 === 'Left' ? 1 : -1);
      const rightHandIdx = label1 === 'Right' ? 0 : (label2 === 'Right' ? 1 : -1);

      if (leftHandIdx !== -1 && rightHandIdx !== -1) {
        const leftStates = leftHandIdx === 0 ? states1 : states2;
        const rightStates = rightHandIdx === 0 ? states1 : states2;

        if (isFist(leftStates) && isOpenPalm(rightStates)) {
          return { gesture: 'refresh_page', confidence: 1.0, isTwoHanded: true };
        }
      }

      // If two hands are present but don't match any two-hand gestures, fall back to checking the primary hand
    }

    // --- SINGLE HAND GESTURES ---
    // We process the first detected hand
    const landmarks = multiHandLandmarks[0];
    const states = getFingerStates(landmarks);

    // Track center for swipes (average of MCP joints: 5, 9, 13, 17)
    const center = {
      x: (landmarks[5].x + landmarks[9].x + landmarks[13].x + landmarks[17].x) / 4,
      y: (landmarks[5].y + landmarks[9].y + landmarks[13].y + landmarks[17].y) / 4
    };

    // 1. Swipe Gestures (highest priority because they are dynamic and time-sensitive)
    const swipe = processSwipe(center, sensitivity);
    if (swipe) {
      return { gesture: swipe, confidence: 1.0 };
    }

    // 2. Pinch / OK Sign (High-precision tip touching checked first to prevent falling into Fist/Open Palm)
    if (isOkSign(landmarks, states)) return { gesture: 'ok_sign', confidence: 1.0 };
    if (isPinch(landmarks, states)) return { gesture: 'pinch', confidence: 1.0 };

    // 3. Thumbs Up / Down
    if (isThumbsUp(landmarks, states)) return { gesture: 'thumbs_up', confidence: 1.0 };
    if (isThumbsDown(landmarks, states)) return { gesture: 'thumbs_down', confidence: 1.0 };

    // 4. Index Pointing Up / Down
    if (isPointingUp(landmarks, states)) return { gesture: 'pointing_up', confidence: 1.0 };
    if (isPointingDown(landmarks, states)) return { gesture: 'pointing_down', confidence: 1.0 };

    // 5. Fist
    if (isFist(states)) return { gesture: 'fist', confidence: 1.0 };

    // 6. Open Palm
    if (isOpenPalm(states)) return { gesture: 'open_palm', confidence: 1.0 };

    // 7. Peace Sign
    if (isPeaceSign(states)) return { gesture: 'peace_sign', confidence: 1.0 };

    // 8. Three Fingers Up
    if (isThreeFingers(states)) return { gesture: 'three_fingers', confidence: 1.0 };

    // 9. Pinky + Thumb Out
    if (isPinkyThumbOut(states)) return { gesture: 'pinky_thumb_out', confidence: 1.0 };

    // 10. Four Fingers Spread
    if (isFourFingers(states)) return { gesture: 'four_fingers', confidence: 1.0 };

    // 11. Crossed Fingers
    if (isCrossedFingers(landmarks, states)) return { gesture: 'crossed_fingers', confidence: 1.0 };

    return { gesture: null, confidence: 0 };
  }

  // --- DOLLAR ONE ($1) UNISTROKE RECOGNIZER ---
  const DollarOne = {
    NumPoints: 32,
    SquareSize: 250.0,
    Origin: { x: 0, y: 0 },

    recognize(points, templates) {
      if (!points || points.length < 2 || !templates || templates.length === 0) {
        return { name: null, score: 0 };
      }
      try {
        const candidate = this.preprocess(points);
        let bestScore = -1;
        let bestTemplateName = null;

        for (const tmpl of templates) {
          const templatePoints = tmpl.points;
          if (templatePoints.length !== candidate.length) continue;

          const distance = this.pathDistance(candidate, templatePoints);
          const score = 1.0 - (distance / (0.5 * Math.sqrt(2 * this.SquareSize * this.SquareSize)));
          if (score > bestScore) {
            bestScore = score;
            bestTemplateName = tmpl.name;
          }
        }
        return { name: bestTemplateName, score: bestScore };
      } catch (err) {
        console.error("DollarOne recognize error:", err);
        return { name: null, score: 0 };
      }
    },

    preprocess(points) {
      let pts = this.resample(points, this.NumPoints);
      const radians = this.indicativeAngle(pts);
      pts = this.rotateBy(pts, -radians);
      pts = this.scaleTo(pts, this.SquareSize);
      pts = this.translateTo(pts, this.Origin);
      return pts;
    },

    resample(points, n) {
      const I = this.pathLength(points) / (n - 1);
      let D = 0.0;
      const newPoints = [{ x: points[0].x, y: points[0].y }];
      const srcPoints = points.map(p => ({ x: p.x, y: p.y }));

      for (let i = 1; i < srcPoints.length; i++) {
        const d = dist2D(srcPoints[i - 1], srcPoints[i]);
        if (D + d >= I) {
          const qx = srcPoints[i - 1].x + ((I - D) / d) * (srcPoints[i].x - srcPoints[i - 1].x);
          const qy = srcPoints[i - 1].y + ((I - D) / d) * (srcPoints[i].y - srcPoints[i - 1].y);
          const q = { x: qx, y: qy };
          newPoints.push(q);
          srcPoints.splice(i, 0, q);
          D = 0.0;
        } else {
          D += d;
        }
      }

      while (newPoints.length < n) {
        newPoints.push({ x: points[points.length - 1].x, y: points[points.length - 1].y });
      }
      if (newPoints.length > n) {
        newPoints.length = n;
      }
      return newPoints;
    },

    indicativeAngle(points) {
      const centroid = this.centroid(points);
      return Math.atan2(centroid.y - points[0].y, points[0].x - centroid.x);
    },

    rotateBy(points, radians) {
      const c = this.centroid(points);
      const cos = Math.cos(radians);
      const sin = Math.sin(radians);
      return points.map(p => {
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        return {
          x: dx * cos - dy * sin + c.x,
          y: dx * sin + dy * cos + c.y
        };
      });
    },

    scaleTo(points, size) {
      const B = this.boundingBox(points);
      return points.map(p => ({
        x: p.x * (size / Math.max(1e-5, B.width)),
        y: p.y * (size / Math.max(1e-5, B.height))
      }));
    },

    translateTo(points, origin) {
      const c = this.centroid(points);
      return points.map(p => ({
        x: p.x + origin.x - c.x,
        y: p.y + origin.y - c.y
      }));
    },

    centroid(points) {
      let x = 0.0, y = 0.0;
      for (const p of points) {
        x += p.x;
        y += p.y;
      }
      return { x: x / points.length, y: y / points.length };
    },

    boundingBox(points) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of points) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
      return {
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY
      };
    },

    pathLength(points) {
      let d = 0.0;
      for (let i = 1; i < points.length; i++) {
        d += dist2D(points[i - 1], points[i]);
      }
      return d;
    },

    pathDistance(pts1, pts2) {
      let d = 0.0;
      const count = Math.min(pts1.length, pts2.length);
      for (let i = 0; i < count; i++) {
        d += dist2D(pts1[i], pts2[i]);
      }
      return d / count;
    }
  };

  // Public Interface
  return {
    detect: detect,
    isFingerExtended: isFingerExtended,
    isThumbExtended: isThumbExtended,
    getFingerStates: getFingerStates,
    dist2D: dist2D,
    DollarOne: DollarOne
  };

})();

// Export for ES module or extension global
if (typeof module !== 'undefined' && module.exports) {
  module.exports = GestureDetector;
} else {
  window.GestureDetector = GestureDetector;
}

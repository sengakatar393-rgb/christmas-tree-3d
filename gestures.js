// Pure gesture classification & temporal state machine for MediaPipe Hand Landmarker.
// All spatial metrics are normalized by palm size or frame dimensions for desktop + mobile parity.

const FINGERS = [
  { name: 'index', mcp: 5, pip: 6, dip: 7, tip: 8 },
  { name: 'middle', mcp: 9, pip: 10, dip: 11, tip: 12 },
  { name: 'ring', mcp: 13, pip: 14, dip: 15, tip: 16 },
  { name: 'pinky', mcp: 17, pip: 18, dip: 19, tip: 20 },
];

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const dist2D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function computePalmSize(lm) {
  const wristToMiddle = dist2D(lm[0], lm[9]);
  const knuckleSpan = dist2D(lm[5], lm[17]);
  return Math.max(0.035, 0.55 * wristToMiddle + 0.45 * knuckleSpan);
}

function analyzeFinger(lm, f, palmSize) {
  const wrist = lm[0];
  const mcp = lm[f.mcp];
  const pip = lm[f.pip];
  const tip = lm[f.tip];

  const tipToWrist = dist2D(tip, wrist) / palmSize;
  const pipToWrist = dist2D(pip, wrist) / palmSize;
  const tipToMcp = dist2D(tip, mcp) / palmSize;

  const v1x = pip.x - mcp.x;
  const v1y = pip.y - mcp.y;
  const v2x = tip.x - pip.x;
  const v2y = tip.y - pip.y;
  const len1 = Math.hypot(v1x, v1y) || 1e-6;
  const len2 = Math.hypot(v2x, v2y) || 1e-6;
  const cosPip = (v1x * v2x + v1y * v2y) / (len1 * len2);

  const extended = tipToWrist > pipToWrist * 1.12 && tipToMcp > 0.58 && cosPip > 0.35;
  const curled =
    tipToWrist < pipToWrist * 1.07 ||
    tipToMcp < 0.52 ||
    (cosPip < 0.15 && tipToWrist < pipToWrist * 1.16);

  return { extended, curled, tipToWrist, pipToWrist, tipToMcp, cosPip };
}

export function analyzeHandPose(lm) {
  const palmSize = computePalmSize(lm);
  const index = analyzeFinger(lm, FINGERS[0], palmSize);
  const middle = analyzeFinger(lm, FINGERS[1], palmSize);
  const ring = analyzeFinger(lm, FINGERS[2], palmSize);
  const pinky = analyzeFinger(lm, FINGERS[3], palmSize);

  const others = [middle, ring, pinky];
  const extendedAll = [index, ...others].filter((f) => f.extended).length;
  const curledAll = [index, ...others].filter((f) => f.curled).length;
  const curledOthers = others.filter((f) => f.curled).length;
  const extendedOthers = others.filter((f) => f.extended).length;
  const maxOtherTipToWrist = Math.max(middle.tipToWrist, ring.tipToWrist, pinky.tipToWrist);

  const pinchRatio = dist2D(lm[4], lm[8]) / palmSize;
  const thumbSpread = dist2D(lm[4], lm[17]) / palmSize;

  // Strict fist: all 4 non-thumb fingers curled and none clearly extended.
  const isFistEnter = curledAll === 4 && extendedAll === 0 && index.tipToWrist < 1.24;
  // Slightly looser hold threshold to prevent fist flicker from hand tilt or low light.
  const isFistStay = curledAll >= 3 && extendedAll === 0 && index.curled && maxOtherTipToWrist < 1.32;

  // Strictly mutually exclusive with fist: requires non-fist AND at least one non-clenched finger
  // or index clearly forward in an O-pinch rather than tucked into a fist.
  const notClenchedFist =
    !isFistEnter &&
    (curledOthers <= 1 ||
      extendedOthers >= 1 ||
      (index.tipToWrist > 1.24 && maxOtherTipToWrist > 1.26));

  const isPinchEnter = notClenchedFist && pinchRatio < 0.38;
  const isPinchReleased = pinchRatio > 0.52;

  // Open palm: 4 fingers extended (or 3 strongly extended + 4th relaxed) & thumb away & not pinching.
  const isOpenPalmEnter =
    !isPinchEnter &&
    pinchRatio > 0.48 &&
    extendedAll === 4 &&
    thumbSpread > 0.92;
  const isOpenPalmStay =
    !isPinchEnter &&
    pinchRatio > 0.44 &&
    extendedAll >= 3 &&
    curledAll === 0;

  // Index extended alone (spiral-up pose): index straight, middle/ring/pinky curled, not pinching.
  const isIndexOnly =
    index.extended &&
    curledOthers === 3 &&
    pinchRatio > 0.42 &&
    index.tipToWrist > 1.3;

  // Mirror X so moving user's right hand to their right increases X in front-camera mirror view.
  const rawPalmX = (lm[0].x + lm[5].x + lm[9].x + lm[17].x) * 0.25;
  const rawPalmY = (lm[0].y + lm[5].y + lm[9].y + lm[17].y) * 0.25;

  return {
    palmSize,
    pinchRatio,
    thumbSpread,
    palmX: 1 - rawPalmX,
    palmY: rawPalmY,
    indexTipX: 1 - lm[8].x,
    indexTipY: lm[8].y,
    isFistEnter,
    isFistStay,
    isPinchEnter,
    isPinchReleased,
    isOpenPalmEnter,
    isOpenPalmStay,
    isIndexOnly,
  };
}

export class GestureController {
  constructor(options = {}) {
    this.config = {
      fistConfirmFrames: 2,
      fistGraceMs: 450,
      fistLowLightGraceMs: 650,
      fistToPinchLockoutMs: 240,
      openPalmConfirmFrames: 2,
      openPalmGraceMs: 220,
      pinchConfirmFrames: 2,
      pinchReleaseFrames: 2,
      pinchHoldGraceMs: 300,
      palmSmoothAlpha: 0.42,
      palmDeadzone: 0.003,
      palmMaxStep: 0.14,
      palmRotationGain: 6.2,
      spiralWindowMs: 1850,
      spiralDropGraceMs: 340,
      spiralMinNetUp: 0.16,
      spiralMinHorizTravel: 0.14,
      spiralMinHorizSpan: 0.055,
      spiralMinArcLeg: 0.032,
      spiralCooldownMs: 4500,
      ...options,
    };
    this.reset();
  }

  reset() {
    this.activeGesture = 'none';
    this.fistFrames = 0;
    this.openPalmFrames = 0;
    this.pinchEnterFrames = 0;
    this.pinchReleaseFrames = 0;

    this.lastFistSeenMs = -Infinity;
    this.lastFistExitMs = -Infinity;
    this.lastOpenPalmSeenMs = -Infinity;
    this.lastPinchSeenMs = -Infinity;

    this.pinchLatched = false;

    this.smoothPalmX = null;
    this.prevSmoothPalmX = null;

    this.spiralTrail = [];
    this.smoothTipX = null;
    this.smoothTipY = null;
    this.lastIndexOnlySeenMs = -Infinity;
    this.lastSpiralTriggerMs = -Infinity;
  }

  _clearSpiral() {
    this.spiralTrail.length = 0;
    this.smoothTipX = null;
    this.smoothTipY = null;
  }

  _evaluateSpiral(nowMs) {
    const trail = this.spiralTrail;
    if (trail.length < 5) return { progress: 0, triggered: false };

    // Anchor from the lowest point (maximum Y) within the sliding window up to now.
    let lowestIdx = 0;
    let lowestY = -Infinity;
    for (let i = 0; i < trail.length; i++) {
      if (trail[i].y >= lowestY) {
        lowestY = trail[i].y;
        lowestIdx = i;
      }
    }

    const segCount = trail.length - lowestIdx;
    if (segCount < 4) return { progress: 0, triggered: false };

    const start = trail[lowestIdx];
    const curr = trail[trail.length - 1];
    const netUp = start.y - curr.y; // Y decreases going upward in image coordinates.
    if (netUp < 0.045) return { progress: 0, triggered: false };

    let minX = start.x;
    let maxX = start.x;
    let horizTravel = 0;
    let reversals = 0;
    let runDir = 0;
    let anchorX = start.x;
    let maxDownBacktrack = 0;
    let bestYSoFar = start.y;

    for (let i = lowestIdx + 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const pt = trail[i];
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      horizTravel += Math.abs(pt.x - prev.x);

      if (pt.y < bestYSoFar) bestYSoFar = pt.y;
      else maxDownBacktrack = Math.max(maxDownBacktrack, pt.y - bestYSoFar);

      const legDx = pt.x - anchorX;
      if (runDir === 0) {
        if (Math.abs(legDx) >= this.config.spiralMinArcLeg) {
          runDir = Math.sign(legDx);
          anchorX = pt.x;
        }
      } else {
        if (Math.sign(pt.x - anchorX) === runDir) {
          anchorX = pt.x;
        } else if (Math.abs(pt.x - anchorX) >= this.config.spiralMinArcLeg) {
          reversals += 1;
          runDir = -runDir;
          anchorX = pt.x;
        }
      }
    }

    const horizSpan = maxX - minX;
    // Reject purely vertical lifts or static pointing jitter.
    if (horizTravel < 0.045 || horizSpan < 0.028 || maxDownBacktrack > 0.14) {
      return { progress: 0, triggered: false };
    }

    const upRatio = clamp(netUp / this.config.spiralMinNetUp, 0, 1);
    const travelRatio = clamp(horizTravel / this.config.spiralMinHorizTravel, 0, 1);
    const spanRatio = clamp(horizSpan / this.config.spiralMinHorizSpan, 0, 1);
    const revFactor = reversals >= 1 ? 1 : 0.6;
    const progress = clamp(upRatio * 0.45 + travelRatio * 0.3 + spanRatio * 0.25, 0, 1) * revFactor;

    const ready =
      netUp >= this.config.spiralMinNetUp &&
      horizTravel >= this.config.spiralMinHorizTravel &&
      horizSpan >= this.config.spiralMinHorizSpan &&
      reversals >= 1 &&
      nowMs - this.lastSpiralTriggerMs >= this.config.spiralCooldownMs;

    if (ready) {
      this.lastSpiralTriggerMs = nowMs;
      this._clearSpiral();
      return { progress: 1, triggered: true };
    }

    return { progress, triggered: false };
  }

  update(landmarks, nowMs, opts = {}) {
    const isLowLight = Boolean(opts.isLowLight);
    const fistGrace = isLowLight ? this.config.fistLowLightGraceMs : this.config.fistGraceMs;

    if (!landmarks || landmarks.length < 21) {
      // Preserve fist briefly across transient frame dropouts so coalescing does not interrupt.
      if (this.activeGesture === 'fist' && nowMs - this.lastFistSeenMs <= fistGrace) {
        return {
          gesture: 'fist',
          hasHand: false,
          isFist: true,
          isOpenPalm: false,
          palmRotationDelta: 0,
          pinchTriggered: false,
          isPinching: false,
          spiralProgress: 0,
          spiralTriggered: false,
          label: '握拳 · 聚合固定',
        };
      }

      // Preserve pinch latch briefly on single-frame jitter so holding pinch cannot double-fire.
      if (this.pinchLatched && nowMs - this.lastPinchSeenMs > this.config.pinchHoldGraceMs) {
        this.pinchLatched = false;
      }

      if (this.activeGesture === 'fist') {
        this.lastFistExitMs = nowMs;
      }
      if (nowMs - this.lastOpenPalmSeenMs > this.config.openPalmGraceMs) {
        this.smoothPalmX = null;
        this.prevSmoothPalmX = null;
      }
      if (nowMs - this.lastIndexOnlySeenMs > this.config.spiralDropGraceMs) {
        this._clearSpiral();
      }

      this.activeGesture = 'none';
      this.fistFrames = 0;
      this.openPalmFrames = 0;
      this.pinchEnterFrames = 0;
      this.pinchReleaseFrames = 0;

      return {
        gesture: 'none',
        hasHand: false,
        isFist: false,
        isOpenPalm: false,
        palmRotationDelta: 0,
        pinchTriggered: false,
        isPinching: this.pinchLatched,
        spiralProgress: 0,
        spiralTriggered: false,
        label: '等待手势',
      };
    }

    const pose = analyzeHandPose(landmarks);
    const wasFist = this.activeGesture === 'fist';

    // 1) Evaluate FIST with hysteresis + dropout stability.
    const fistMatched = wasFist ? pose.isFistStay : pose.isFistEnter;
    if (fistMatched && !this.pinchLatched) {
      this.fistFrames += 1;
      this.lastFistSeenMs = nowMs;
    } else if (fistMatched && this.pinchLatched && pose.isFistEnter) {
      // Allow deliberate fist to override held pinch only when unambiguously clenched.
      this.fistFrames += 1;
      if (this.fistFrames >= this.config.fistConfirmFrames + 1) {
        this.pinchLatched = false;
        this.lastFistSeenMs = nowMs;
      }
    } else {
      this.fistFrames = 0;
    }

    const isFistActive =
      this.fistFrames >= this.config.fistConfirmFrames ||
      (wasFist && nowMs - this.lastFistSeenMs <= fistGrace && !pose.isOpenPalmEnter && !pose.isIndexOnly);

    if (wasFist && !isFistActive) {
      this.lastFistExitMs = nowMs;
    }

    // 2) Evaluate PINCH (strictly mutually exclusive with fist; single-shot edge trigger).
    let pinchTriggered = false;
    const fistLockout = isFistActive || nowMs - this.lastFistExitMs < this.config.fistToPinchLockoutMs;

    if (this.pinchLatched) {
      if (pose.isPinchEnter && !fistLockout) {
        this.lastPinchSeenMs = nowMs;
        this.pinchReleaseFrames = 0;
      } else if (pose.isPinchReleased || pose.isOpenPalmEnter || pose.isIndexOnly) {
        this.pinchReleaseFrames += 1;
        if (this.pinchReleaseFrames >= this.config.pinchReleaseFrames) {
          this.pinchLatched = false;
          this.pinchReleaseFrames = 0;
        }
      } else if (nowMs - this.lastPinchSeenMs > this.config.pinchHoldGraceMs) {
        this.pinchLatched = false;
        this.pinchReleaseFrames = 0;
      }
      this.pinchEnterFrames = 0;
    } else if (!fistLockout && pose.isPinchEnter) {
      this.pinchEnterFrames += 1;
      this.lastPinchSeenMs = nowMs;
      if (this.pinchEnterFrames >= this.config.pinchConfirmFrames) {
        this.pinchLatched = true;
        this.pinchEnterFrames = 0;
        pinchTriggered = true;
      }
    } else {
      this.pinchEnterFrames = 0;
    }

    if (isFistActive) {
      this.activeGesture = 'fist';
      this.openPalmFrames = 0;
      this.smoothPalmX = null;
      this.prevSmoothPalmX = null;
      this._clearSpiral();
      return {
        gesture: 'fist',
        hasHand: true,
        isFist: true,
        isOpenPalm: false,
        palmRotationDelta: 0,
        pinchTriggered: false,
        isPinching: false,
        spiralProgress: 0,
        spiralTriggered: false,
        label: '握拳 · 聚合固定',
      };
    }

    // 3) Evaluate SPIRAL-UP (index finger extended, others curled, moving upward along horizontal arc).
    let spiralProgress = 0;
    let spiralTriggered = false;
    if (pose.isIndexOnly && !this.pinchLatched) {
      this.lastIndexOnlySeenMs = nowMs;
      const tipAlpha = 0.5;
      this.smoothTipX =
        this.smoothTipX === null ? pose.indexTipX : this.smoothTipX + tipAlpha * (pose.indexTipX - this.smoothTipX);
      this.smoothTipY =
        this.smoothTipY === null ? pose.indexTipY : this.smoothTipY + tipAlpha * (pose.indexTipY - this.smoothTipY);

      this.spiralTrail.push({ x: this.smoothTipX, y: this.smoothTipY, t: nowMs });
      const cutoff = nowMs - this.config.spiralWindowMs;
      while (this.spiralTrail.length > 0 && this.spiralTrail[0].t < cutoff) {
        this.spiralTrail.shift();
      }

      const spiral = this._evaluateSpiral(nowMs);
      spiralProgress = spiral.progress;
      spiralTriggered = spiral.triggered;

      this.openPalmFrames = 0;
      this.smoothPalmX = null;
      this.prevSmoothPalmX = null;

      this.activeGesture = spiralTriggered ? 'spiral_up' : 'index_pointing';
      return {
        gesture: this.activeGesture,
        hasHand: true,
        isFist: false,
        isOpenPalm: false,
        palmRotationDelta: 0,
        pinchTriggered: false,
        isPinching: false,
        spiralProgress,
        spiralTriggered,
        label: spiralTriggered
          ? '螺旋上升 · 点亮星光'
          : spiralProgress > 0.15
            ? '螺旋上升中...'
            : '食指就绪 · 向上画螺旋',
      };
    } else if (nowMs - this.lastIndexOnlySeenMs > this.config.spiralDropGraceMs) {
      this._clearSpiral();
    }

    // 4) PINCH state presentation (while latched).
    if (this.pinchLatched) {
      this.activeGesture = 'pinch';
      this.openPalmFrames = 0;
      this.smoothPalmX = null;
      this.prevSmoothPalmX = null;
      return {
        gesture: 'pinch',
        hasHand: true,
        isFist: false,
        isOpenPalm: false,
        palmRotationDelta: 0,
        pinchTriggered,
        isPinching: true,
        spiralProgress: 0,
        spiralTriggered: false,
        label: pinchTriggered ? '捏合 · 切换照片' : '捏合保持（松开后可再切）',
      };
    }

    // 5) OPEN PALM scatter & normalized horizontal rotation.
    const wasOpen = this.activeGesture === 'open_palm';
    const openMatched = wasOpen ? pose.isOpenPalmStay : pose.isOpenPalmEnter;
    if (openMatched) {
      this.openPalmFrames += 1;
      this.lastOpenPalmSeenMs = nowMs;
    } else {
      this.openPalmFrames = 0;
    }

    const isOpenPalm =
      this.openPalmFrames >= this.config.openPalmConfirmFrames ||
      (wasOpen && nowMs - this.lastOpenPalmSeenMs <= this.config.openPalmGraceMs);

    if (isOpenPalm) {
      this.activeGesture = 'open_palm';
      let palmRotationDelta = 0;
      if (this.smoothPalmX === null) {
        this.smoothPalmX = pose.palmX;
        this.prevSmoothPalmX = pose.palmX;
      } else {
        this.prevSmoothPalmX = this.smoothPalmX;
        this.smoothPalmX += this.config.palmSmoothAlpha * (pose.palmX - this.smoothPalmX);
        const rawDx = this.smoothPalmX - this.prevSmoothPalmX;
        if (Math.abs(rawDx) > this.config.palmDeadzone) {
          const clampedDx = clamp(rawDx, -this.config.palmMaxStep, this.config.palmMaxStep);
          palmRotationDelta = clampedDx * this.config.palmRotationGain;
        }
      }

      return {
        gesture: 'open_palm',
        hasHand: true,
        isFist: false,
        isOpenPalm: true,
        palmRotationDelta,
        pinchTriggered: false,
        isPinching: false,
        spiralProgress: 0,
        spiralTriggered: false,
        label: '张开手掌 · 散开旋转',
      };
    }

    this.activeGesture = 'none';
    this.smoothPalmX = null;
    this.prevSmoothPalmX = null;
    return {
      gesture: 'none',
      hasHand: true,
      isFist: false,
      isOpenPalm: false,
      palmRotationDelta: 0,
      pinchTriggered: false,
      isPinching: false,
      spiralProgress: 0,
      spiralTriggered: false,
      label: '手部已识别',
    };
  }
}

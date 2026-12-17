import { ChristmasTreeScene } from './scene.js';
import { GestureController } from './gestures.js';
import { HandTracker } from './handTracker.js';
import { ChristmasAudioEngine } from './audio.js';

const isMobileDevice =
  window.matchMedia('(pointer: coarse)').matches ||
  /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  Math.min(window.innerWidth, window.innerHeight) < 620;

const canvas = document.getElementById('scene-canvas');
const videoEl = document.getElementById('camera-video');
const statusPill = document.getElementById('status-pill');
const statusText = document.getElementById('status-text');
const handHud = document.getElementById('hand-hud');
const handHudCtx = handHud ? handHud.getContext('2d') : null;
const photoInput = document.getElementById('photo-input');

const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
const FINGERTIPS = [4, 8, 12, 16, 20];

let hudShowingIdleRing = false;

function renderHandHud(landmarks, g) {
  if (!handHudCtx || !handHud || handHud.hidden) return;
  const w = handHud.width;
  const h = handHud.height;

  if (!landmarks || landmarks.length < 21) {
    if (hudShowingIdleRing) return;
    hudShowingIdleRing = true;
    handHudCtx.clearRect(0, 0, w, h);
    // Subtle guide ring when waiting for hand to enter front camera view
    handHudCtx.strokeStyle = 'rgba(126, 214, 255, 0.25)';
    handHudCtx.lineWidth = 1.2;
    handHudCtx.beginPath();
    handHudCtx.arc(w * 0.5, h * 0.5, 16, 0, Math.PI * 2);
    handHudCtx.stroke();
    return;
  }

  hudShowingIdleRing = false;
  handHudCtx.clearRect(0, 0, w, h);

  // Draw glowing index spiral trail when tracing spiral-up gesture
  if (gestures.spiralTrail.length > 1) {
    handHudCtx.strokeStyle = 'rgba(180, 240, 255, 0.85)';
    handHudCtx.lineWidth = 2.2;
    handHudCtx.beginPath();
    for (let i = 0; i < gestures.spiralTrail.length; i++) {
      const pt = gestures.spiralTrail[i];
      const px = pt.x * w;
      const py = pt.y * h;
      if (i === 0) handHudCtx.moveTo(px, py);
      else handHudCtx.lineTo(px, py);
    }
    handHudCtx.stroke();
  }

  // Draw mirrored hand skeleton bones
  const boneColor = g.isFist
    ? 'rgba(105, 185, 255, 0.92)'
    : g.isOpenPalm
      ? 'rgba(145, 232, 255, 0.95)'
      : g.isPinching
        ? 'rgba(255, 224, 132, 0.95)'
        : 'rgba(120, 212, 255, 0.85)';

  handHudCtx.strokeStyle = boneColor;
  handHudCtx.lineWidth = 1.8;
  handHudCtx.lineCap = 'round';
  handHudCtx.beginPath();
  for (let i = 0; i < HAND_BONES.length; i++) {
    const a = landmarks[HAND_BONES[i][0]];
    const b = landmarks[HAND_BONES[i][1]];
    handHudCtx.moveTo((1 - a.x) * w, a.y * h);
    handHudCtx.lineTo((1 - b.x) * w, b.y * h);
  }
  handHudCtx.stroke();

  // Draw joint dots & bright fingertips
  for (let i = 0; i < 21; i++) {
    const lm = landmarks[i];
    const x = (1 - lm.x) * w;
    const y = lm.y * h;
    const isTip = FINGERTIPS.includes(i);
    handHudCtx.fillStyle = isTip ? '#ffffff' : 'rgba(130, 220, 255, 0.82)';
    handHudCtx.beginPath();
    handHudCtx.arc(x, y, isTip ? 2.8 : 1.6, 0, Math.PI * 2);
    handHudCtx.fill();
  }

  // Highlight pinch ring between thumb & index tip
  if (g.isPinching) {
    const mx = (1 - (landmarks[4].x + landmarks[8].x) * 0.5) * w;
    const my = ((landmarks[4].y + landmarks[8].y) * 0.5) * h;
    handHudCtx.strokeStyle = '#ffe082';
    handHudCtx.lineWidth = 2;
    handHudCtx.beginPath();
    handHudCtx.arc(mx, my, 8, 0, Math.PI * 2);
    handHudCtx.stroke();
  }
}
const photoBadge = document.getElementById('photo-badge');

const btnPhoto = document.getElementById('btn-photo');
const btnCamera = document.getElementById('btn-camera');
const btnMusic = document.getElementById('btn-music');
const btnFullscreen = document.getElementById('btn-fullscreen');
const iconFsEnter = document.getElementById('icon-fs-enter');
const iconFsExit = document.getElementById('icon-fs-exit');

let statusLockUntil = 0;
function setStatus(text, { mode = 'idle', holdMs = 0 } = {}) {
  const now = performance.now();
  if (holdMs === 0 && now < statusLockUntil) return;
  if (holdMs > 0) statusLockUntil = now + holdMs;
  statusText.textContent = text;
  statusPill.dataset.mode = mode;
}

// --- Core subsystems ---
const audio = new ChristmasAudioEngine({ isMobile: isMobileDevice });
const gestures = new GestureController();
const tracker = new HandTracker(videoEl, { isMobile: isMobileDevice });

const scene = new ChristmasTreeScene(canvas, {
  isMobile: isMobileDevice,
  onPhotoFocused: (idx, total) => {
    if (idx >= 0) {
      setStatus(`照片 ${idx + 1} / ${total}`, { mode: 'active', holdMs: 1400 });
    }
  },
  onStarLit: () => {
    audio.playCelebrationChime();
    setStatus('星光点亮 · 圣诞雪橇飞过', { mode: 'celebrate', holdMs: 3600 });
  },
});

// --- Photo Upload ---
function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片读取失败'));
    };
    img.src = url;
  });
}

btnPhoto.addEventListener('click', () => {
  photoInput.click();
});

photoInput.addEventListener('change', async () => {
  const files = Array.from(photoInput.files || []).filter((f) => f.type.startsWith('image/'));
  photoInput.value = '';
  if (files.length === 0) return;

  let added = 0;
  for (const file of files) {
    try {
      const img = await loadImageFile(file);
      scene.addPhotoImage(img);
      added += 1;
    } catch {
      // Skip unreadable file without breaking remaining uploads
    }
  }

  const total = scene.getPhotoCount();
  if (total > 0) {
    photoBadge.textContent = String(total);
    photoBadge.hidden = false;
  }
  if (added > 0) {
    setStatus(`已挂上 ${total} 张圆形相片`, { mode: 'active', holdMs: 2400 });
  }
});

// --- Camera & Gesture Toggle ---
let cameraBusy = false;

function cleanupGestureInteraction(reasonText = '触控模式 · 拖动旋转 / 点击照片') {
  gestures.reset();
  scene.setScatter(false);
  scene.setRotationPaused(false);
  scene.setLiveSpiralPreview(0);
  hudShowingIdleRing = false;
  if (handHud) handHud.hidden = true;
  if (handHudCtx && handHud) handHudCtx.clearRect(0, 0, handHud.width, handHud.height);
  setStatus(reasonText, { mode: 'idle', holdMs: 1800 });
}

btnCamera.addEventListener('click', async () => {
  if (cameraBusy) return;

  if (tracker.active) {
    tracker.stop();
    btnCamera.classList.remove('active');
    btnCamera.setAttribute('aria-pressed', 'false');
    cleanupGestureInteraction('摄像头已关闭 · 触控可用');
    return;
  }

  const support = HandTracker.checkCameraSupport();
  if (!support.ok) {
    setStatus(support.reason, { mode: 'warn', holdMs: 5000 });
    return;
  }

  cameraBusy = true;
  btnCamera.disabled = true;
  try {
    await tracker.start((msg) => setStatus(msg, { mode: 'loading', holdMs: 1200 }));
    gestures.reset();
    btnCamera.classList.add('active');
    btnCamera.setAttribute('aria-pressed', 'true');
    if (handHud) {
      handHud.hidden = false;
      renderHandHud(null, { isFist: false, isOpenPalm: false, isPinching: false });
    }
    setStatus('手势已开启 · 等待手部进入画面', { mode: 'active', holdMs: 2200 });
  } catch (err) {
    tracker.stop();
    btnCamera.classList.remove('active');
    btnCamera.setAttribute('aria-pressed', 'false');
    setStatus(err?.message || '摄像头启动失败', { mode: 'warn', holdMs: 5200 });
  } finally {
    cameraBusy = false;
    btnCamera.disabled = false;
  }
});

// --- Music Toggle (AudioContext initialized & resumed synchronously inside click handler for iOS) ---
btnMusic.addEventListener('click', () => {
  const playing = audio.toggle();
  btnMusic.classList.toggle('active', playing);
  btnMusic.setAttribute('aria-pressed', String(playing));
  setStatus(playing ? '圣诞音乐播放中' : '音乐已暂停', {
    mode: playing ? 'active' : 'idle',
    holdMs: 1600,
  });
});

// --- Fullscreen API with automatic Immersive Mode fallback (iOS Safari safe) ---
const docEl = document.documentElement;
const supportsNativeFullscreen = Boolean(
  (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
    (typeof docEl.requestFullscreen === 'function' || typeof docEl.webkitRequestFullscreen === 'function')
);

let immersiveActive = false;

function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function updateFullscreenButtonUI() {
  const active = Boolean(getFullscreenElement()) || immersiveActive;
  btnFullscreen.classList.toggle('active', active);
  btnFullscreen.setAttribute('aria-pressed', String(active));
  iconFsEnter.style.display = active ? 'none' : '';
  iconFsExit.style.display = active ? '' : 'none';
  btnFullscreen.title = supportsNativeFullscreen
    ? active
      ? '退出全屏'
      : '全屏'
    : active
      ? '退出沉浸模式'
      : '沉浸模式';
}

function toggleImmersiveMode() {
  immersiveActive = !immersiveActive;
  document.body.classList.toggle('immersive', immersiveActive);
  updateFullscreenButtonUI();
  if (!immersiveActive) {
    setStatus('已显示控件', { mode: 'idle', holdMs: 1200 });
  }
}

btnFullscreen.addEventListener('click', async () => {
  if (immersiveActive) {
    toggleImmersiveMode();
    return;
  }
  if (!supportsNativeFullscreen) {
    toggleImmersiveMode();
    return;
  }

  try {
    if (getFullscreenElement()) {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFn) {
        await Promise.race([
          Promise.resolve(exitFn.call(document)),
          new Promise((r) => setTimeout(r, 250)),
        ]);
      }
    } else {
      const reqFn = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
      if (reqFn) {
        await Promise.race([
          Promise.resolve(reqFn.call(docEl)),
          new Promise((r) => setTimeout(r, 250)),
        ]);
      }
      // Degrade cleanly to Immersive Mode if an embedded WebView hangs or ignores requestFullscreen.
      if (!getFullscreenElement()) {
        toggleImmersiveMode();
        return;
      }
    }
  } catch {
    // Some mobile WebViews advertise fullscreenEnabled but reject at runtime; degrade safely.
    toggleImmersiveMode();
    return;
  } finally {
    updateFullscreenButtonUI();
  }
});

document.addEventListener('fullscreenchange', updateFullscreenButtonUI);
document.addEventListener('webkitfullscreenchange', updateFullscreenButtonUI);
updateFullscreenButtonUI();

// --- Unified Touch & Mouse Fallback Controls (single-finger rotate, pinch zoom, tap photo) ---
const activePointers = new Map();
let primaryTapCandidate = null;
let lastPinchDist = 0;

function getTwoPointerDist() {
  const pts = Array.from(activePointers.values());
  if (pts.length < 2) return 0;
  return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 1) {
    primaryTapCandidate = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      moved: 0,
    };
    lastPinchDist = 0;
  } else if (activePointers.size === 2) {
    primaryTapCandidate = null;
    lastPinchDist = getTwoPointerDist();
  }
});

canvas.addEventListener('pointermove', (e) => {
  const prev = activePointers.get(e.pointerId);
  if (!prev) return;

  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  prev.x = e.clientX;
  prev.y = e.clientY;

  if (activePointers.size === 1) {
    if (primaryTapCandidate && primaryTapCandidate.id === e.pointerId) {
      primaryTapCandidate.moved += Math.hypot(dx, dy);
    }
    // Single-finger drag / mouse drag rotates tree smoothly
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(320, window.innerHeight);
    scene.addRotationImpulse((dx / w) * 4.8);
    scene.addCameraPitch((dy / h) * 1.15);
  } else if (activePointers.size === 2) {
    // Two-finger pinch zooms smoothly
    const dist = getTwoPointerDist();
    if (lastPinchDist > 8 && dist > 8) {
      scene.adjustZoom(lastPinchDist / dist);
    }
    lastPinchDist = dist;
  }
});

function handlePointerEnd(e) {
  const wasPrimaryTap = primaryTapCandidate && primaryTapCandidate.id === e.pointerId;
  const tapSnapshot = wasPrimaryTap ? primaryTapCandidate : null;

  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) lastPinchDist = 0;
  if (wasPrimaryTap) primaryTapCandidate = null;

  if (
    tapSnapshot &&
    tapSnapshot.moved < 12 &&
    performance.now() - tapSnapshot.startTime < 420
  ) {
    const result = scene.handleTap(e.clientX, e.clientY);
    if (result === 'dismissed') {
      setStatus('照片已放回树上', { mode: 'idle', holdMs: 1200 });
    }
  }
}

canvas.addEventListener('pointerup', handlePointerEnd);
canvas.addEventListener('pointercancel', handlePointerEnd);

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.08 : 0.92;
    scene.adjustZoom(factor);
  },
  { passive: false }
);

// --- Responsive Resize (handles mobile address bar & orientation changes) ---
function handleResize() {
  const w = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  scene.resize(w, h);
}

window.addEventListener('resize', handleResize);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleResize);
}

// Pause render loop & suspend audio when tab/app is backgrounded to keep mobile cool and save battery.
let rafId = null;

function startLoop() {
  if (rafId === null) {
    scene.clock.getDelta();
    rafId = requestAnimationFrame(animate);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    audio.setBackgroundPaused(true);
    if (tracker.active) {
      gestures.reset();
      scene.setRotationPaused(false);
      scene.setLiveSpiralPreview(0);
    }
  } else {
    audio.setBackgroundPaused(false);
    startLoop();
  }
});

// --- Gesture -> Scene State Application ---
function applyGestureOutput(g, isLowLight) {
  if (g.spiralTriggered) {
    scene.setLiveSpiralPreview(0);
    scene.setRotationPaused(false);
    scene.triggerSpiralUpShow();
    setStatus('螺旋上升 · 汇聚点亮星光', { mode: 'celebrate', holdMs: 2800 });
    return;
  }

  if (g.isFist) {
    scene.dismissFocusedPhoto();
    scene.setScatter(false);
    scene.setRotationPaused(true);
    scene.setLiveSpiralPreview(0);
    setStatus(isLowLight ? `${g.label} (暗光缓冲)` : g.label, { mode: 'active' });
    return;
  }

  scene.setRotationPaused(false);

  if (g.pinchTriggered) {
    if (scene.getPhotoCount() === 0) {
      setStatus('捏合切换：请先上传照片', { mode: 'warn', holdMs: 2200 });
    } else {
      const idx = scene.cycleNextPhoto();
      setStatus(`捏合 · 照片 ${idx + 1} / ${scene.getPhotoCount()}`, { mode: 'active', holdMs: 1800 });
    }
    return;
  }

  if (g.isOpenPalm) {
    scene.dismissFocusedPhoto();
    scene.setScatter(true);
    scene.setLiveSpiralPreview(0);
    if (g.palmRotationDelta !== 0) {
      scene.addRotationImpulse(g.palmRotationDelta);
    }
    setStatus(g.label, { mode: 'active' });
    return;
  }

  if (g.gesture === 'index_pointing') {
    scene.setScatter(false);
    scene.setLiveSpiralPreview(g.spiralProgress);
    setStatus(g.label, { mode: g.spiralProgress > 0.15 ? 'active' : 'idle' });
    return;
  }

  scene.setLiveSpiralPreview(0);
  if (g.isPinching) {
    setStatus(g.label, { mode: 'active' });
  } else if (g.hasHand) {
    setStatus(g.label, { mode: 'idle' });
  } else {
    setStatus(isLowLight ? '等待手势（暗光环境）' : '等待手势', { mode: 'idle' });
  }
}

// --- Main Render + Pipelined Hand Inference Loop ---
function animate(nowMs) {
  rafId = requestAnimationFrame(animate);

  // Render first so mobile GPU starts rasterizing while CPU runs throttled MediaPipe inference concurrently.
  scene.update();

  if (tracker.active) {
    if (isMobileDevice) {
      tracker.baseIntervalMs = scene.isSpiralClimaxActive() ? 180 : 70;
    }
    const det = tracker.detect(nowMs);
    if (det.updated) {
      const g = gestures.update(det.landmarks, nowMs, { isLowLight: det.isLowLight });
      renderHandHud(det.landmarks, g);
      applyGestureOutput(g, det.isLowLight);
    }
  }
}

// Expose minimal verification handle for automated testing without adding UI clutter.
window.__TREE_APP__ = {
  scene,
  gestures,
  audio,
  tracker,
  applyLandmarks(landmarks, nowMs = performance.now(), opts = {}) {
    const g = gestures.update(landmarks, nowMs, opts);
    applyGestureOutput(g, Boolean(opts.isLowLight));
    return g;
  },
  isMobile: isMobileDevice,
  supportsNativeFullscreen,
};

setStatus('就绪 · 可触屏旋转或开启手势', { mode: 'idle' });
startLoop();

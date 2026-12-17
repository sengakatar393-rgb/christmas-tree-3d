// MediaPipe Hand Landmarker wrapper with local WASM/model loading, fast CDN mirror on GitHub Pages,
// streaming download progress, CacheStorage caching, mobile CPU delegate safety, and low-light fallback.

const BUNDLE_PATH = './vision_bundle.js';
const LOCAL_WASM_BASE = new URL('.', import.meta.url).href.replace(/\/$/, '');
const LOCAL_MODEL_URL = new URL('./hand_landmarker.task', import.meta.url).href;

const GH_PAGES_MIRRORS = [
  'https://fastly.jsdelivr.net/gh/sengakatar393-rgb/christmas-tree-3d@main',
  'https://cdn.jsdelivr.net/gh/sengakatar393-rgb/christmas-tree-3d@main',
];

const MODEL_CACHE_NAME = 'christmas-tree-mp-v1';

function isGitHubPagesHost() {
  return typeof location !== 'undefined' && location.hostname.endsWith('.github.io');
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}超时`)), ms);
    }),
  ]);
}

async function fetchModelBufferWithProgress(urls, onProgress) {
  // 1) Check CacheStorage first for instant repeat startup on mobile.
  const cacheKey = 'hand_landmarker.task';
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(cacheKey);
      if (cached) {
        if (onProgress) onProgress(100);
        return new Uint8Array(await cached.arrayBuffer());
      }
    } catch {
      // CacheStorage unavailable in private mode; continue with network fetch.
    }
  }

  let lastErr = null;
  for (const url of urls) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000);
    try {
      const resp = await fetch(url, { signal: controller.signal, mode: 'cors' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      const total = Number(resp.headers.get('content-length') || 0);
      let buffer;

      if (resp.body && typeof resp.body.getReader === 'function') {
        const reader = resp.body.getReader();
        const chunks = [];
        let loaded = 0;
        let lastPct = -1;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.byteLength;
          if (total > 0 && onProgress) {
            const pct = Math.min(99, Math.round((loaded / total) * 100));
            if (pct !== lastPct) {
              lastPct = pct;
              onProgress(pct);
            }
          }
        }
        buffer = new Uint8Array(loaded);
        let offset = 0;
        for (const chunk of chunks) {
          buffer.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        buffer = new Uint8Array(await resp.arrayBuffer());
      }

      clearTimeout(timeoutId);
      if (onProgress) onProgress(100);

      // Save to CacheStorage for instant next visit.
      if (typeof caches !== 'undefined') {
        caches
          .open(MODEL_CACHE_NAME)
          .then((cache) =>
            cache.put(
              cacheKey,
              new Response(buffer, { headers: { 'Content-Type': 'application/octet-stream' } })
            )
          )
          .catch(() => {});
      }
      return buffer;
    } catch (err) {
      clearTimeout(timeoutId);
      lastErr = err;
    }
  }
  throw new Error(`手势模型下载失败: ${lastErr?.message || '网络超时'}`);
}

export class HandTracker {
  constructor(videoEl, { isMobile = false } = {}) {
    this.video = videoEl;
    this.isMobile = isMobile;
    this.landmarker = null;
    this.initPromise = null;
    this.stream = null;
    this.active = false;

    // Mobile throttled to ~15fps base and adapted to inference cost so WebGL never stutters.
    this.baseIntervalMs = isMobile ? 65 : 33;
    this.minIntervalMs = this.baseIntervalMs;
    this.lastDetectMs = 0;
    this.lastVideoTime = -1;
    this.lastVideoTs = 0;

    // Lightweight low-light sampling (tiny 32x24 buffer every ~1.8s, zero full-res per-pixel loops)
    this.isLowLight = false;
    this.lastLumaCheckMs = 0;
    this.consecutiveMisses = 0;
    this.lastBoostMs = 0;

    this._lumaCanvas = document.createElement('canvas');
    this._lumaCanvas.width = 32;
    this._lumaCanvas.height = 24;
    this._lumaCtx = this._lumaCanvas.getContext('2d', { willReadFrequently: true });

    this._boostCanvas = document.createElement('canvas');
    this._boostCanvas.width = 320;
    this._boostCanvas.height = 240;
    this._boostCtx = this._boostCanvas.getContext('2d');
    this._supportsCanvasFilter = Boolean(this._boostCtx && 'filter' in this._boostCtx);
  }

  static checkCameraSupport() {
    if (!window.isSecureContext) {
      return {
        ok: false,
        reason: '摄像头需要 HTTPS 安全上下文（手机局域网请使用 https:// 访问）',
      };
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      return {
        ok: false,
        reason: '当前浏览器不支持摄像头接口，请使用触屏/鼠标操作',
      };
    }
    return { ok: true, reason: '' };
  }

  async _ensureLandmarker(onStatus = null) {
    if (this.landmarker) return this.landmarker;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      if (onStatus) onStatus('正在加载手势脚本...');
      let FilesetResolver;
      let HandLandmarker;
      try {
        const mod = await withTimeout(import(BUNDLE_PATH), 15000, '手势脚本加载');
        FilesetResolver = mod.FilesetResolver;
        HandLandmarker = mod.HandLandmarker;
      } catch (err) {
        this.initPromise = null;
        throw new Error(`本地 MediaPipe 脚本加载失败 (${BUNDLE_PATH}): ${err?.message || err}`);
      }

      // On GitHub Pages, prefer China-fast jsDelivr mirrors of this exact repo before falling back to raw github.io.
      const wasmBases = isGitHubPagesHost() ? [...GH_PAGES_MIRRORS, LOCAL_WASM_BASE] : [LOCAL_WASM_BASE];
      const modelUrls = isGitHubPagesHost()
        ? [...GH_PAGES_MIRRORS.map((b) => `${b}/hand_landmarker.task`), LOCAL_MODEL_URL]
        : [LOCAL_MODEL_URL];

      if (onStatus) onStatus('正在下载手势模型 0%...');
      let modelAssetBuffer;
      try {
        modelAssetBuffer = await fetchModelBufferWithProgress(modelUrls, (pct) => {
          if (onStatus) onStatus(`正在下载手势模型 ${pct}%...`);
        });
      } catch (err) {
        this.initPromise = null;
        throw err;
      }

      const commonOpts = {
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.48,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      };

      // On mobile WebViews (WeChat/Baidu/iOS Safari), Three.js already holds a WebGL context;
      // CPU SIMD WASM avoids dual-WebGL context hangs and runs smoothly at ~18fps.
      const delegates = this.isMobile ? ['CPU'] : ['GPU', 'CPU'];
      let initErr = null;

      outer: for (let bIdx = 0; bIdx < wasmBases.length; bIdx++) {
        const base = wasmBases[bIdx];
        if (onStatus) onStatus(bIdx === 0 ? '正在加载手势引擎...' : '正在切换备用节点加载引擎...');
        let vision;
        try {
          vision = await FilesetResolver.forVisionTasks(base);
        } catch (err) {
          initErr = err;
          continue;
        }

        for (let dIdx = 0; dIdx < delegates.length; dIdx++) {
          const delegate = delegates[dIdx];
          const isLastAttempt = bIdx === wasmBases.length - 1 && dIdx === delegates.length - 1;
          try {
            this.landmarker = await withTimeout(
              HandLandmarker.createFromOptions(vision, {
                ...commonOpts,
                baseOptions: {
                  modelAssetBuffer: isLastAttempt ? modelAssetBuffer : modelAssetBuffer.slice(),
                  delegate,
                },
              }),
              40000,
              '手势引擎初始化'
            );
            break outer;
          } catch (err) {
            initErr = err;
          }
        }
      }

      if (!this.landmarker) {
        this.initPromise = null;
        throw new Error(`手势引擎初始化失败: ${initErr?.message || initErr}`);
      }

      return this.landmarker;
    })();

    return this.initPromise;
  }

  async start(onStatus = null) {
    const check = HandTracker.checkCameraSupport();
    if (!check.ok) {
      throw new Error(check.reason);
    }

    if (this.active) return;

    if (onStatus) onStatus('正在请求前置摄像头...');
    // Use 320x240 @ 15fps on mobile (MediaPipe resizes to 224x224 internally; cuts camera decode & phone heat!)
    const videoConstraints = this.isMobile
      ? {
          facingMode: { ideal: 'user' },
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 15, max: 20 },
        }
      : {
          facingMode: { ideal: 'user' },
          width: { ideal: 640 },
          height: { ideal: 480 },
        };
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
    } catch (primaryErr) {
      // Fallback for mobile browsers with strict constraint handling
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
      } catch {
        if (primaryErr?.name === 'NotAllowedError' || primaryErr?.name === 'PermissionDeniedError') {
          throw new Error('未获得摄像头权限，请在浏览器设置中允许访问');
        }
        if (primaryErr?.name === 'NotFoundError' || primaryErr?.name === 'DevicesNotFoundError') {
          throw new Error('未检测到可用摄像头');
        }
        throw new Error(`摄像头开启失败: ${primaryErr?.message || '未知错误'}`);
      }
    }

    this.stream = stream;
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    this.video.srcObject = stream;

    try {
      await this.video.play();
    } catch (playErr) {
      this.stop();
      throw new Error(`视频流播放失败: ${playErr?.message || playErr}`);
    }

    try {
      await this._ensureLandmarker(onStatus);
    } catch (modelErr) {
      this.stop();
      throw modelErr;
    }

    this.active = true;
    this.lastDetectMs = 0;
    this.lastVideoTime = -1;
    this.consecutiveMisses = 0;
    this.isLowLight = false;
  }

  stop() {
    this.active = false;
    this.consecutiveMisses = 0;
    this.isLowLight = false;
    this.lastVideoTime = -1;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // noop
        }
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
    }
  }

  _sampleLowLight(nowMs) {
    if (nowMs - this.lastLumaCheckMs < 1800) return;
    this.lastLumaCheckMs = nowMs;
    if (!this._lumaCtx || this.video.readyState < 2) return;

    try {
      this._lumaCtx.drawImage(this.video, 0, 0, 32, 24);
      const data = this._lumaCtx.getImageData(0, 0, 32, 24).data;
      let sum = 0;
      // Sample every 2nd pixel (384 ops total — <0.05ms even on mobile)
      for (let i = 0; i < data.length; i += 8) {
        sum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      }
      const avgLuma = sum / (data.length / 8);
      this.isLowLight = avgLuma < 54;
    } catch {
      // Ignore transient frame read error
    }
  }

  // Returns { updated: boolean, landmarks: Array|null, isLowLight: boolean }
  detect(nowMs) {
    if (!this.active || !this.landmarker || !this.video || this.video.readyState < 2) {
      return { updated: false, landmarks: null, isLowLight: this.isLowLight };
    }
    if (this.video.videoWidth === 0 || this.video.videoHeight === 0) {
      return { updated: false, landmarks: null, isLowLight: this.isLowLight };
    }
    if (nowMs - this.lastDetectMs < Math.max(this.minIntervalMs, this.baseIntervalMs)) {
      return { updated: false, landmarks: null, isLowLight: this.isLowLight };
    }
    if (this.video.currentTime === this.lastVideoTime) {
      return { updated: false, landmarks: null, isLowLight: this.isLowLight };
    }

    this.lastDetectMs = nowMs;
    this.lastVideoTime = this.video.currentTime;
    this._sampleLowLight(nowMs);

    // MediaPipe requires strictly increasing timestamps in VIDEO mode.
    const ts = Math.max(Math.round(nowMs), this.lastVideoTs + 1);
    this.lastVideoTs = ts;

    let landmarks = null;
    const detectStart = performance.now();
    try {
      // Always prefer raw video frame first (zero copy, highest FPS).
      const result = this.landmarker.detectForVideo(this.video, ts);
      if (result?.landmarks && result.landmarks.length > 0) {
        landmarks = result.landmarks[0];
        this.consecutiveMisses = 0;
      } else {
        this.consecutiveMisses += 1;
        // Only apply lightweight GPU-filtered low-light boost when dark AND raw frame repeatedly missed.
        if (
          this.isLowLight &&
          this._supportsCanvasFilter &&
          this.consecutiveMisses >= 4 &&
          nowMs - this.lastBoostMs >= 160
        ) {
          this.lastBoostMs = nowMs;
          this._boostCtx.filter = 'brightness(1.7) contrast(1.25)';
          this._boostCtx.drawImage(this.video, 0, 0, 320, 240);
          this._boostCtx.filter = 'none';
          const ts2 = this.lastVideoTs + 1;
          this.lastVideoTs = ts2;
          const boosted = this.landmarker.detectForVideo(this._boostCanvas, ts2);
          if (boosted?.landmarks && boosted.landmarks.length > 0) {
            landmarks = boosted.landmarks[0];
            this.consecutiveMisses = 0;
          }
        }
      }
    } catch {
      // Recover cleanly on transient inference error without crashing render loop.
      landmarks = null;
    }

    // Adapt interval so synchronous inference never consumes more than ~35% of the frame budget on mobile.
    const detectCost = performance.now() - detectStart;
    if (this.isMobile) {
      this.minIntervalMs = Math.min(220, Math.max(this.baseIntervalMs, detectCost * 2.2));
    }

    return { updated: true, landmarks, isLowLight: this.isLowLight };
  }
}

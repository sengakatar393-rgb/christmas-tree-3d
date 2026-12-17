// MediaPipe Hand Landmarker wrapper with local WASM/model loading, mobile front camera,
// FPS throttling, secure-context guard, and lightweight low-light fallback.

const BUNDLE_PATH = './vision_bundle.js';
const WASM_BASE_PATH = new URL('.', import.meta.url).href.replace(/\/$/, '');
const MODEL_ASSET_PATH = new URL('./hand_landmarker.task', import.meta.url).href;

export class HandTracker {
  constructor(videoEl, { isMobile = false } = {}) {
    this.video = videoEl;
    this.isMobile = isMobile;
    this.landmarker = null;
    this.initPromise = null;
    this.stream = null;
    this.active = false;

    // Mobile throttled to ~18fps (55ms) so gesture inference never starves WebGL rendering.
    this.minIntervalMs = isMobile ? 55 : 33;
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

  async _ensureLandmarker() {
    if (this.landmarker) return this.landmarker;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      let FilesetResolver;
      let HandLandmarker;
      try {
        const mod = await import(BUNDLE_PATH);
        FilesetResolver = mod.FilesetResolver;
        HandLandmarker = mod.HandLandmarker;
      } catch (err) {
        this.initPromise = null;
        throw new Error(`本地 MediaPipe 脚本加载失败 (${BUNDLE_PATH}): ${err?.message || err}`);
      }

      let vision;
      try {
        vision = await FilesetResolver.forVisionTasks(WASM_BASE_PATH);
      } catch (err) {
        this.initPromise = null;
        throw new Error(`本地 MediaPipe WASM 加载失败 (${WASM_BASE_PATH}): ${err?.message || err}`);
      }

      const baseOptions = {
        modelAssetPath: MODEL_ASSET_PATH,
        delegate: 'GPU',
      };

      const config = {
        baseOptions,
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.48,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      };

      try {
        this.landmarker = await HandLandmarker.createFromOptions(vision, config);
      } catch {
        // Fallback cleanly to CPU delegate if GPU delegate is unavailable on device
        try {
          this.landmarker = await HandLandmarker.createFromOptions(vision, {
            ...config,
            baseOptions: { modelAssetPath: MODEL_ASSET_PATH, delegate: 'CPU' },
          });
        } catch (cpuErr) {
          this.initPromise = null;
          throw new Error(`本地手势模型加载失败 (${MODEL_ASSET_PATH}): ${cpuErr?.message || cpuErr}`);
        }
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
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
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

    if (onStatus) onStatus('正在加载本地手势模型...');
    try {
      await this._ensureLandmarker();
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
    if (nowMs - this.lastDetectMs < this.minIntervalMs) {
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
          nowMs - this.lastBoostMs >= 140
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

    return { updated: true, landmarks, isLowLight: this.isLowLight };
  }
}

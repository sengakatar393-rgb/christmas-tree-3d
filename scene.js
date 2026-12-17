import * as THREE from './three.module.min.js';

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Reusable scratch objects (zero per-frame allocations).
const _dummy = new THREE.Object3D();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

function createGlowTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(120,210,255,0.52)', outer = 'rgba(40,120,255,0.1)') {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.24, mid);
  g.addColorStop(0.6, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createStarFlareTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const half = size / 2;

  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.68);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.2, 'rgba(195,240,255,0.88)');
  core.addColorStop(0.52, 'rgba(72,175,255,0.22)');
  core.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(half, half);
  const rays = [
    { angle: 0, len: half * 0.97, w: 5.5, alpha: 0.95 },
    { angle: Math.PI / 2, len: half * 0.97, w: 5.5, alpha: 0.95 },
    { angle: Math.PI / 4, len: half * 0.62, w: 3.0, alpha: 0.65 },
    { angle: -Math.PI / 4, len: half * 0.62, w: 3.0, alpha: 0.65 },
  ];
  for (const r of rays) {
    ctx.save();
    ctx.rotate(r.angle);
    const rg = ctx.createLinearGradient(-r.len, 0, r.len, 0);
    rg.addColorStop(0, 'rgba(120,210,255,0)');
    rg.addColorStop(0.5, `rgba(240,250,255,${r.alpha})`);
    rg.addColorStop(1, 'rgba(120,210,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(0, 0, r.len, r.w, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createSnowflakeTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const half = size / 2;

  const halo = ctx.createRadialGradient(half, half, 2, half, half, half * 0.92);
  halo.addColorStop(0, 'rgba(255,255,255,0.98)');
  halo.addColorStop(0.32, 'rgba(205,236,255,0.48)');
  halo.addColorStop(0.75, 'rgba(125,195,255,0.08)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(half, half);
  ctx.strokeStyle = 'rgba(245,252,255,0.96)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -half * 0.78);
    ctx.stroke();

    ctx.lineWidth = 2.1;
    for (const [yPos, branchLen] of [
      [-half * 0.34, half * 0.22],
      [-half * 0.56, half * 0.17],
    ]) {
      ctx.beginPath();
      ctx.moveTo(0, yPos);
      ctx.lineTo(-branchLen * 0.72, yPos - branchLen * 0.65);
      ctx.moveTo(0, yPos);
      ctx.lineTo(branchLen * 0.72, yPos - branchLen * 0.65);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createPhotoMedallionTexture(image) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const half = size / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(half, half, half - 4, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;
  const side = Math.min(iw, ih);
  const sx = (iw - side) * 0.5;
  const sy = (ih - side) * 0.5;
  ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size);

  const vig = ctx.createRadialGradient(half, half, half * 0.64, half, half, half);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.88, 'rgba(16,12,0,0.12)');
  vig.addColorStop(1, 'rgba(255,218,125,0.4)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createStarGeometry(outerR = 0.42, innerR = 0.18, depth = 0.12) {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geom.center();
  return geom;
}

// Sculpted layered Christmas tree silhouette radius at normalized height h in [0..1].
function treeRadiusAt(h) {
  const profile = Math.pow(1 - h, 0.92) * 2.28;
  // 8 tiered scalloped evergreen whorls so the particle silhouette reads unmistakably as a pine tree.
  const tiers = 8.0;
  const tierPos = (h * tiers) % 1;
  const tierFlare = 0.78 + 0.32 * Math.pow(1 - tierPos, 0.72);
  return Math.max(0.05, profile * lerp(1.0, tierFlare, 1 - h * 0.45));
}

// Shared GPU vertex/fragment shader for silky 60fps morphing, scatter galaxy swirl, and spiral-up vortex.
const PARTICLE_VERT = `
  attribute vec3 aScatterPos;
  attribute float aSize;
  attribute float aPhase;
  attribute float aNormH;
  varying vec3 vColor;
  varying float vAlpha;

  uniform float uTime;
  uniform float uScatter;
  uniform float uPixelRatio;
  uniform float uBoost;
  uniform float uSpiralActive;
  uniform float uSpiralWave;
  uniform float uWaveMix;
  uniform float uMaxPointSize;

  void main() {
    vColor = color;
    float sc = uScatter;

    // Gentle independent rotation when scattered into a starfield
    float swirlAngle = sc * uTime * 0.24;
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    vec3 rotScatter = vec3(
      aScatterPos.x * cs - aScatterPos.z * sn,
      aScatterPos.y,
      aScatterPos.x * sn + aScatterPos.z * cs
    );

    vec3 pos = mix(position, rotScatter, sc);

    // Subtle organic crystalline drift
    float floatAmp = mix(0.018, 0.11, sc);
    pos.y += sin(uTime * 1.65 + aPhase) * floatAmp;
    pos.x += cos(uTime * 1.2 + aPhase * 1.3) * floatAmp * 0.45;

    // Spiral-up luminous vortex sweep from tree base to top star
    float spiralBoost = 0.0;
    if (uSpiralActive > 0.01) {
      float dh = uSpiralWave - aNormH;
      if (dh > -0.09 && dh < 0.36) {
        float pull = sin(clamp((dh + 0.09) / 0.45, 0.0, 1.0) * 3.14159265) * uSpiralActive;
        float spin = pull * 2.4;
        float spC = cos(spin);
        float spS = sin(spin);
        vec2 rxz = vec2(pos.x * spC - pos.z * spS, pos.x * spS + pos.z * spC);
        pos.xz = mix(pos.xz, rxz * 0.76, pull * 0.78);
        pos.y += pull * 0.62;
        spiralBoost = pull;
      }
    }

    // Traveling light-wave boost along height when enabled (e.g. aurora ribbons)
    float wave = 0.5 + 0.5 * sin(uTime * 3.2 - aNormH * 15.0 + aPhase * 0.25);
    float twinkle = mix(0.55 + 0.45 * sin(uTime * 3.1 + aPhase), 0.45 + 0.55 * pow(wave, 1.8), uWaveMix);
    vAlpha = clamp(twinkle + spiralBoost * 0.5, 0.28, 1.0);
    vColor = mix(vColor, vec3(0.95, 0.99, 1.0), spiralBoost * 0.72 + wave * uWaveMix * 0.28);

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    float sizeMult = uBoost * (1.0 + spiralBoost * 0.28 + wave * uWaveMix * 0.18);
    gl_PointSize = clamp(aSize * sizeMult * uPixelRatio * (275.0 / max(1.0, -mv.z)), 1.5, uMaxPointSize);
  }
`;

const PARTICLE_FRAG = `
  uniform sampler2D uTex;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uTex, gl_PointCoord);
    if (tex.a < 0.025) discard;
    gl_FragColor = vec4(vColor * (1.12 + 0.48 * vAlpha), tex.a * vAlpha);
  }
`;

export class ChristmasTreeScene {
  constructor(canvas, { isMobile = false, onPhotoFocused = null, onStarLit = null } = {}) {
    this.canvas = canvas;
    this.isMobile = isMobile;
    this.onPhotoFocused = onPhotoFocused;
    this.onStarLit = onStarLit;

    this.treeBottomY = -2.22;
    this.treeHeight = 5.45;
    this.starY = 3.46;

    // Interactive state
    this.targetScatter = 0;
    this.scatter = 0;
    this._needsOrnamentSnap = true;
    this.rotationY = 0;
    this.rotationVelocity = 0;
    this.autoRotatePaused = false;
    this.cameraPitch = 0.04;
    this.targetCameraPitch = 0.04;
    this.baseCameraZ = 11.4;
    this.zoomFactor = 1.0;
    this.targetZoomFactor = 1.0;

    // Spiral-up & celebration state
    this.liveSpiralPreview = 0;
    this.spiralAnim = {
      active: false,
      elapsed: 0,
      duration: 2.85,
      starIgnited: false,
    };
    this.starGlowBoost = 0;
    this.twinkleIntensity = 0;

    // Santa & reindeer sleigh flyby state
    this.sleighAnim = {
      active: false,
      elapsed: 0,
      duration: 7.2,
    };

    // Uploaded photos state
    this.photos = [];
    this.focusedPhotoIndex = -1;
    this.lastFocusedPhotoIndex = -1;
    this.focusTransition = 0;

    this.clock = new THREE.Clock();
    this.elapsedTime = 0;
    this.disposed = false;

    this._initRenderer();
    this._initTextures();
    this._initScene();
    this._initBackdropStars();
    this._initBlueWhiteParticleTree();
    this._initDiamondSparkles();
    this._initAuroraRibbonGarlands();
    this._initRisingFairyMotes();
    this._initBaseFrostRings();
    this._initCrystalOrnaments();
    this._initTopStar();
    this._initSpiralVortex();
    this._initTwinkleStarlight();
    this._initSantaSleigh();
    this._initSnowflakesGPU();
    this._initFocusMedallionRig();

    this.resize(window.innerWidth, window.innerHeight);
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.isMobile,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const maxDpr = this.isMobile ? 1.0 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.toneMapping = this.isMobile ? THREE.LinearToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.isMobile ? 1.16 : 1.24;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
  }

  _initTextures() {
    this.iceGlowTex = createGlowTexture(
      'rgba(255,255,255,1)',
      'rgba(135,220,255,0.56)',
      'rgba(32,120,255,0.12)'
    );
    this.warmGlowTex = createGlowTexture(
      'rgba(255,250,232,1)',
      'rgba(255,214,128,0.5)',
      'rgba(255,175,70,0.08)'
    );
    this.flareTex = createStarFlareTexture();
    this.snowTex = createSnowflakeTexture();
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02040b);
    this.scene.fog = new THREE.FogExp2(0x02050d, 0.018);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 120);
    this.camera.position.set(0, 0.36, this.baseCameraZ);

    // Cool moonlight + crisp crystalline rim lights (also illuminates gold photo bezels & ornaments cleanly)
    const hemi = new THREE.HemisphereLight(0xbce6ff, 0x09162e, 0.72);
    this.scene.add(hemi);

    const keyDir = new THREE.DirectionalLight(0xeef8ff, 1.1);
    keyDir.position.set(5.5, 7.5, 7.5);
    this.scene.add(keyDir);

    const rimDir = new THREE.DirectionalLight(0x4ea8ff, 0.75);
    rimDir.position.set(-6.0, 4.5, -5.0);
    this.scene.add(rimDir);

    this.treeGroup = new THREE.Group();
    this.scene.add(this.treeGroup);

    // Luminous sapphire-cyan inner core light
    this.coreLight = new THREE.PointLight(0x5ec8ff, 2.6, 15, 1.5);
    this.coreLight.position.set(0, 0.3, 0.2);
    this.treeGroup.add(this.coreLight);

    // Dynamic apex star light
    this.starLight = new THREE.PointLight(0xc8f0ff, 3.2, 16, 1.4);
    this.starLight.position.set(0, this.starY, 0);
    this.treeGroup.add(this.starLight);

    // Subtle frosty sapphire ground glow aura
    const floorGeo = new THREE.PlaneGeometry(7.2, 7.2);
    const floorMat = new THREE.MeshBasicMaterial({
      map: this.iceGlowTex,
      color: 0x2b7fff,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.floorHalo = new THREE.Mesh(floorGeo, floorMat);
    this.floorHalo.rotation.x = -Math.PI / 2;
    this.floorHalo.position.set(0, this.treeBottomY - 0.42, 0);
    this.treeGroup.add(this.floorHalo);

    // Soft atmospheric sapphire-cyan core aura sprites (1 sprite on mobile to cut fill-rate overdraw)
    this.coreGlowSprites = [];
    const coreCount = this.isMobile ? 1 : 3;
    for (let i = 0; i < coreCount; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.iceGlowTex,
        color: coreCount === 1 ? 0x3baeff : i === 2 ? 0xc2f2ff : i === 1 ? 0x42b6ff : 0x2072f5,
        transparent: true,
        opacity: coreCount === 1 ? 0.28 : i === 2 ? 0.28 : 0.25,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(0, coreCount === 1 ? this.treeBottomY + 2.5 : this.treeBottomY + 1.2 + i * 1.6, 0);
      const s = coreCount === 1 ? 5.6 : 5.9 - i * 1.2;
      sp.scale.set(s, s, 1);
      this.treeGroup.add(sp);
      this.coreGlowSprites.push(sp);
    }

    this.photoGroup = new THREE.Group();
    this.treeGroup.add(this.photoGroup);
  }

  _initBackdropStars() {
    const count = this.isMobile ? 70 : 260;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const r = 24 + Math.random() * 26;
      const y = -4 + Math.random() * 26;
      pos[i * 3] = Math.cos(theta) * r;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = -14 - Math.abs(Math.sin(theta)) * 24;

      c.setHSL(0.57 + (Math.random() - 0.5) * 0.08, 0.55, 0.76 + Math.random() * 0.24);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.17,
      map: this.iceGlowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.backdropStars = new THREE.Points(geo, mat);
    this.scene.add(this.backdropStars);
  }

  _initBlueWhiteParticleTree() {
    // Rich, dazzling sculpted blue-white crystalline stardust tree — 100% GPU shader animated!
    const count = this.isMobile ? 2400 : 8200;
    const treePos = new Float32Array(count * 3);
    const scatterPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const normH = new Float32Array(count);

    const color = new THREE.Color();
    const goldenAngle = 2.39996323;

    for (let i = 0; i < count; i++) {
      const h = Math.pow(Math.random(), 0.78);
      const maxR = treeRadiusAt(h);

      const isShell = Math.random() < 0.76;
      const radial = isShell ? 0.72 + Math.random() * 0.32 : 0.1 + Math.random() * 0.64;
      const r = maxR * radial;

      const angle = i * goldenAngle + (Math.random() - 0.5) * 0.36;
      const droop = isShell ? -Math.pow(radial, 2.0) * 0.19 * (1 - h * 0.6) : 0;
      const y = this.treeBottomY + h * this.treeHeight + droop;

      treePos[i * 3] = Math.cos(angle) * r;
      treePos[i * 3 + 1] = y;
      treePos[i * 3 + 2] = Math.sin(angle) * r;

      const sr = 3.2 + Math.random() * 6.2;
      const st = Math.random() * Math.PI * 2;
      const sp = Math.acos(2 * Math.random() - 1);
      scatterPos[i * 3] = sr * Math.sin(sp) * Math.cos(st);
      scatterPos[i * 3 + 1] = sr * Math.cos(sp) * 0.78 + 0.3;
      scatterPos[i * 3 + 2] = sr * Math.sin(sp) * Math.sin(st);

      // Luminous sapphire -> electric glacier cyan -> moonlit lavender-ice -> diamond snow white
      if (!isShell) {
        color.setHex(Math.random() < 0.55 ? 0x1b64ec : 0x308eff);
      } else if (radial > 0.92 || h > 0.85) {
        color.setHex(Math.random() < 0.74 ? 0xffffff : 0xdcf7ff);
      } else {
        const pick = Math.random();
        if (pick < 0.32) color.setHex(0x46c4ff); // electric glacier blue
        else if (pick < 0.6) color.setHex(0x88ecff); // crystal ice cyan
        else if (pick < 0.82) color.setHex(0xf2fbff); // diamond white
        else if (pick < 0.93) color.setHex(0x9fb8ff); // cool moonlit periwinkle glint
        else color.setHex(0x2878ff); // deep cobalt
      }

      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = (isShell ? 0.14 + Math.random() * 0.24 : 0.17 + Math.random() * 0.24) * (this.isMobile ? 1.22 : 1.0);
      phases[i] = Math.random() * Math.PI * 2;
      normH[i] = h;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aNormH', new THREE.BufferAttribute(normH, 1));

    this.treeParticleUniforms = {
      uTime: { value: 0 },
      uScatter: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: this.iceGlowTex },
      uBoost: { value: 1.08 },
      uSpiralActive: { value: 0 },
      uSpiralWave: { value: 0 },
      uWaveMix: { value: 0.2 },
      uMaxPointSize: { value: this.isMobile ? 20.0 : 44.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.treeParticleUniforms,
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.treeParticles = new THREE.Points(geo, mat);
    this.treeGroup.add(this.treeParticles);
  }

  _initDiamondSparkles() {
    // Crisp 4-point cross-star diamond glints flashing across the outer bough tips (100% GPU shader).
    const count = this.isMobile ? 150 : 580;
    const treePos = new Float32Array(count * 3);
    const scatterPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const normH = new Float32Array(count);
    const color = new THREE.Color();
    const goldenAngle = 2.39996323;

    for (let i = 0; i < count; i++) {
      const h = 0.03 + Math.pow(Math.random(), 0.85) * 0.94;
      const r = treeRadiusAt(h) * (0.9 + Math.random() * 0.22) + 0.05;
      const angle = i * goldenAngle + (Math.random() - 0.5) * 0.4;
      const y = this.treeBottomY + h * this.treeHeight;

      treePos[i * 3] = Math.cos(angle) * r;
      treePos[i * 3 + 1] = y;
      treePos[i * 3 + 2] = Math.sin(angle) * r;

      const sr = 3.6 + Math.random() * 5.8;
      const st = angle + (Math.random() - 0.5) * 1.2;
      const sp = (Math.random() - 0.5) * Math.PI * 0.85;
      scatterPos[i * 3] = Math.cos(st) * Math.cos(sp) * sr;
      scatterPos[i * 3 + 1] = Math.sin(sp) * sr * 0.8 + 0.35;
      scatterPos[i * 3 + 2] = Math.sin(st) * Math.cos(sp) * sr;

      color.setHex(i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0xa4f0ff : 0xc7d8ff);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = (0.34 + Math.random() * 0.38) * (this.isMobile ? 1.08 : 1.0);
      phases[i] = Math.random() * Math.PI * 2;
      normH[i] = h;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aNormH', new THREE.BufferAttribute(normH, 1));

    this.sparkleUniforms = {
      uTime: { value: 0 },
      uScatter: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: this.flareTex },
      uMaxPointSize: { value: this.isMobile ? 24.0 : 42.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.sparkleUniforms,
      vertexShader: `
        attribute vec3 aScatterPos;
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vFlash;
        uniform float uTime;
        uniform float uScatter;
        uniform float uPixelRatio;
        uniform float uMaxPointSize;
        void main() {
          vColor = color;
          float swirl = uScatter * uTime * 0.24;
          float cs = cos(swirl);
          float sn = sin(swirl);
          vec3 rotS = vec3(aScatterPos.x * cs - aScatterPos.z * sn, aScatterPos.y, aScatterPos.x * sn + aScatterPos.z * cs);
          vec3 pos = mix(position, rotS, uScatter);
          float pulse = pow(0.5 + 0.5 * sin(uTime * 4.2 + aPhase), 4.5);
          vFlash = 0.14 + 0.86 * pulse;
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * (0.65 + 0.7 * pulse) * uPixelRatio * (280.0 / max(1.0, -mv.z)), 2.0, uMaxPointSize);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vFlash;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.03) discard;
          gl_FragColor = vec4(vColor * 1.4, tex.a * vFlash);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.diamondSparkles = new THREE.Points(geo, mat);
    this.treeGroup.add(this.diamondSparkles);
  }

  _initAuroraRibbonGarlands() {
    // Triple-helix glowing white & electric-cyan stardust aurora ribbons with climbing light waves!
    const count = this.isMobile ? 480 : 1650;
    const treePos = new Float32Array(count * 3);
    const scatterPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const normH = new Float32Array(count);

    const color = new THREE.Color();
    const turns = 7.0;

    for (let i = 0; i < count; i++) {
      const strand = i % 3;
      const idxInStrand = Math.floor(i / 3);
      const perStrand = Math.ceil(count / 3);
      const h = 0.01 + (idxInStrand / (perStrand - 1)) * 0.975;
      const angle = h * Math.PI * 2 * turns + (strand * Math.PI * 2) / 3;
      const r = treeRadiusAt(h) * 1.05 + 0.09 + (Math.random() - 0.5) * 0.07;
      const y = this.treeBottomY + h * this.treeHeight + (Math.random() - 0.5) * 0.05;

      treePos[i * 3] = Math.cos(angle) * r;
      treePos[i * 3 + 1] = y;
      treePos[i * 3 + 2] = Math.sin(angle) * r;

      const sr = 3.8 + Math.random() * 5.2;
      const st = angle + (Math.random() - 0.5) * 0.9;
      const sp = (Math.random() - 0.5) * Math.PI * 0.82;
      scatterPos[i * 3] = Math.cos(st) * Math.cos(sp) * sr;
      scatterPos[i * 3 + 1] = Math.sin(sp) * sr * 0.8 + 0.35;
      scatterPos[i * 3 + 2] = Math.sin(st) * Math.cos(sp) * sr;

      if (strand === 0) {
        color.setHex(i % 4 === 0 ? 0xffffff : 0xdaf7ff); // diamond white ribbon
      } else if (strand === 1) {
        color.setHex(i % 3 === 0 ? 0xa6f2ff : 0x3ec6ff); // electric glacier cyan
      } else {
        color.setHex(i % 3 === 0 ? 0xd4e4ff : 0x5c9eff); // royal ice sapphire
      }
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = (i % 5 === 0 ? 0.44 : 0.27) * (this.isMobile ? 1.12 : 1.0);
      phases[i] = h * 20.0 + strand * 2.1;
      normH[i] = h;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aNormH', new THREE.BufferAttribute(normH, 1));

    this.ribbonUniforms = {
      uTime: { value: 0 },
      uScatter: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: this.iceGlowTex },
      uBoost: { value: 1.14 },
      uSpiralActive: { value: 0 },
      uSpiralWave: { value: 0 },
      uWaveMix: { value: 0.72 },
      uMaxPointSize: { value: this.isMobile ? 22.0 : 44.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.ribbonUniforms,
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.auroraRibbons = new THREE.Points(geo, mat);
    this.treeGroup.add(this.auroraRibbons);
  }

  _initRisingFairyMotes() {
    // Dreamy rising ice-blue & diamond stardust motes floating continuously upward around the tree (100% GPU).
    const count = this.isMobile ? 130 : 460;
    const pos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const r = 1.4 + Math.random() * 2.9;
      const theta = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.random() * 7.2; // offset in [0..7.2] mapped from tree base upward
      pos[i * 3 + 2] = Math.sin(theta) * r;

      color.setHex(i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0x80e8ff : 0x5aaeff);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = (0.14 + Math.random() * 0.22) * (this.isMobile ? 1.15 : 1.0);
      speeds[i] = 0.35 + Math.random() * 0.65;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.moteUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: this.iceGlowTex },
      uBaseY: { value: this.treeBottomY - 0.4 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.moteUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aSpeed;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uBaseY;
        void main() {
          vColor = color;
          float span = 7.2;
          float h = mod(position.y + uTime * aSpeed, span);
          float hNorm = h / span;
          float taper = 1.05 - hNorm * 0.45;
          float spin = uTime * 0.28 + aPhase;
          float cs = cos(spin);
          float sn = sin(spin);
          vec3 p = vec3(
            (position.x * cs - position.z * sn) * taper,
            uBaseY + h,
            (position.x * sn + position.z * cs) * taper
          );
          float fade = sin(hNorm * 3.14159265);
          vAlpha = fade * (0.5 + 0.5 * sin(uTime * 3.8 + aPhase));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (270.0 / max(1.0, -mv.z)), 1.5, 28.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.03 || vAlpha < 0.02) discard;
          gl_FragColor = vec4(vColor * 1.3, tex.a * vAlpha * 0.9);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.risingMotes = new THREE.Points(geo, mat);
    this.treeGroup.add(this.risingMotes);
  }

  _initBaseFrostRings() {
    // 4 luminous swirling blue-white stardust galaxy rings under the tree base
    const count = this.isMobile ? 420 : 1350;
    const pos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const color = new THREE.Color();

    const ringRadii = [1.45, 2.15, 2.85, 3.6];
    for (let i = 0; i < count; i++) {
      const ring = ringRadii[i % ringRadii.length];
      const angle = (i / count) * Math.PI * 2 * 9 + Math.random() * 0.25;
      const r = ring + (Math.random() - 0.5) * 0.3;
      pos[i * 3] = Math.cos(angle) * r;
      pos[i * 3 + 1] = this.treeBottomY - 0.34 + (Math.random() - 0.5) * 0.1;
      pos[i * 3 + 2] = Math.sin(angle) * r;

      color.setHex(i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0x7ce4ff : 0x2c86ff);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = (0.14 + Math.random() * 0.18) * (this.isMobile ? 1.18 : 1.0);
      phases[i] = angle;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.ringUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.72 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: this.iceGlowTex },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.ringUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uTime;
        uniform float uOpacity;
        uniform float uPixelRatio;
        void main() {
          vColor = color;
          vAlpha = (0.45 + 0.55 * sin(uTime * 2.2 + aPhase)) * uOpacity;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / max(1.0, -mv.z)), 1.5, 24.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.03 || vAlpha < 0.01) discard;
          gl_FragColor = vec4(vColor * 1.15, tex.a * vAlpha);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.baseRings = new THREE.Points(geo, mat);
    this.treeGroup.add(this.baseRings);
  }

  _initCrystalOrnaments() {
    // Delicate smaller frosted crystal & pearl orbs so dazzling particles remain the hero visual
    const count = this.isMobile ? 24 : 48;
    this.ornamentCount = count;

    const geo = new THREE.SphereGeometry(0.095, this.isMobile ? 8 : 14, this.isMobile ? 6 : 10);
    const mat = this.isMobile
      ? new THREE.MeshLambertMaterial({
          color: 0xffffff,
          emissive: 0x1e5694,
          emissiveIntensity: 0.72,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          metalness: 0.85,
          roughness: 0.12,
          emissive: 0x16447a,
          emissiveIntensity: 0.65,
        });

    this.ornamentMesh = new THREE.InstancedMesh(geo, mat, count);
    this.ornTreePos = new Float32Array(count * 3);
    this.ornScatterPos = new Float32Array(count * 3);
    this.ornScale = new Float32Array(count);
    this.ornPhase = new Float32Array(count);

    // Cohesive winter crystal jewel palette: pearl white, ice cyan, sapphire, frosted lavender, silver
    const palette = [0xf2faff, 0x70d8ff, 0x3b86ff, 0xc8e8ff, 0xa8c5ff, 0xffffff];
    const color = new THREE.Color();
    const goldenAngle = 2.39996323;

    for (let i = 0; i < count; i++) {
      const h = 0.06 + (i / count) * 0.85;
      const y = this.treeBottomY + h * this.treeHeight;
      const r = treeRadiusAt(h) * 0.98 + 0.06;
      const angle = i * goldenAngle + 0.5;

      this.ornTreePos[i * 3] = Math.cos(angle) * r;
      this.ornTreePos[i * 3 + 1] = y;
      this.ornTreePos[i * 3 + 2] = Math.sin(angle) * r;

      const sr = 3.8 + Math.random() * 4.5;
      const st = angle + (Math.random() - 0.5) * 0.9;
      const sp = (Math.random() - 0.5) * Math.PI * 0.82;
      this.ornScatterPos[i * 3] = Math.cos(st) * Math.cos(sp) * sr;
      this.ornScatterPos[i * 3 + 1] = Math.sin(sp) * sr * 0.8 + 0.4;
      this.ornScatterPos[i * 3 + 2] = Math.sin(st) * Math.cos(sp) * sr;

      this.ornScale[i] = 0.78 + Math.random() * 0.42;
      this.ornPhase[i] = Math.random() * Math.PI * 2;

      color.setHex(palette[i % palette.length]);
      this.ornamentMesh.setColorAt(i, color);
    }
    this.ornamentMesh.instanceColor.needsUpdate = true;
    this.treeGroup.add(this.ornamentMesh);
  }

  _initTopStar() {
    this.starGroup = new THREE.Group();
    this.starGroup.position.set(0, this.starY, 0);

    const starGeo = createStarGeometry(0.42, 0.18, 0.12);
    this.starMat = new THREE.MeshStandardMaterial({
      color: 0xf4fcff,
      emissive: 0x76d8ff,
      emissiveIntensity: 1.15,
      metalness: 0.88,
      roughness: 0.12,
    });
    this.starMesh = new THREE.Mesh(starGeo, this.starMat);
    this.starGroup.add(this.starMesh);

    this.starHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.iceGlowTex,
        color: 0x7cd8ff,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.starHalo.scale.set(2.3, 2.3, 1);
    this.starGroup.add(this.starHalo);

    this.starFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.flareTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.starFlare.scale.set(2.7, 2.7, 1);
    this.starGroup.add(this.starFlare);

    this.treeGroup.add(this.starGroup);
  }

  _initSpiralVortex() {
    // 100% GPU vertex-shader spiral vortex ribbon (zero per-frame JS loops or buffer uploads during spiral-up!)
    const count = this.isMobile ? 120 : 340;
    const dummyPos = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const strands = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      seeds[i] = i / count;
      strands[i] = (i % 3) * 2.0943951;
      color.setHex(i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0x9cecff : 0x4db5ff);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aStrand', new THREE.BufferAttribute(strands, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.vortexUniforms = {
      uTime: { value: 0 },
      uWaveH: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: this.iceGlowTex },
      uBottomY: { value: this.treeBottomY },
      uTreeH: { value: this.treeHeight + 0.3 },
      uMaxPointSize: { value: this.isMobile ? 22.0 : 34.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.vortexUniforms,
      vertexShader: `
        attribute float aSeed;
        attribute float aStrand;
        varying vec3 vColor;
        varying float vTail;
        uniform float uTime;
        uniform float uWaveH;
        uniform float uPixelRatio;
        uniform float uBottomY;
        uniform float uTreeH;
        uniform float uMaxPointSize;
        void main() {
          vColor = color;
          float h = clamp(uWaveH - aSeed * 0.28, 0.0, 1.04);
          float y = uBottomY + h * uTreeH;
          float coneR = h >= 1.0 ? 0.08 : max(0.08, pow(max(0.0, 1.0 - h), 0.92) * 2.38 * (1.06 - 0.16 * (1.0 - aSeed)));
          float theta = h * 31.4159265 - uTime * 6.5 + aStrand;
          vec3 p = vec3(cos(theta) * coneR, y, sin(theta) * coneR);
          vTail = (1.0 - aSeed * 0.72) * smoothstep(0.0, 0.04, h);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((0.28 + (1.0 - aSeed) * 0.16) * uPixelRatio * (270.0 / max(1.0, -mv.z)), 2.0, uMaxPointSize);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTail;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.03) discard;
          gl_FragColor = vec4(vColor * 1.35, tex.a * uOpacity * vTail);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.spiralVortex = new THREE.Points(geo, mat);
    this.spiralVortex.frustumCulled = false;
    this.spiralVortex.visible = false;
    this.treeGroup.add(this.spiralVortex);
  }

  _initTwinkleStarlight() {
    const count = this.isMobile ? 85 : 260;
    const pos = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const r = 1.3 + Math.random() * 5.8;
      const theta = Math.random() * Math.PI * 2;
      const y = 0.2 + Math.random() * 5.2;
      pos[i * 3] = Math.cos(theta) * r;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = Math.sin(theta) * r * 0.85 - 1.2;

      phases[i] = Math.random() * Math.PI * 2;
      color.setHex(i % 4 === 0 ? 0xffffff : i % 4 === 1 ? 0x8ae6ff : i % 4 === 2 ? 0x5ab0ff : 0xffe8a8);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
      sizes[i] = 0.26 + Math.random() * 0.36;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.twinkleUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uOpacity: { value: 0 },
      uTex: { value: this.flareTex },
      uMaxPointSize: { value: this.isMobile ? 24.0 : 42.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.twinkleUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uOpacity;
        uniform float uMaxPointSize;
        void main() {
          vColor = color;
          float tw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 5.2 + aPhase), 2.0);
          vAlpha = tw * uOpacity;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * (0.7 + 0.5 * tw) * uPixelRatio * (310.0 / max(1.0, -mv.z)), 2.0, uMaxPointSize);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.02 || vAlpha < 0.01) discard;
          gl_FragColor = vec4(vColor * 1.28, tex.a * vAlpha);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.twinkleStars = new THREE.Points(geo, mat);
    this.twinkleStars.visible = false;
    this.scene.add(this.twinkleStars);
  }

  _initSantaSleigh() {
    this.sleighGroup = new THREE.Group();
    this.sleighGroup.visible = false;

    // Lightweight Lambert materials render 3x faster than PBR on mobile GPUs during the sky flyby.
    const redMat = new THREE.MeshLambertMaterial({
      color: 0xd62828,
      emissive: 0x6b1212,
      emissiveIntensity: 0.7,
    });
    const goldMat = new THREE.MeshLambertMaterial({
      color: 0xffd166,
      emissive: 0x996d18,
      emissiveIntensity: 0.72,
    });
    const whiteMat = new THREE.MeshLambertMaterial({
      color: 0xf8f9fa,
      emissive: 0x455870,
      emissiveIntensity: 0.45,
    });
    const deerMat = new THREE.MeshLambertMaterial({
      color: 0xb67a4c,
      emissive: 0x4a2c14,
      emissiveIntensity: 0.52,
    });
    const antlerMat = new THREE.MeshLambertMaterial({
      color: 0xe8d0a8,
      emissive: 0x5c4624,
      emissiveIntensity: 0.48,
    });

    const sleigh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.44, 0.56), redMat);
    body.position.set(0, 0.26, 0);
    sleigh.add(body);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, 0.56), redMat);
    back.position.set(-0.56, 0.48, 0);
    back.rotation.z = 0.24;
    sleigh.add(back);
    const prow = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.58, 10), goldMat);
    prow.rotation.x = Math.PI / 2;
    prow.position.set(0.6, 0.38, 0);
    sleigh.add(prow);

    for (const side of [-0.26, 0.26]) {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.05), goldMat);
      runner.position.set(0.08, 0.02, side);
      sleigh.add(runner);
      const curl = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 6, 12, Math.PI), goldMat);
      curl.position.set(0.82, 0.16, side);
      curl.rotation.z = -Math.PI * 0.5;
      sleigh.add(curl);
    }

    const sack = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 8),
      new THREE.MeshLambertMaterial({
        color: 0x2a9d8f,
        emissive: 0x0d3834,
        emissiveIntensity: 0.45,
      })
    );
    sack.scale.set(1.1, 0.95, 0.95);
    sack.position.set(-0.32, 0.62, 0);
    sleigh.add(sack);

    const santaTorso = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 10), redMat);
    santaTorso.position.set(0.12, 0.68, 0);
    sleigh.add(santaTorso);
    const santaHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 8),
      new THREE.MeshLambertMaterial({
        color: 0xffd6ba,
        emissive: 0x442a1a,
        emissiveIntensity: 0.35,
      })
    );
    santaHead.position.set(0.14, 0.96, 0);
    sleigh.add(santaHead);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.16, 8), whiteMat);
    beard.rotation.z = Math.PI;
    beard.position.set(0.22, 0.87, 0);
    sleigh.add(beard);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.28, 8), redMat);
    hat.position.set(0.08, 1.12, 0);
    hat.rotation.z = 0.38;
    sleigh.add(hat);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), whiteMat);
    pom.position.set(-0.02, 1.22, 0);
    sleigh.add(pom);

    const lantern = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.warmGlowTex,
        color: 0xffe49e,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    lantern.scale.set(0.95, 0.95, 1);
    lantern.position.set(0.75, 0.52, 0);
    sleigh.add(lantern);
    this.sleighGroup.add(sleigh);

    this.reindeerRigs = [];
    const deerOffsets = [
      { x: 1.95, y: 0.12, z: -0.22, lead: false },
      { x: 2.05, y: 0.14, z: 0.24, lead: false },
      { x: 3.1, y: 0.24, z: 0.0, lead: true },
    ];

    const reinPoints = [];
    for (let i = 0; i < deerOffsets.length; i++) {
      const cfg = deerOffsets[i];
      const deer = new THREE.Group();
      deer.position.set(cfg.x, cfg.y, cfg.z);

      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.44, 6, 8), deerMat);
      torso.rotation.z = Math.PI / 2;
      torso.position.set(0, 0.24, 0);
      deer.add(torso);

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 0.32, 8), deerMat);
      neck.position.set(0.25, 0.42, 0);
      neck.rotation.z = -0.35;
      deer.add(neck);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), deerMat);
      head.scale.set(1.35, 0.9, 0.85);
      head.position.set(0.36, 0.56, 0);
      deer.add(head);

      for (const s of [-0.06, 0.06]) {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.26, 5), antlerMat);
        ant.position.set(0.32, 0.72, s);
        ant.rotation.z = 0.28;
        ant.rotation.x = s * 4;
        deer.add(ant);
      }

      if (cfg.lead) {
        const nose = new THREE.Mesh(
          new THREE.SphereGeometry(0.04, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xff3b3b })
        );
        nose.position.set(0.49, 0.55, 0);
        deer.add(nose);
        const noseHalo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.warmGlowTex,
            color: 0xff4444,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        noseHalo.scale.set(0.55, 0.55, 1);
        noseHalo.position.set(0.5, 0.55, 0);
        deer.add(noseHalo);
      }

      const frontLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.34, 6), deerMat);
      frontLeg.position.set(0.18, 0.06, 0);
      deer.add(frontLeg);
      const backLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.34, 6), deerMat);
      backLeg.position.set(-0.2, 0.06, 0);
      deer.add(backLeg);

      this.sleighGroup.add(deer);
      this.reindeerRigs.push({ group: deer, baseY: cfg.y, frontLeg, backLeg, phase: i * 1.1 });

      reinPoints.push(new THREE.Vector3(0.58, 0.45, cfg.z * 0.5));
      reinPoints.push(new THREE.Vector3(cfg.x + 0.2, cfg.y + 0.35, cfg.z));
    }

    const reinGeo = new THREE.BufferGeometry().setFromPoints(reinPoints);
    const reinMat = new THREE.LineBasicMaterial({ color: 0xd0efff, transparent: true, opacity: 0.78 });
    this.sleighGroup.add(new THREE.LineSegments(reinGeo, reinMat));

    const sleighAura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.iceGlowTex,
        color: 0x9ce2ff,
        transparent: true,
        opacity: 0.46,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sleighAura.scale.set(4.8, 2.2, 1);
    sleighAura.position.set(1.2, 0.55, -0.35);
    this.sleighGroup.add(sleighAura);

    this.sleighGroup.scale.setScalar(0.95);
    this.scene.add(this.sleighGroup);

    // Shimmering ice-white stardust wake behind the sleigh
    const wakeCount = this.isMobile ? 48 : 160;
    this.wakeCount = wakeCount;
    this.wakePos = new Float32Array(wakeCount * 3);
    this.wakeLife = new Float32Array(wakeCount);
    this.wakeVel = new Float32Array(wakeCount * 3);
    this.wakeCursor = 0;
    this.wakeFrameToggle = false;

    const wakeGeo = new THREE.BufferGeometry();
    wakeGeo.setAttribute('position', new THREE.BufferAttribute(this.wakePos, 3));
    const wakeMat = new THREE.PointsMaterial({
      size: this.isMobile ? 0.34 : 0.28,
      map: this.iceGlowTex,
      color: 0xc2f0ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sleighWake = new THREE.Points(wakeGeo, wakeMat);
    this.sleighWake.visible = false;
    this.scene.add(this.sleighWake);
  }

  _initSnowflakesGPU() {
    // 100% GPU vertex-shader animated falling snowflakes (zero per-frame JS loops or buffer uploads!)
    this.snowCrystal = this._createSnowLayerGPU(this.isMobile ? 145 : 520, {
      tex: this.snowTex,
      sizeMin: this.isMobile ? 0.22 : 0.17,
      sizeMax: this.isMobile ? 0.52 : 0.46,
      speedMin: 0.55,
      speedMax: 1.55,
      spreadX: 22,
      spreadY: 16,
      spreadZ: 18,
      opacity: 0.94,
    });

    this.snowFine = this._createSnowLayerGPU(this.isMobile ? 75 : 320, {
      tex: this.iceGlowTex,
      sizeMin: 0.09,
      sizeMax: 0.2,
      speedMin: 0.28,
      speedMax: 0.78,
      spreadX: 28,
      spreadY: 18,
      spreadZ: 24,
      opacity: 0.65,
    });
  }

  _createSnowLayerGPU(count, cfg) {
    const pos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const sways = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * cfg.spreadX;
      pos[i * 3 + 1] = (Math.random() - 0.5) * cfg.spreadY;
      pos[i * 3 + 2] = (Math.random() - 0.5) * cfg.spreadZ - 1.5;

      const sf = Math.random();
      sizes[i] = lerp(cfg.sizeMin, cfg.sizeMax, sf);
      speeds[i] = lerp(cfg.speedMin, cfg.speedMax, 0.35 * sf + 0.65 * Math.random());
      sways[i] = 0.25 + Math.random() * 0.65;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aSway', new THREE.BufferAttribute(sways, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const uniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: cfg.tex },
      uOpacity: { value: cfg.opacity },
      uSpreadX: { value: cfg.spreadX },
      uSpreadY: { value: cfg.spreadY },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aSpeed;
        attribute float aSway;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uSpreadX;
        uniform float uSpreadY;
        void main() {
          float halfY = uSpreadY * 0.5;
          float halfX = uSpreadX * 0.5;
          float y = mod(position.y - uTime * aSpeed + halfY, uSpreadY) - halfY;
          float x = mod(position.x + sin(uTime * 0.72 + aPhase) * aSway + halfX, uSpreadX) - halfX;
          vec4 mv = modelViewMatrix * vec4(x, y, position.z, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (310.0 / max(1.0, -mv.z)), 1.5, 36.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uOpacity;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.04) discard;
          gl_FragColor = vec4(tex.rgb, tex.a * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    return { points, uniforms };
  }

  _initFocusMedallionRig() {
    this.focusGroup = new THREE.Group();
    this.focusGroup.visible = false;

    const faceGeo = new THREE.CircleGeometry(1.0, 48);
    this.focusFaceMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
    });
    this.focusFace = new THREE.Mesh(faceGeo, this.focusFaceMat);
    this.focusGroup.add(this.focusFace);

    // Ornate metallic gold circular frame contrasting beautifully against the blue-white stardust tree
    const outerRim = new THREE.Mesh(
      new THREE.TorusGeometry(1.03, 0.055, 14, 56),
      new THREE.MeshStandardMaterial({
        color: 0xf7d16c,
        emissive: 0x6e4f0e,
        emissiveIntensity: 0.65,
        metalness: 0.9,
        roughness: 0.16,
      })
    );
    this.focusGroup.add(outerRim);

    const innerRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.975, 0.018, 10, 44),
      new THREE.MeshStandardMaterial({
        color: 0xfff0b8,
        emissive: 0x876214,
        emissiveIntensity: 0.5,
        metalness: 0.85,
        roughness: 0.2,
      })
    );
    innerRim.position.z = 0.025;
    this.focusGroup.add(innerRim);

    const focusHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.warmGlowTex,
        color: 0xffd97d,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    focusHalo.scale.set(3.2, 3.2, 1);
    focusHalo.position.z = -0.06;
    this.focusGroup.add(focusHalo);

    this.focusHitMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1.12, 24),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      })
    );
    this.focusHitMesh.userData.isFocusShowcase = true;
    this.focusGroup.add(this.focusHitMesh);

    this.scene.add(this.focusGroup);
  }

  // --- Public API ---

  addPhotoImage(image) {
    const idx = this.photos.length;
    const texture = createPhotoMedallionTexture(image);

    const group = new THREE.Group();
    const radius = 0.26;

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 32),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
    );
    group.add(disc);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5cb5c,
      emissive: 0x5c3e08,
      emissiveIntensity: 0.6,
      metalness: 0.88,
      roughness: 0.18,
    });
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.018, 0.024, 12, 32), goldMat);
    group.add(bezel);

    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 8, 16), goldMat);
    bail.position.set(0, radius + 0.065, 0);
    group.add(bail);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.warmGlowTex,
        color: 0xffdc84,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glow.scale.set(0.84, 0.84, 1);
    glow.position.z = -0.02;
    group.add(glow);

    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 10, 8),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      })
    );
    hitMesh.userData.photoIndex = idx;
    group.add(hitMesh);

    const item = {
      index: idx,
      group,
      hitMesh,
      texture,
      treePos: new THREE.Vector3(),
      scatterPos: new THREE.Vector3(),
      phase: idx * 1.37,
    };
    this.photos.push(item);
    this.photoGroup.add(group);
    this._layoutPhotoPendants();
    return this.photos.length;
  }

  _layoutPhotoPendants() {
    const n = this.photos.length;
    const goldenAngle = 2.39996323;
    for (let i = 0; i < n; i++) {
      const h = n === 1 ? 0.44 : 0.18 + ((i + 0.5) / n) * 0.58;
      const y = this.treeBottomY + h * this.treeHeight;
      const r = treeRadiusAt(h) * 1.08 + 0.24;
      const angle = i * goldenAngle + 0.4;

      const p = this.photos[i];
      p.index = i;
      p.hitMesh.userData.photoIndex = i;
      p.treePos.set(Math.cos(angle) * r, y, Math.sin(angle) * r);

      const sr = 3.5 + (i % 4) * 0.72;
      const sp = ((i % 5) - 2) * 0.26;
      p.scatterPos.set(
        Math.cos(angle) * Math.cos(sp) * sr,
        Math.sin(sp) * sr + 0.35,
        Math.sin(angle) * Math.cos(sp) * sr
      );
    }
  }

  getPhotoCount() {
    return this.photos.length;
  }

  getFocusedPhotoIndex() {
    return this.focusedPhotoIndex;
  }

  focusPhoto(index) {
    if (this.photos.length === 0) return -1;
    const normalized = ((index % this.photos.length) + this.photos.length) % this.photos.length;
    this.focusedPhotoIndex = normalized;
    this.lastFocusedPhotoIndex = normalized;
    this.focusFaceMat.map = this.photos[normalized].texture;
    this.focusFaceMat.needsUpdate = true;
    this.focusTransition = 0.001;
    this.focusGroup.visible = true;
    if (this.onPhotoFocused) this.onPhotoFocused(normalized, this.photos.length);
    return normalized;
  }

  cycleNextPhoto() {
    if (this.photos.length === 0) return -1;
    const nextIdx = this.focusedPhotoIndex < 0 ? 0 : (this.focusedPhotoIndex + 1) % this.photos.length;
    return this.focusPhoto(nextIdx);
  }

  dismissFocusedPhoto() {
    if (this.focusedPhotoIndex !== -1) {
      this.focusedPhotoIndex = -1;
      if (this.onPhotoFocused) this.onPhotoFocused(-1, this.photos.length);
    }
  }

  setScatter(active) {
    this.targetScatter = active ? 1 : 0;
  }

  setRotationPaused(paused) {
    this.autoRotatePaused = paused;
    if (paused) this.rotationVelocity *= 0.2;
  }

  addRotationImpulse(deltaRad) {
    this.rotationY += deltaRad;
    this.rotationVelocity = clamp(deltaRad * 11, -3.2, 3.2);
  }

  addCameraPitch(deltaRad) {
    this.targetCameraPitch = clamp(this.targetCameraPitch + deltaRad, -0.26, 0.34);
  }

  adjustZoom(multiplier) {
    this.targetZoomFactor = clamp(this.targetZoomFactor * multiplier, 0.62, 1.52);
  }

  setLiveSpiralPreview(progress) {
    this.liveSpiralPreview = clamp(progress, 0, 1);
  }

  triggerSpiralUpShow() {
    this.dismissFocusedPhoto();
    this.targetScatter = 0;
    this.spiralAnim.active = true;
    this.spiralAnim.elapsed = 0;
    this.spiralAnim.starIgnited = false;
  }

  triggerSantaSleigh() {
    this.sleighAnim.active = true;
    this.sleighAnim.elapsed = 0;
    this.sleighGroup.visible = true;
    this.sleighWake.visible = true;
    this.wakeLife.fill(0);
    this.wakePos.fill(999);
    this.sleighWake.geometry.attributes.position.needsUpdate = true;
  }

  handleTap(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    if (this.focusedPhotoIndex >= 0 && this.focusGroup.visible) {
      const focusHits = _raycaster.intersectObject(this.focusHitMesh, false);
      if (focusHits.length > 0) {
        if (this.photos.length > 1) {
          this.cycleNextPhoto();
          return 'next_photo';
        }
        this.dismissFocusedPhoto();
        return 'dismissed';
      }
    }

    if (this.photos.length > 0) {
      const hitTargets = this.photos.map((p) => p.hitMesh);
      const hits = _raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.photoIndex;
        if (idx === this.focusedPhotoIndex && this.photos.length > 1) {
          this.cycleNextPhoto();
          return 'next_photo';
        }
        this.focusPhoto(idx);
        return 'focused_photo';
      }
    }

    if (this.focusedPhotoIndex >= 0) {
      this.dismissFocusedPhoto();
      return 'dismissed';
    }
    return 'none';
  }

  resize(width, height) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const aspect = w / h;

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);

    const maxDpr = this.isMobile ? 1.0 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(dpr);

    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const halfTanV = Math.tan(vFovRad * 0.5);
    const halfTanH = halfTanV * aspect;

    const treeVisualHeight = 7.6;
    const treeVisualWidth = 5.6;
    const distV = ((treeVisualHeight * 0.5) / halfTanV) * 1.28;
    const distH = ((treeVisualWidth * 0.5) / halfTanH) * 1.22;
    this.baseCameraZ = clamp(Math.max(distV, distH), 10.6, 22.0);

    this.treeParticleUniforms.uPixelRatio.value = dpr;
    this.sparkleUniforms.uPixelRatio.value = dpr;
    this.ribbonUniforms.uPixelRatio.value = dpr;
    this.moteUniforms.uPixelRatio.value = dpr;
    this.ringUniforms.uPixelRatio.value = dpr;
    this.vortexUniforms.uPixelRatio.value = dpr;
    this.twinkleUniforms.uPixelRatio.value = dpr;
    this.snowCrystal.uniforms.uPixelRatio.value = dpr;
    this.snowFine.uniforms.uPixelRatio.value = dpr;
  }

  _updateSpiralVortex(dt, t) {
    let waveH = 0;
    let activeStrength = 0;
    let vortexOpacity = 0;

    if (this.spiralAnim.active) {
      this.spiralAnim.elapsed += dt;
      const p = clamp(this.spiralAnim.elapsed / this.spiralAnim.duration, 0, 1);
      waveH = smoothstep(0, 1, p) * 1.06;
      activeStrength = 1.0;
      vortexOpacity = p < 0.85 ? 0.96 : lerp(0.96, 0, (p - 0.85) / 0.15);

      if (p >= 0.88 && !this.spiralAnim.starIgnited) {
        this.spiralAnim.starIgnited = true;
        this.starGlowBoost = 1.0;
        this.twinkleIntensity = 1.0;
        this.triggerSantaSleigh();
        if (this.onStarLit) this.onStarLit();
      }
      if (p >= 1) this.spiralAnim.active = false;
    } else if (this.liveSpiralPreview > 0.12) {
      waveH = this.liveSpiralPreview * 0.88;
      activeStrength = clamp((this.liveSpiralPreview - 0.12) * 1.2, 0, 0.85);
      vortexOpacity = activeStrength * 0.85;
    }

    const showVortex = activeStrength > 0.01;
    this.spiralVortex.visible = showVortex;
    if (showVortex) {
      this.vortexUniforms.uTime.value = t;
      this.vortexUniforms.uWaveH.value = waveH;
      this.vortexUniforms.uOpacity.value = vortexOpacity;
    }

    return { activeStrength, waveH };
  }

  isSpiralClimaxActive() {
    return this.spiralAnim.active;
  }

  _updateSantaSleigh(dt, t) {
    if (!this.sleighAnim.active) return;
    this.sleighAnim.elapsed += dt;
    const u = this.sleighAnim.elapsed / this.sleighAnim.duration;

    if (u >= 1) {
      this.sleighAnim.active = false;
      this.sleighGroup.visible = false;
      this.sleighWake.visible = false;
      return;
    }

    const x = lerp(-12.5, 12.5, u);
    const arcY = 2.6 + Math.sin(u * Math.PI) * 2.55 + Math.sin(u * Math.PI * 5) * 0.16;
    const z = -6.8 + Math.sin(u * Math.PI) * 2.2;

    const uNext = Math.min(1, u + 0.012);
    const nx = lerp(-12.5, 12.5, uNext);
    const ny = 2.6 + Math.sin(uNext * Math.PI) * 2.55 + Math.sin(uNext * Math.PI * 5) * 0.16;
    const nz = -6.8 + Math.sin(uNext * Math.PI) * 2.2;

    this.sleighGroup.position.set(x, arcY, z);
    const dx = nx - x;
    const dy = ny - arcY;
    const dz = nz - z;
    this.sleighGroup.rotation.y = Math.atan2(-dz, dx);
    this.sleighGroup.rotation.z = Math.atan2(dy, Math.hypot(dx, dz)) * 0.8;
    this.sleighGroup.rotation.x = Math.sin(u * Math.PI * 2) * 0.08;

    for (const rig of this.reindeerRigs) {
      const stride = Math.sin(t * 13 + rig.phase);
      rig.group.position.y = rig.baseY + Math.abs(stride) * 0.11;
      rig.frontLeg.rotation.z = stride * 0.65;
      rig.backLeg.rotation.z = -stride * 0.65;
    }

    this.wakeFrameToggle = !this.wakeFrameToggle;
    const emitCount = this.isMobile ? (this.wakeFrameToggle ? 1 : 0) : 2;
    for (let k = 0; k < emitCount; k++) {
      const idx = this.wakeCursor;
      this.wakeCursor = (this.wakeCursor + 1) % this.wakeCount;
      this.wakePos[idx * 3] = x - 0.6 + (Math.random() - 0.5) * 0.45;
      this.wakePos[idx * 3 + 1] = arcY + 0.1 + (Math.random() - 0.5) * 0.35;
      this.wakePos[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
      this.wakeVel[idx * 3] = -0.35 + (Math.random() - 0.5) * 0.4;
      this.wakeVel[idx * 3 + 1] = -0.3 - Math.random() * 0.35;
      this.wakeVel[idx * 3 + 2] = (Math.random() - 0.5) * 0.3;
      this.wakeLife[idx] = 1.0;
    }

    for (let i = 0; i < this.wakeCount; i++) {
      if (this.wakeLife[i] > 0) {
        this.wakeLife[i] -= dt * 0.72;
        if (this.wakeLife[i] <= 0) {
          this.wakePos[i * 3 + 1] = 999;
        } else {
          this.wakePos[i * 3] += this.wakeVel[i * 3] * dt;
          this.wakePos[i * 3 + 1] += this.wakeVel[i * 3 + 1] * dt;
          this.wakePos[i * 3 + 2] += this.wakeVel[i * 3 + 2] * dt;
        }
      }
    }
    this.sleighWake.geometry.attributes.position.needsUpdate = true;
  }

  _updatePhotoFocus(dt) {
    const hasFocus = this.focusedPhotoIndex >= 0 && this.focusedPhotoIndex < this.photos.length;
    if (hasFocus) {
      this.focusTransition = Math.min(1, this.focusTransition + dt * 4.2);
    } else if (this.focusTransition > 0) {
      this.focusTransition = Math.max(0, this.focusTransition - dt * 5.0);
    }

    if (this.focusTransition <= 0.001) {
      this.focusGroup.visible = false;
      return;
    }

    this.focusGroup.visible = true;
    const ease = smoothstep(0, 1, this.focusTransition);

    this.camera.getWorldDirection(_v1);
    const viewDist = 5.0;
    _v2.copy(this.camera.position).addScaledVector(_v1, viewDist);

    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visH = 2 * viewDist * Math.tan(vFovRad * 0.5);
    const visW = visH * this.camera.aspect;
    const targetScale = Math.min(visH, visW) * 0.23;

    const originIdx = hasFocus ? this.focusedPhotoIndex : this.lastFocusedPhotoIndex;
    if (originIdx >= 0 && originIdx < this.photos.length) {
      this.photos[originIdx].group.getWorldPosition(_v3);
    } else {
      _v3.set(0, 0.3, 0);
    }

    this.focusGroup.position.lerpVectors(_v3, _v2, ease);
    this.focusGroup.quaternion.copy(this.camera.quaternion);
    this.focusGroup.scale.setScalar(lerp(0.26, targetScale, ease));
  }

  update() {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedTime += dt;
    const t = this.elapsedTime;

    const scatterRate = this.targetScatter > this.scatter ? 3.2 : 4.2;
    this.scatter += (this.targetScatter - this.scatter) * Math.min(1, dt * scatterRate);
    const sc = smoothstep(0, 1, this.scatter);

    this.zoomFactor += (this.targetZoomFactor - this.zoomFactor) * Math.min(1, dt * 6.5);
    this.cameraPitch += (this.targetCameraPitch - this.cameraPitch) * Math.min(1, dt * 6.5);
    const camDist = this.baseCameraZ * this.zoomFactor;
    this.camera.position.set(
      0,
      0.36 + Math.sin(this.cameraPitch) * camDist,
      Math.cos(this.cameraPitch) * camDist
    );
    this.camera.lookAt(0, 0.12, 0);

    if (!this.autoRotatePaused) {
      const baseAutoSpeed = lerp(0.22, 0.34, sc);
      this.rotationY += (baseAutoSpeed + this.rotationVelocity) * dt;
      this.rotationVelocity *= Math.pow(0.06, dt);
    } else {
      this.rotationVelocity *= Math.pow(0.002, dt);
    }
    this.treeGroup.rotation.y = this.rotationY;

    // 1) Spiral vortex wave
    const spiral = this._updateSpiralVortex(dt, t);

    // 2) Update 100% GPU-animated blue-white particle tree + diamond sparkles + aurora ribbons + rising motes + frost rings!
    const boost = 1.08 + this.starGlowBoost * 0.34 + spiral.activeStrength * 0.18;
    this.treeParticleUniforms.uTime.value = t;
    this.treeParticleUniforms.uScatter.value = sc;
    this.treeParticleUniforms.uBoost.value = boost;
    this.treeParticleUniforms.uSpiralActive.value = spiral.activeStrength;
    this.treeParticleUniforms.uSpiralWave.value = spiral.waveH;

    this.sparkleUniforms.uTime.value = t;
    this.sparkleUniforms.uScatter.value = sc;

    this.ribbonUniforms.uTime.value = t;
    this.ribbonUniforms.uScatter.value = sc;
    this.ribbonUniforms.uBoost.value = 1.14 + this.starGlowBoost * 0.34;
    this.ribbonUniforms.uSpiralActive.value = spiral.activeStrength;
    this.ribbonUniforms.uSpiralWave.value = spiral.waveH;

    this.moteUniforms.uTime.value = t;

    this.ringUniforms.uTime.value = t;
    this.ringUniforms.uOpacity.value = 0.86 * (1 - sc * 0.88);
    this.baseRings.rotation.y = -t * 0.2;

    this.floorHalo.material.opacity = 0.44 * (1 - sc * 0.85);
    for (let i = 0; i < this.coreGlowSprites.length; i++) {
      this.coreGlowSprites[i].material.opacity = (i === 2 ? 0.28 : 0.25) * (1 - sc * 0.55);
    }

    // 3) Update frosted crystal ornaments (only when scattering/coalescing or initial rest snap)
    const isMorphing = sc > 0.001 || Math.abs(this.targetScatter - this.scatter) > 0.001;
    if (isMorphing || this._needsOrnamentSnap) {
      const snapToRest = !isMorphing;
      const effSc = snapToRest ? 0 : sc;
      for (let i = 0; i < this.ornamentCount; i++) {
        const ix = i * 3;
        _dummy.position.set(
          lerp(this.ornTreePos[ix], this.ornScatterPos[ix], effSc),
          lerp(this.ornTreePos[ix + 1], this.ornScatterPos[ix + 1], effSc) +
            (effSc > 0 ? Math.sin(t * 1.6 + this.ornPhase[i]) * (0.02 + effSc * 0.12) : 0),
          lerp(this.ornTreePos[ix + 2], this.ornScatterPos[ix + 2], effSc)
        );
        _dummy.rotation.set(0, effSc > 0 ? t * 0.6 + this.ornPhase[i] : this.ornPhase[i], 0);
        _dummy.scale.setScalar(this.ornScale[i]);
        _dummy.updateMatrix();
        this.ornamentMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.ornamentMesh.instanceMatrix.needsUpdate = true;
      this._needsOrnamentSnap = !snapToRest;
    }

    // 4) Update uploaded gold-rimmed circular photo pendants
    for (let i = 0; i < this.photos.length; i++) {
      const p = this.photos[i];
      p.group.position.lerpVectors(p.treePos, p.scatterPos, sc);
      p.group.position.y += Math.sin(t * 1.5 + p.phase) * (0.02 + sc * 0.1);
      p.group.lookAt(this.camera.position);
      const isFocused = i === this.focusedPhotoIndex && this.focusTransition > 0.3;
      p.group.scale.setScalar(isFocused ? 0.5 : 1.0);
    }

    // 5) Top crystalline star + twinkling starlight burst
    this.starGlowBoost = Math.max(0, this.starGlowBoost - dt * 0.14);
    if (this.twinkleIntensity > 0) {
      this.twinkleIntensity = Math.max(0, this.twinkleIntensity - dt * 0.075);
      this.twinkleStars.visible = this.twinkleIntensity > 0.01;
      this.twinkleUniforms.uOpacity.value = clamp(this.twinkleIntensity * 1.25, 0, 1);
      this.twinkleUniforms.uTime.value = t;
      this.twinkleStars.rotation.y = t * 0.05;
    }

    const starPulse = 1 + 0.08 * Math.sin(t * 3.1) + this.starGlowBoost * (this.isMobile ? 0.42 : 0.65);
    this.starGroup.position.y = this.starY + sc * 0.55;
    this.starMesh.rotation.y = t * (0.85 + this.starGlowBoost * 2.8);
    this.starMat.emissiveIntensity = 1.15 + this.starGlowBoost * 2.4;
    this.starLight.intensity = 3.2 + this.starGlowBoost * 7.5;
    this.starHalo.scale.set(2.3 * starPulse, 2.3 * starPulse, 1);
    this.starHalo.material.opacity = clamp(0.75 + this.starGlowBoost * 0.25, 0, 1);
    const flareBase = 2.7 + this.starGlowBoost * (this.isMobile ? 1.8 : 3.4);
    this.starFlare.scale.set(flareBase * starPulse, flareBase * starPulse, 1);
    this.starFlare.material.opacity = clamp(0.68 + this.starGlowBoost * 0.32, 0, 1);
    this.starFlare.material.rotation = t * 0.25;

    // 6) Santa & reindeer sleigh flyby
    this._updateSantaSleigh(dt, t);

    // 7) 100% GPU-animated snow layers
    this.snowCrystal.uniforms.uTime.value = t;
    this.snowFine.uniforms.uTime.value = t;

    // 8) Centered focused photo showcase
    this._updatePhotoFocus(dt);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.renderer.dispose();
  }
}

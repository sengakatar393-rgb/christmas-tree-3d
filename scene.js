import * as THREE from './three.module.min.js';

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Reusable scratch objects (zero per-frame allocations in animate loop).
const _dummy = new THREE.Object3D();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

function createGlowTexture(inner = 'rgba(255,250,230,1)', mid = 'rgba(255,210,120,0.45)') {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.28, mid);
  g.addColorStop(0.65, 'rgba(255,190,90,0.08)');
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

  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.65);
  core.addColorStop(0, 'rgba(255,255,245,1)');
  core.addColorStop(0.2, 'rgba(255,232,150,0.85)');
  core.addColorStop(0.55, 'rgba(255,190,70,0.18)');
  core.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(half, half);
  const rays = [
    { angle: 0, len: half * 0.96, w: 6, alpha: 0.95 },
    { angle: Math.PI / 2, len: half * 0.96, w: 6, alpha: 0.95 },
    { angle: Math.PI / 4, len: half * 0.62, w: 3.5, alpha: 0.65 },
    { angle: -Math.PI / 4, len: half * 0.62, w: 3.5, alpha: 0.65 },
  ];
  for (const r of rays) {
    ctx.save();
    ctx.rotate(r.angle);
    const rg = ctx.createLinearGradient(-r.len, 0, r.len, 0);
    rg.addColorStop(0, 'rgba(255,240,180,0)');
    rg.addColorStop(0.5, `rgba(255,250,225,${r.alpha})`);
    rg.addColorStop(1, 'rgba(255,240,180,0)');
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

  // Soft icy halo behind crisp 6-branch snowflake crystal
  const halo = ctx.createRadialGradient(half, half, 2, half, half, half * 0.92);
  halo.addColorStop(0, 'rgba(255,255,255,0.95)');
  halo.addColorStop(0.32, 'rgba(225,242,255,0.45)');
  halo.addColorStop(0.75, 'rgba(180,220,255,0.08)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(half, half);
  ctx.strokeStyle = 'rgba(255,255,255,0.96)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -half * 0.78);
    ctx.stroke();

    // Fine crystalline side branches
    ctx.lineWidth = 2.2;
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

  // Center-crop square preserving image aspect ratio.
  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;
  const side = Math.min(iw, ih);
  const sx = (iw - side) * 0.5;
  const sy = (ih - side) * 0.5;
  ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size);

  // Subtle warm vignette + inner gold ring highlight for medallion elegance.
  const vig = ctx.createRadialGradient(half, half, half * 0.62, half, half, half);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.88, 'rgba(20,12,0,0.12)');
  vig.addColorStop(1, 'rgba(255,215,120,0.38)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createStarGeometry(outerR = 0.44, innerR = 0.2, depth = 0.14) {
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
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 2,
  });
  geom.center();
  return geom;
}

// Compute outer radius of tree silhouette at normalized height h in [0..1] (0 = bottom, 1 = apex).
function treeRadiusAt(h) {
  const baseCone = (1 - h) * 2.25;
  // Subtle evergreen whorl scalloping so the tree profile reads naturally layered.
  const tierWave = 1 + 0.11 * Math.sin(h * Math.PI * 12) * (1 - h * 0.55);
  return Math.max(0.06, baseCone * tierWave);
}

export class ChristmasTreeScene {
  constructor(canvas, { isMobile = false, onPhotoFocused = null, onStarLit = null } = {}) {
    this.canvas = canvas;
    this.isMobile = isMobile;
    this.onPhotoFocused = onPhotoFocused;
    this.onStarLit = onStarLit;

    this.treeBottomY = -2.18;
    this.treeHeight = 5.38; // foliage from -2.18 to +3.20; star at +3.45
    this.starY = 3.45;

    // Interactive state
    this.targetScatter = 0;
    this.scatter = 0;
    this._needsRestSnap = true;
    this.rotationY = 0;
    this.rotationVelocity = 0;
    this.autoRotatePaused = false;
    this.cameraPitch = 0.04;
    this.targetCameraPitch = 0.04;
    this.baseCameraZ = 11.2;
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
    this.photos = []; // { id, meshGroup, hitMesh, treePos, scatterPos, phase, texture, index }
    this.focusedPhotoIndex = -1;
    this.lastFocusedPhotoIndex = -1;
    this.focusTransition = 0; // 0 = hanging on tree, 1 = centered zoom showcase

    this.clock = new THREE.Clock();
    this.elapsedTime = 0;
    this.disposed = false;

    this._initRenderer();
    this._initTextures();
    this._initScene();
    this._initBackdropStars();
    this._initTreeFoliage();
    this._initGlowingParticles();
    this._initOrnaments();
    this._initFairyLights();
    this._initTopStar();
    this._initSpiralVortex();
    this._initTwinkleStarlight();
    this._initSantaSleigh();
    this._initSnowflakes();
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
    const maxDpr = this.isMobile ? 1.15 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
  }

  _initTextures() {
    this.glowTex = createGlowTexture();
    this.coolGlowTex = createGlowTexture('rgba(235,248,255,1)', 'rgba(130,205,255,0.45)');
    this.flareTex = createStarFlareTexture();
    this.snowTex = createSnowflakeTexture();
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020308);
    this.scene.fog = new THREE.FogExp2(0x02040a, 0.02);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 120);
    this.camera.position.set(0, 0.45, this.baseCameraZ);

    // Rich festive night lighting
    const hemi = new THREE.HemisphereLight(0x9bc4ff, 0x0b1f12, 0.62);
    this.scene.add(hemi);

    const keyDir = new THREE.DirectionalLight(0xfff0d4, 1.15);
    keyDir.position.set(5.5, 7.5, 7.0);
    this.scene.add(keyDir);

    const rimDir = new THREE.DirectionalLight(0x6da8ff, 0.55);
    rimDir.position.set(-6.0, 4.0, -5.0);
    this.scene.add(rimDir);

    this.treeGroup = new THREE.Group();
    this.scene.add(this.treeGroup);

    // Warm inner tree glow light
    this.coreLight = new THREE.PointLight(0xffcb66, 2.2, 14, 1.5);
    this.coreLight.position.set(0, 0.2, 0.4);
    this.treeGroup.add(this.coreLight);

    // Top star dynamic light
    this.starLight = new THREE.PointLight(0xffe082, 2.8, 15, 1.4);
    this.starLight.position.set(0, this.starY, 0);
    this.treeGroup.add(this.starLight);

    // Subtle dark wood trunk at base
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.32, 0.95, 10);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x3b2414,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.trunk = new THREE.Mesh(trunkGeo, trunkMat);
    this.trunk.position.set(0, this.treeBottomY - 0.3, 0);
    this.treeGroup.add(this.trunk);

    // Soft grounded reflection aura under tree
    const floorGeo = new THREE.PlaneGeometry(6.6, 6.6);
    const floorMat = new THREE.MeshBasicMaterial({
      map: this.glowTex,
      color: 0x3e8858,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.floorHalo = new THREE.Mesh(floorGeo, floorMat);
    this.floorHalo.rotation.x = -Math.PI / 2;
    this.floorHalo.position.set(0, this.treeBottomY - 0.72, 0);
    this.treeGroup.add(this.floorHalo);

    // Soft volumetric glow sprites layered around tree core for atmospheric bloom without postprocessing cost.
    this.coreGlowSprites = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: i === 2 ? 0xffd97a : i === 1 ? 0x329c5a : 0x247d47,
        transparent: true,
        opacity: i === 2 ? 0.24 : 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(0, this.treeBottomY + 1.3 + i * 1.55, 0);
      const s = 5.4 - i * 1.15;
      sp.scale.set(s, s, 1);
      this.treeGroup.add(sp);
      this.coreGlowSprites.push(sp);
    }

    // Group holding uploaded photo pendants (rotates with treeGroup)
    this.photoGroup = new THREE.Group();
    this.treeGroup.add(this.photoGroup);
  }

  _initBackdropStars() {
    const count = this.isMobile ? 120 : 240;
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

      c.setHSL(0.58 + (Math.random() - 0.5) * 0.14, 0.35, 0.72 + Math.random() * 0.25);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.16,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.backdropStars = new THREE.Points(geo, mat);
    this.scene.add(this.backdropStars);
  }

  _initTreeFoliage() {
    const count = this.isMobile ? 260 : 920;
    this.foliageCount = count;

    // Tapered 5-sided pine bough tuft geometry kept compact so ornaments/lights gleam outside the silhouette.
    const geo = new THREE.ConeGeometry(0.19, 0.54, 5);
    geo.translate(0, 0.12, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.66,
      metalness: 0.08,
      emissive: 0x072814,
      emissiveIntensity: 0.5,
      flatShading: true,
    });

    this.foliageMesh = new THREE.InstancedMesh(geo, mat, count);
    this.foliageTreePos = new Float32Array(count * 3);
    this.foliageScatterPos = new Float32Array(count * 3);
    this.foliageTreeEuler = new Float32Array(count * 3);
    this.foliageScale = new Float32Array(count);
    this.foliagePhase = new Float32Array(count);

    const color = new THREE.Color();
    const palette = [0x0c4a26, 0x126433, 0x197a3e, 0x248c4a, 0x165a30];
    const goldenAngle = 2.39996323;

    for (let i = 0; i < count; i++) {
      // Bias slightly more foliage toward wider lower tiers so silhouette stays dense & lush.
      const t = i / count;
      const h = Math.pow(t, 0.74); // 0 at bottom -> 1 at top
      const y = this.treeBottomY + h * this.treeHeight;
      const maxR = treeRadiusAt(h) * 0.88;
      // Fill both outer shell and inner volume without poking past ornaments/pendants.
      const shellFactor = i % 3 === 0 ? 0.38 + Math.random() * 0.42 : 0.7 + Math.random() * 0.24;
      const r = maxR * shellFactor;
      const angle = i * goldenAngle + (Math.random() - 0.5) * 0.28;

      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;

      this.foliageTreePos[i * 3] = x;
      this.foliageTreePos[i * 3 + 1] = y;
      this.foliageTreePos[i * 3 + 2] = z;

      // Orient boughs drooping outward from center axis like real spruce branches.
      _v1.set(x, 0, z);
      if (_v1.lengthSq() < 1e-4) _v1.set(1, 0, 0);
      _v1.normalize();
      _v2.set(_v1.x, -0.35 - (1 - h) * 0.2, _v1.z).normalize();
      _q1.setFromUnitVectors(_up, _v2);
      _euler.setFromQuaternion(_q1);

      this.foliageTreeEuler[i * 3] = _euler.x;
      this.foliageTreeEuler[i * 3 + 1] = _euler.y;
      this.foliageTreeEuler[i * 3 + 2] = _euler.z;

      const sc = (0.68 + (1 - h) * 0.66) * (0.85 + Math.random() * 0.3) * (this.isMobile ? 1.32 : 1.0);
      this.foliageScale[i] = sc;
      this.foliagePhase[i] = Math.random() * Math.PI * 2;

      // Scatter target: radiate outward into a wide 3D constellation
      const sRadius = 3.4 + Math.random() * 4.6;
      const sTheta = angle + (Math.random() - 0.5) * 1.1;
      const sPhi = (Math.random() - 0.5) * Math.PI * 0.85;
      this.foliageScatterPos[i * 3] = Math.cos(sTheta) * Math.cos(sPhi) * sRadius;
      this.foliageScatterPos[i * 3 + 1] = Math.sin(sPhi) * sRadius * 0.85 + 0.35;
      this.foliageScatterPos[i * 3 + 2] = Math.sin(sTheta) * Math.cos(sPhi) * sRadius;

      color.setHex(palette[i % palette.length]);
      // Slightly brighter emerald toward outer tips & top for depth
      color.offsetHSL((Math.random() - 0.5) * 0.025, 0.04, shellFactor > 0.88 ? 0.05 : -0.02);
      this.foliageMesh.setColorAt(i, color);
    }
    this.foliageMesh.instanceColor.needsUpdate = true;
    this.treeGroup.add(this.foliageMesh);
  }

  _initGlowingParticles() {
    const count = this.isMobile ? 540 : 2500;
    this.particleCount = count;

    this.pCurPos = new Float32Array(count * 3);
    this.pTreePos = new Float32Array(count * 3);
    this.pScatterPos = new Float32Array(count * 3);
    this.pNormH = new Float32Array(count);
    this.pBaseAngle = new Float32Array(count);
    this.pPhase = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    const color = new THREE.Color();
    const goldenAngle = 2.39996323;

    for (let i = 0; i < count; i++) {
      const h = Math.pow(Math.random(), 0.82);
      const y = this.treeBottomY + h * this.treeHeight;
      const maxR = treeRadiusAt(h);
      // Position glowing particles around the outer foliage envelope so soft shimmer envelops the whole tree.
      const r = maxR * (0.88 + Math.random() * 0.34) + 0.06;
      const angle = i * goldenAngle + Math.random() * 0.4;

      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;

      this.pTreePos[i * 3] = x;
      this.pTreePos[i * 3 + 1] = y;
      this.pTreePos[i * 3 + 2] = z;

      this.pCurPos[i * 3] = x;
      this.pCurPos[i * 3 + 1] = y;
      this.pCurPos[i * 3 + 2] = z;

      this.pNormH[i] = h;
      this.pBaseAngle[i] = angle;
      this.pPhase[i] = Math.random() * Math.PI * 2;

      // Scatter coordinates
      const sr = 3.2 + Math.random() * 5.8;
      const st = Math.random() * Math.PI * 2;
      const sp = Math.acos(2 * Math.random() - 1);
      this.pScatterPos[i * 3] = sr * Math.sin(sp) * Math.cos(st);
      this.pScatterPos[i * 3 + 1] = sr * Math.cos(sp) * 0.78 + 0.3;
      this.pScatterPos[i * 3 + 2] = sr * Math.sin(sp) * Math.sin(st);

      const pick = Math.random();
      if (pick < 0.44) color.setHex(0xffe08a); // warm gold
      else if (pick < 0.72) color.setHex(0x52e08e); // luminous emerald
      else if (pick < 0.88) color.setHex(0xfff5dc); // champagne white
      else color.setHex(0x7fd8ff); // crisp frost sparkle

      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = (0.22 + Math.random() * 0.3) * (this.isMobile ? 1.25 : 1.0);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pCurPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(this.pPhase, 1));

    this.particleUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: this.glowTex },
      uBoost: { value: 1.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.particleUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vTwinkle;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uBoost;
        void main() {
          vColor = color;
          vTwinkle = 0.62 + 0.38 * sin(uTime * 2.6 + aPhase);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uBoost * uPixelRatio * (270.0 / max(1.0, -mv.z));
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.02) discard;
          gl_FragColor = vec4(vColor * (0.95 + 0.45 * vTwinkle), tex.a * vTwinkle);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.treeParticles = new THREE.Points(geo, mat);
    this.treeGroup.add(this.treeParticles);
  }

  _initOrnaments() {
    const count = this.isMobile ? 36 : 88;
    this.ornamentCount = count;

    const geo = new THREE.SphereGeometry(0.145, this.isMobile ? 10 : 16, this.isMobile ? 8 : 12);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.72,
      roughness: 0.16,
      emissive: 0x2a1c10,
      emissiveIntensity: 0.55,
    });

    this.ornamentMesh = new THREE.InstancedMesh(geo, mat, count);
    this.ornTreePos = new Float32Array(count * 3);
    this.ornScatterPos = new Float32Array(count * 3);
    this.ornScale = new Float32Array(count);
    this.ornPhase = new Float32Array(count);

    const palette = [0xe63946, 0xf7c948, 0x2f88ff, 0x2ec476, 0xf28482, 0xf4ece1, 0xc77dff];
    const color = new THREE.Color();
    const goldenAngle = 2.39996323;

    for (let i = 0; i < count; i++) {
      const h = 0.05 + (i / count) * 0.87;
      const y = this.treeBottomY + h * this.treeHeight;
      const r = treeRadiusAt(h) * 1.02 + 0.08;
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

      this.ornScale[i] = 0.82 + Math.random() * 0.42;
      this.ornPhase[i] = Math.random() * Math.PI * 2;

      color.setHex(palette[i % palette.length]);
      this.ornamentMesh.setColorAt(i, color);
    }
    this.ornamentMesh.instanceColor.needsUpdate = true;
    this.treeGroup.add(this.ornamentMesh);
  }

  _initFairyLights() {
    const count = this.isMobile ? 120 : 380;
    this.lightCount = count;

    this.lightCurPos = new Float32Array(count * 3);
    this.lightTreePos = new Float32Array(count * 3);
    this.lightScatterPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    const wirePoints = [];
    const lightPalette = [0xffdf7d, 0xffae42, 0xfff6dd, 0xff5e6c, 0x7ae2ff];
    const color = new THREE.Color();
    const turns = 6.5;

    for (let i = 0; i < count; i++) {
      const h = 0.02 + (i / (count - 1)) * 0.94;
      const y = this.treeBottomY + h * this.treeHeight;
      const angle = h * Math.PI * 2 * turns;
      const r = treeRadiusAt(h) * 1.08 + 0.08;

      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      this.lightTreePos[i * 3] = x;
      this.lightTreePos[i * 3 + 1] = y;
      this.lightTreePos[i * 3 + 2] = z;
      this.lightCurPos[i * 3] = x;
      this.lightCurPos[i * 3 + 1] = y;
      this.lightCurPos[i * 3 + 2] = z;

      wirePoints.push(new THREE.Vector3(x, y, z));

      const sr = 3.6 + Math.random() * 4.8;
      const st = angle + (Math.random() - 0.5) * 0.8;
      const sp = (Math.random() - 0.5) * Math.PI * 0.8;
      this.lightScatterPos[i * 3] = Math.cos(st) * Math.cos(sp) * sr;
      this.lightScatterPos[i * 3 + 1] = Math.sin(sp) * sr * 0.8 + 0.35;
      this.lightScatterPos[i * 3 + 2] = Math.sin(st) * Math.cos(sp) * sr;

      color.setHex(lightPalette[i % lightPalette.length]);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      sizes[i] = (0.44 + (i % 3 === 0 ? 0.14 : 0)) * (this.isMobile ? 1.18 : 1.0);
      phases[i] = i * 0.38;
    }

    // Thin golden garland wire connecting bulbs (fades when tree scatters)
    const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePoints);
    this.garlandWireMat = new THREE.LineBasicMaterial({
      color: 0xe3b856,
      transparent: true,
      opacity: 0.45,
    });
    this.garlandWire = new THREE.Line(wireGeo, this.garlandWireMat);
    this.treeGroup.add(this.garlandWire);

    const bulbGeo = new THREE.BufferGeometry();
    bulbGeo.setAttribute('position', new THREE.BufferAttribute(this.lightCurPos, 3));
    bulbGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    bulbGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    bulbGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.lightUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: this.glowTex },
    };

    const bulbMat = new THREE.ShaderMaterial({
      uniforms: this.lightUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vPulse;
        uniform float uTime;
        uniform float uPixelRatio;
        void main() {
          vColor = color;
          vPulse = 0.65 + 0.35 * sin(uTime * 3.8 - aPhase);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPixelRatio * (285.0 / max(1.0, -mv.z));
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vPulse;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.02) discard;
          gl_FragColor = vec4(vColor * (1.1 + 0.45 * vPulse), tex.a);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.fairyLights = new THREE.Points(bulbGeo, bulbMat);
    this.treeGroup.add(this.fairyLights);
  }

  _initTopStar() {
    this.starGroup = new THREE.Group();
    this.starGroup.position.set(0, this.starY, 0);

    const starGeo = createStarGeometry(0.45, 0.2, 0.14);
    this.starMat = new THREE.MeshStandardMaterial({
      color: 0xffe484,
      emissive: 0xffb824,
      emissiveIntensity: 0.9,
      metalness: 0.82,
      roughness: 0.18,
    });
    this.starMesh = new THREE.Mesh(starGeo, this.starMat);
    this.starGroup.add(this.starMesh);

    this.starHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffd56b,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.starHalo.scale.set(2.2, 2.2, 1);
    this.starGroup.add(this.starHalo);

    this.starFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.flareTex,
        color: 0xfff3c4,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.starFlare.scale.set(2.5, 2.5, 1);
    this.starGroup.add(this.starFlare);

    this.treeGroup.add(this.starGroup);
  }

  _initSpiralVortex() {
    const count = this.isMobile ? 210 : 420;
    this.vortexCount = count;
    this.vortexPos = new Float32Array(count * 3);
    this.vortexSeed = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      this.vortexSeed[i] = i / count;
      color.setHex(i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0xffdf7a : 0xffb732);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.vortexPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.vortexMat = new THREE.PointsMaterial({
      size: this.isMobile ? 0.36 : 0.3,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.spiralVortex = new THREE.Points(geo, this.vortexMat);
    this.spiralVortex.visible = false;
    this.treeGroup.add(this.spiralVortex);
  }

  _initTwinkleStarlight() {
    const count = this.isMobile ? 120 : 250;
    this.twinkleCount = count;
    this.twinklePos = new Float32Array(count * 3);
    this.twinkleBasePos = new Float32Array(count * 3);
    this.twinklePhases = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const r = 1.2 + Math.random() * 5.8;
      const theta = Math.random() * Math.PI * 2;
      const y = 0.2 + Math.random() * 5.2;
      this.twinkleBasePos[i * 3] = Math.cos(theta) * r;
      this.twinkleBasePos[i * 3 + 1] = y;
      this.twinkleBasePos[i * 3 + 2] = Math.sin(theta) * r * 0.85 - 1.2;

      this.twinklePos[i * 3] = this.twinkleBasePos[i * 3];
      this.twinklePos[i * 3 + 1] = this.twinkleBasePos[i * 3 + 1];
      this.twinklePos[i * 3 + 2] = this.twinkleBasePos[i * 3 + 2];

      this.twinklePhases[i] = Math.random() * Math.PI * 2;
      color.setHex(i % 4 === 0 ? 0xfff6d2 : i % 4 === 1 ? 0xffd76a : i % 4 === 2 ? 0x9fe0ff : 0xffb4d0);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
      sizes[i] = 0.24 + Math.random() * 0.34;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.twinklePos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(this.twinklePhases, 1));

    this.twinkleUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uOpacity: { value: 0 },
      uTex: { value: this.flareTex },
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
        void main() {
          vColor = color;
          float tw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 5.2 + aPhase), 2.0);
          vAlpha = tw * uOpacity;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * (0.7 + 0.5 * tw) * uPixelRatio * (310.0 / max(1.0, -mv.z));
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.02 || vAlpha < 0.01) discard;
          gl_FragColor = vec4(vColor * 1.25, tex.a * vAlpha);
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

    const redMat = new THREE.MeshStandardMaterial({
      color: 0xd62828,
      emissive: 0x5c0d0d,
      emissiveIntensity: 0.6,
      roughness: 0.35,
      metalness: 0.25,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0x805a10,
      emissiveIntensity: 0.65,
      metalness: 0.85,
      roughness: 0.2,
    });
    const whiteMat = new THREE.MeshStandardMaterial({
      color: 0xf8f9fa,
      emissive: 0x3a3a44,
      emissiveIntensity: 0.35,
      roughness: 0.6,
    });
    const deerMat = new THREE.MeshStandardMaterial({
      color: 0xa66a3c,
      emissive: 0x3b200c,
      emissiveIntensity: 0.45,
      roughness: 0.7,
    });
    const antlerMat = new THREE.MeshStandardMaterial({
      color: 0xe3c396,
      emissive: 0x4f3b1e,
      emissiveIntensity: 0.4,
      roughness: 0.6,
    });

    // --- Sleigh oriented facing +X ---
    const sleigh = new THREE.Group();
    // Main crimson sleigh body
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.44, 0.56), redMat);
    body.position.set(0, 0.26, 0);
    sleigh.add(body);
    // Curved front dash & backrest
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, 0.56), redMat);
    back.position.set(-0.56, 0.48, 0);
    back.rotation.z = 0.24;
    sleigh.add(back);
    const prow = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.58, 10), goldMat);
    prow.rotation.x = Math.PI / 2;
    prow.position.set(0.6, 0.38, 0);
    sleigh.add(prow);

    // Golden runners
    for (const side of [-0.26, 0.26]) {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.05), goldMat);
      runner.position.set(0.08, 0.02, side);
      sleigh.add(runner);
      const curl = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 6, 12, Math.PI), goldMat);
      curl.position.set(0.82, 0.16, side);
      curl.rotation.z = -Math.PI * 0.5;
      sleigh.add(curl);
    }

    // Gift sack
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshStandardMaterial({
      color: 0x2a9d5c,
      emissive: 0x0d381e,
      emissiveIntensity: 0.45,
      roughness: 0.75,
    }));
    sack.scale.set(1.1, 0.95, 0.95);
    sack.position.set(-0.32, 0.62, 0);
    sleigh.add(sack);

    // Santa figure
    const santaTorso = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 10), redMat);
    santaTorso.position.set(0.12, 0.68, 0);
    sleigh.add(santaTorso);
    const santaHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshStandardMaterial({
      color: 0xffd6ba,
      emissive: 0x442a1a,
      emissiveIntensity: 0.35,
    }));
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

    // Sleigh front warm lantern sprite
    const lantern = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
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

    // --- 3 Galloping Reindeer pulling the sleigh ---
    this.reindeerRigs = [];
    const deerOffsets = [
      { x: 1.95, y: 0.12, z: -0.22, lead: false },
      { x: 2.05, y: 0.14, z: 0.24, lead: false },
      { x: 3.1, y: 0.24, z: 0.0, lead: true }, // Rudolph leading!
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

      // Antlers
      for (const s of [-0.06, 0.06]) {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.26, 5), antlerMat);
        ant.position.set(0.32, 0.72, s);
        ant.rotation.z = 0.28;
        ant.rotation.x = s * 4;
        deer.add(ant);
      }

      // Rudolph glowing red nose on lead reindeer
      if (cfg.lead) {
        const nose = new THREE.Mesh(
          new THREE.SphereGeometry(0.04, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xff3b3b })
        );
        nose.position.set(0.49, 0.55, 0);
        deer.add(nose);
        const noseHalo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.glowTex,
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

      // Articulated legs for galloping motion
      const frontLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.34, 6), deerMat);
      frontLeg.position.set(0.18, 0.06, 0);
      deer.add(frontLeg);
      const backLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.34, 6), deerMat);
      backLeg.position.set(-0.2, 0.06, 0);
      deer.add(backLeg);

      this.sleighGroup.add(deer);
      this.reindeerRigs.push({ group: deer, baseY: cfg.y, frontLeg, backLeg, phase: i * 1.1 });

      // Connect reins from sleigh front to each reindeer harness
      reinPoints.push(new THREE.Vector3(0.58, 0.45, cfg.z * 0.5));
      reinPoints.push(new THREE.Vector3(cfg.x + 0.2, cfg.y + 0.35, cfg.z));
    }

    const reinGeo = new THREE.BufferGeometry().setFromPoints(reinPoints);
    const reinMat = new THREE.LineBasicMaterial({ color: 0xffd67a, transparent: true, opacity: 0.72 });
    this.sleighGroup.add(new THREE.LineSegments(reinGeo, reinMat));

    // Soft moonlight aura behind the sleigh so silhouette pops clearly in dark sky
    const sleighAura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffd98a,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sleighAura.scale.set(4.8, 2.2, 1);
    sleighAura.position.set(1.2, 0.55, -0.35);
    this.sleighGroup.add(sleighAura);

    this.sleighGroup.scale.setScalar(0.95);
    this.scene.add(this.sleighGroup);

    // --- Shimmering stardust wake behind the flying sleigh ---
    const wakeCount = this.isMobile ? 95 : 190;
    this.wakeCount = wakeCount;
    this.wakePos = new Float32Array(wakeCount * 3);
    this.wakeLife = new Float32Array(wakeCount);
    this.wakeVel = new Float32Array(wakeCount * 3);
    this.wakeCursor = 0;

    const wakeGeo = new THREE.BufferGeometry();
    wakeGeo.setAttribute('position', new THREE.BufferAttribute(this.wakePos, 3));
    const wakeMat = new THREE.PointsMaterial({
      size: this.isMobile ? 0.34 : 0.28,
      map: this.glowTex,
      color: 0xffe49c,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sleighWake = new THREE.Points(wakeGeo, wakeMat);
    this.sleighWake.visible = false;
    this.scene.add(this.sleighWake);
  }

  _initSnowflakes() {
    // Layer 1: Crisp visible crystal snowflakes of varying sizes & speeds
    const crystalCount = this.isMobile ? 125 : 540;
    this.snowCrystal = this._createSnowLayer(crystalCount, {
      tex: this.snowTex,
      sizeMin: this.isMobile ? 0.24 : 0.18,
      sizeMax: this.isMobile ? 0.56 : 0.48,
      speedMin: 0.55,
      speedMax: 1.55,
      spreadX: 22,
      spreadY: 16,
      spreadZ: 18,
      opacity: 0.92,
    });

    // Layer 2: Finer distant snow flurries for atmospheric depth
    const fineCount = this.isMobile ? 65 : 340;
    this.snowFine = this._createSnowLayer(fineCount, {
      tex: this.coolGlowTex,
      sizeMin: 0.09,
      sizeMax: 0.22,
      speedMin: 0.28,
      speedMax: 0.78,
      spreadX: 28,
      spreadY: 18,
      spreadZ: 24,
      opacity: 0.65,
    });
  }

  _createSnowLayer(count, cfg) {
    const pos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const sway = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * cfg.spreadX;
      pos[i * 3 + 1] = (Math.random() - 0.5) * cfg.spreadY;
      pos[i * 3 + 2] = (Math.random() - 0.5) * cfg.spreadZ - 1.5;

      const sizeFactor = Math.random();
      sizes[i] = lerp(cfg.sizeMin, cfg.sizeMax, sizeFactor);
      // Larger flakes tend to drift slightly faster while keeping distinct speed variety
      speeds[i] = lerp(cfg.speedMin, cfg.speedMax, 0.35 * sizeFactor + 0.65 * Math.random());
      sway[i] = 0.22 + Math.random() * 0.55;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const uniforms = {
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uTex: { value: cfg.tex },
      uOpacity: { value: cfg.opacity },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute float aSize;
        uniform float uPixelRatio;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPixelRatio * (310.0 / max(1.0, -mv.z));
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
    return { points, pos, speeds, sway, phases, uniforms, cfg, count };
  }

  _initFocusMedallionRig() {
    // Dedicated centered gold-rimmed medallion showcase that flies cleanly from the selected pendant to camera center.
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

    // Ornate double golden bezel ring
    const outerRim = new THREE.Mesh(
      new THREE.TorusGeometry(1.03, 0.055, 16, 64),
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
      new THREE.TorusGeometry(0.975, 0.018, 10, 48),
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
        map: this.glowTex,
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

    // Invisible hit circle on focused medallion so tapping it cycles to the next photo!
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
    const radius = 0.27;

    // Front & back circular photo discs
    const discGeo = new THREE.CircleGeometry(radius, 32);
    const discMat = new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.DoubleSide,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    group.add(disc);

    // Delicate metallic gold border ring + hanging loop
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5cb5c,
      emissive: 0x5c3e08,
      emissiveIntensity: 0.55,
      metalness: 0.88,
      roughness: 0.18,
    });
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.018, 0.024, 12, 32), goldMat);
    group.add(bezel);

    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 8, 16), goldMat);
    bail.position.set(0, radius + 0.065, 0);
    group.add(bail);

    // Subtle rim glow behind pendant
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffd97d,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glow.scale.set(0.85, 0.85, 1);
    glow.position.z = -0.02;
    group.add(glow);

    // Generous invisible touch hit sphere for effortless one-handed mobile tapping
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
      // Distribute evenly across mid-lower to upper-mid tiers outside the foliage tips so medallions never clip.
      const h = n === 1 ? 0.44 : 0.18 + ((i + 0.5) / n) * 0.58;
      const y = this.treeBottomY + h * this.treeHeight;
      const r = treeRadiusAt(h) * 1.12 + 0.28;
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
    this.focusTransition = 0.001; // Restart smooth fly-in from the newly selected pendant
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
    if (paused) {
      this.rotationVelocity *= 0.2;
    }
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

  // Raycast touch/click tap on canvas: returns 'next_photo', 'focused_photo', 'dismissed', or 'none'.
  handleTap(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);

    // 1) If a photo is currently zoomed in center, tapping it cycles to the next photo!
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

    // 2) Check photo pendants hanging on the tree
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

    // 3) Tapping empty night sky while focused returns the photo smoothly to the tree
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

    const maxDpr = this.isMobile ? 1.15 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(dpr);

    // Responsive frustum framing so portrait mobile & landscape desktop both frame the whole tree cleanly.
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const halfTanV = Math.tan(vFovRad * 0.5);
    const halfTanH = halfTanV * aspect;

    const treeVisualHeight = 7.6; // ground halo to star flare + top/bottom UI breathing room
    const treeVisualWidth = 5.5;
    const distV = (treeVisualHeight * 0.5) / halfTanV * 1.3;
    const distH = (treeVisualWidth * 0.5) / halfTanH * 1.24;
    this.baseCameraZ = clamp(Math.max(distV, distH), 10.6, 22.0);

    this.particleUniforms.uPixelRatio.value = dpr;
    this.lightUniforms.uPixelRatio.value = dpr;
    this.twinkleUniforms.uPixelRatio.value = dpr;
    this.snowCrystal.uniforms.uPixelRatio.value = dpr;
    this.snowFine.uniforms.uPixelRatio.value = dpr;
  }

  _updateSnowLayer(layer, dt, t) {
    const { pos, speeds, sway, phases, cfg, count, points } = layer;
    const halfY = cfg.spreadY * 0.5;
    const halfX = cfg.spreadX * 0.5;

    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      let x = pos[idx] + Math.sin(t * 0.75 + phases[i]) * sway[i] * dt;
      let y = pos[idx + 1] - speeds[i] * dt;

      if (y < -halfY) {
        y = halfY;
        x = (Math.random() - 0.5) * cfg.spreadX;
      }
      if (x > halfX) x -= cfg.spreadX;
      else if (x < -halfX) x += cfg.spreadX;

      pos[idx] = x;
      pos[idx + 1] = y;
    }
    points.geometry.attributes.position.needsUpdate = true;
  }

  _updateSpiralVortex(dt, t) {
    let waveH = 0;
    let showVortex = false;
    let vortexOpacity = 0;

    if (this.spiralAnim.active) {
      this.spiralAnim.elapsed += dt;
      const p = clamp(this.spiralAnim.elapsed / this.spiralAnim.duration, 0, 1);
      // Smooth ease-in-out climb from bottom (0) to top star (1.06)
      waveH = smoothstep(0, 1, p) * 1.06;
      showVortex = true;
      vortexOpacity = p < 0.85 ? 0.95 : lerp(0.95, 0, (p - 0.85) / 0.15);

      if (p >= 0.88 && !this.spiralAnim.starIgnited) {
        this.spiralAnim.starIgnited = true;
        this.starGlowBoost = 1.0;
        this.twinkleIntensity = 1.0;
        this.triggerSantaSleigh();
        if (this.onStarLit) this.onStarLit();
      }
      if (p >= 1) {
        this.spiralAnim.active = false;
      }
    } else if (this.liveSpiralPreview > 0.12) {
      waveH = this.liveSpiralPreview * 0.88;
      showVortex = true;
      vortexOpacity = clamp((this.liveSpiralPreview - 0.12) * 0.95, 0, 0.75);
    }

    this.spiralVortex.visible = showVortex;
    if (showVortex) {
      this.vortexMat.opacity = vortexOpacity;
      const bandWidth = 0.28;
      for (let i = 0; i < this.vortexCount; i++) {
        const s = this.vortexSeed[i];
        const h = clamp(waveH - s * bandWidth, 0, 1.04);
        const y = this.treeBottomY + h * (this.treeHeight + 0.3);
        const coneR = h >= 1.0 ? 0.08 : treeRadiusAt(h) * (1.08 - 0.18 * (1 - s));
        const theta = h * Math.PI * 10 - t * 6.5 + (i % 3) * 2.09;
        const jitter = (1 - s) * 0.12;
        this.vortexPos[i * 3] = Math.cos(theta) * (coneR + jitter);
        this.vortexPos[i * 3 + 1] = y;
        this.vortexPos[i * 3 + 2] = Math.sin(theta) * (coneR + jitter);
      }
      this.spiralVortex.geometry.attributes.position.needsUpdate = true;
    }

    return { active: showVortex, waveH };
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

    // Graceful soaring background sky arc from left-back -> high behind star -> right-far
    const x = lerp(-12.5, 12.5, u);
    const arcY = 2.6 + Math.sin(u * Math.PI) * 2.55 + Math.sin(u * Math.PI * 5) * 0.16;
    const z = -6.8 + Math.sin(u * Math.PI) * 2.2;

    // Look ahead slightly to orient sleigh cleanly along flight tangent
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

    // Animate reindeer galloping stride
    for (const rig of this.reindeerRigs) {
      const stride = Math.sin(t * 13 + rig.phase);
      rig.group.position.y = rig.baseY + Math.abs(stride) * 0.11;
      rig.frontLeg.rotation.z = stride * 0.65;
      rig.backLeg.rotation.z = -stride * 0.65;
    }

    // Emit stardust wake behind the sleigh runners
    for (let k = 0; k < 2; k++) {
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

    // Target world position right in front of the camera center
    this.camera.getWorldDirection(_v1);
    const viewDist = 5.0;
    _v2.copy(this.camera.position).addScaledVector(_v1, viewDist);

    // Compute responsive medallion radius (~44% of minor viewport dimension at viewDist)
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visH = 2 * viewDist * Math.tan(vFovRad * 0.5);
    const visW = visH * this.camera.aspect;
    const targetScale = Math.min(visH, visW) * 0.23;

    // Origin pendant world position (for seamless fly-out/fly-back)
    const originIdx = hasFocus ? this.focusedPhotoIndex : this.lastFocusedPhotoIndex;
    if (originIdx >= 0 && originIdx < this.photos.length) {
      this.photos[originIdx].group.getWorldPosition(_v3);
    } else {
      _v3.set(0, 0.3, 0);
    }

    this.focusGroup.position.lerpVectors(_v3, _v2, ease);
    this.focusGroup.quaternion.copy(this.camera.quaternion);
    this.focusGroup.scale.setScalar(lerp(0.27, targetScale, ease));
  }

  update() {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedTime += dt;
    const t = this.elapsedTime;

    // Smooth scatter interpolation
    const scatterRate = this.targetScatter > this.scatter ? 3.2 : 4.2;
    this.scatter += (this.targetScatter - this.scatter) * Math.min(1, dt * scatterRate);
    const sc = smoothstep(0, 1, this.scatter);

    // Smooth zoom & camera orbit pitch
    this.zoomFactor += (this.targetZoomFactor - this.zoomFactor) * Math.min(1, dt * 6.5);
    this.cameraPitch += (this.targetCameraPitch - this.cameraPitch) * Math.min(1, dt * 6.5);
    const camDist = this.baseCameraZ * this.zoomFactor;
    this.camera.position.set(
      0,
      0.38 + Math.sin(this.cameraPitch) * camDist,
      Math.cos(this.cameraPitch) * camDist
    );
    this.camera.lookAt(0, 0.12, 0);

    // Scene rotation: stop smoothly while holding Fist; slow gentle drift otherwise + inertial impulses
    if (!this.autoRotatePaused) {
      const baseAutoSpeed = lerp(0.2, 0.32, sc);
      this.rotationY += (baseAutoSpeed + this.rotationVelocity) * dt;
      this.rotationVelocity *= Math.pow(0.06, dt);
    } else {
      this.rotationVelocity *= Math.pow(0.002, dt);
    }
    this.treeGroup.rotation.y = this.rotationY;

    // Trunk & floor halo recede gently during scatter
    const solidVis = Math.max(0.001, 1 - sc * 0.92);
    this.trunk.scale.set(solidVis, solidVis, solidVis);
    this.floorHalo.material.opacity = 0.42 * (1 - sc * 0.85);
    this.garlandWireMat.opacity = 0.45 * (1 - sc);
    for (let i = 0; i < this.coreGlowSprites.length; i++) {
      this.coreGlowSprites[i].material.opacity = (i === 2 ? 0.24 : 0.26) * (1 - sc * 0.55);
    }

    // 1) Update spiral vortex & wave height
    const spiral = this._updateSpiralVortex(dt, t);

    // Skip heavy per-element CPU morphing & GPU buffer uploads when tree is fully assembled and idle.
    const isMorphing = sc > 0.001 || Math.abs(this.targetScatter - this.scatter) > 0.001;
    const needsGeoUpdate = isMorphing || spiral.active || this._needsRestSnap;

    if (needsGeoUpdate) {
      const snapToRest = !isMorphing && !spiral.active;
      const effSc = snapToRest ? 0 : sc;

      // 2) Update foliage InstancedMesh
      for (let i = 0; i < this.foliageCount; i++) {
        const ix = i * 3;
        const x = lerp(this.foliageTreePos[ix], this.foliageScatterPos[ix], effSc);
        const y = lerp(this.foliageTreePos[ix + 1], this.foliageScatterPos[ix + 1], effSc);
        const z = lerp(this.foliageTreePos[ix + 2], this.foliageScatterPos[ix + 2], effSc);
        const bob = effSc > 0 ? Math.sin(t * 1.4 + this.foliagePhase[i]) * (0.015 + effSc * 0.14) : 0;

        _dummy.position.set(x, y + bob, z);
        _dummy.rotation.set(
          this.foliageTreeEuler[ix] + effSc * Math.sin(t + this.foliagePhase[i]) * 0.6,
          this.foliageTreeEuler[ix + 1] + effSc * t * 0.4,
          this.foliageTreeEuler[ix + 2]
        );
        _dummy.scale.setScalar(this.foliageScale[i] * lerp(1, 0.72, effSc));
        _dummy.updateMatrix();
        this.foliageMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.foliageMesh.instanceMatrix.needsUpdate = true;

      // 3) Update glowing tree particles (scatter + slow galaxy swirl + spiral-up vortex wave!)
      const swirlAngle = effSc * t * 0.24;
      const cosSwirl = Math.cos(swirlAngle);
      const sinSwirl = Math.sin(swirlAngle);

      for (let i = 0; i < this.particleCount; i++) {
        const ix = i * 3;
        const sx = this.pScatterPos[ix];
        const sz = this.pScatterPos[ix + 2];
        const rotSx = sx * cosSwirl - sz * sinSwirl;
        const rotSz = sx * sinSwirl + sz * cosSwirl;

        let x = lerp(this.pTreePos[ix], rotSx, effSc);
        let y = lerp(this.pTreePos[ix + 1], this.pScatterPos[ix + 1], effSc);
        let z = lerp(this.pTreePos[ix + 2], rotSz, effSc);

        if (spiral.active) {
          const dh = spiral.waveH - this.pNormH[i];
          if (dh > -0.08 && dh < 0.34) {
            const pull = Math.sin(clamp((dh + 0.08) / 0.42, 0, 1) * Math.PI);
            const spin = pull * 2.2;
            const cs = Math.cos(spin);
            const sn = Math.sin(spin);
            const rx = x * cs - z * sn;
            const rz = x * sn + z * cs;
            x = lerp(x, rx * 0.82, pull * 0.75);
            z = lerp(z, rz * 0.82, pull * 0.75);
            y += pull * 0.65;
          }
        }

        this.pCurPos[ix] = x;
        this.pCurPos[ix + 1] =
          y + (effSc > 0 ? Math.sin(t * 1.9 + this.pPhase[i]) * (0.02 + effSc * 0.09) : 0);
        this.pCurPos[ix + 2] = z;
      }
      this.treeParticles.geometry.attributes.position.needsUpdate = true;

      // 4) Update colorful ornaments
      for (let i = 0; i < this.ornamentCount; i++) {
        const ix = i * 3;
        _dummy.position.set(
          lerp(this.ornTreePos[ix], this.ornScatterPos[ix], effSc),
          lerp(this.ornTreePos[ix + 1], this.ornScatterPos[ix + 1], effSc) +
            (effSc > 0 ? Math.sin(t * 1.6 + this.ornPhase[i]) * (0.018 + effSc * 0.12) : 0),
          lerp(this.ornTreePos[ix + 2], this.ornScatterPos[ix + 2], effSc)
        );
        _dummy.rotation.set(0, effSc > 0 ? t * 0.6 + this.ornPhase[i] : this.ornPhase[i], 0);
        _dummy.scale.setScalar(this.ornScale[i]);
        _dummy.updateMatrix();
        this.ornamentMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.ornamentMesh.instanceMatrix.needsUpdate = true;

      // 5) Update fairy light bulbs
      for (let i = 0; i < this.lightCount; i++) {
        const ix = i * 3;
        this.lightCurPos[ix] = lerp(this.lightTreePos[ix], this.lightScatterPos[ix], effSc);
        this.lightCurPos[ix + 1] = lerp(this.lightTreePos[ix + 1], this.lightScatterPos[ix + 1], effSc);
        this.lightCurPos[ix + 2] = lerp(this.lightTreePos[ix + 2], this.lightScatterPos[ix + 2], effSc);
      }
      this.fairyLights.geometry.attributes.position.needsUpdate = true;

      this._needsRestSnap = !snapToRest;
    }

    this.particleUniforms.uTime.value = t;
    this.particleUniforms.uBoost.value = 1.0 + this.starGlowBoost * 0.28 + (spiral.active ? 0.16 : 0);
    this.lightUniforms.uTime.value = t;

    // 6) Update uploaded photo pendants (hang neatly on tree & scatter smoothly with open palm)
    for (let i = 0; i < this.photos.length; i++) {
      const p = this.photos[i];
      p.group.position.lerpVectors(p.treePos, p.scatterPos, sc);
      p.group.position.y += Math.sin(t * 1.5 + p.phase) * (0.02 + sc * 0.1);
      // Billboard softly toward camera while preserving upright pendant feel
      p.group.lookAt(this.camera.position);
      // Dim hanging twin slightly while it is expanded in the center showcase
      const isFocused = i === this.focusedPhotoIndex && this.focusTransition > 0.3;
      p.group.scale.setScalar(isFocused ? 0.5 : 1.0);
    }

    // 7) Update top star glow, spin, & new twinkling starlight burst
    this.starGlowBoost = Math.max(0, this.starGlowBoost - dt * 0.14);
    if (this.twinkleIntensity > 0) {
      this.twinkleIntensity = Math.max(0, this.twinkleIntensity - dt * 0.075);
      this.twinkleStars.visible = this.twinkleIntensity > 0.01;
      this.twinkleUniforms.uOpacity.value = clamp(this.twinkleIntensity * 1.25, 0, 1);
      this.twinkleUniforms.uTime.value = t;
      this.twinkleStars.rotation.y = t * 0.05;
    }

    const starPulse = 1 + 0.08 * Math.sin(t * 3.1) + this.starGlowBoost * 0.65;
    this.starGroup.position.y = this.starY + sc * 0.55;
    this.starMesh.rotation.y = t * (0.85 + this.starGlowBoost * 2.8);
    this.starMat.emissiveIntensity = 0.95 + this.starGlowBoost * 2.6;
    this.starLight.intensity = 2.8 + this.starGlowBoost * 8.5;
    this.starHalo.scale.set(2.2 * starPulse, 2.2 * starPulse, 1);
    this.starHalo.material.opacity = clamp(0.7 + this.starGlowBoost * 0.3, 0, 1);
    this.starFlare.scale.set((2.5 + this.starGlowBoost * 3.6) * starPulse, (2.5 + this.starGlowBoost * 3.6) * starPulse, 1);
    this.starFlare.material.opacity = clamp(0.58 + this.starGlowBoost * 0.42, 0, 1);
    this.starFlare.material.rotation = t * 0.25;

    // 8) Update Santa & reindeer sleigh flyby
    this._updateSantaSleigh(dt, t);

    // 9) Update snow layers
    this._updateSnowLayer(this.snowCrystal, dt, t);
    this._updateSnowLayer(this.snowFine, dt, t);

    // 10) Update focused zoomed photo showcase
    this._updatePhotoFocus(dt);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.renderer.dispose();
  }
}

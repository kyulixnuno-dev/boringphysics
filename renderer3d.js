/**
 * boringphysics - Ultra-Realistic 3D PBR Rendering Engine (Three.js)
 * Golden-hour coastal proving ground atmosphere with ACES Filmic tone mapping,
 * procedural HDR-style PMREM reflections, Rayleigh sky dome shader,
 * distant city skyline, weathered asphalt yard, high-res procedural PBR maps
 * (albedo/bump/roughness), physical refractive glass & ice, Fresnel water shader,
 * sculpted 3D human ragdoll, detailed 3D buggy, volumetric lasers, and
 * dynamic explosion flash lighting.
 */
(function (global) {
  'use strict';
  const PS = (global.PS = global.PS || {});
  const THREE = global.THREE;
  if (!THREE) {
    console.warn('THREE global not found.');
    return;
  }

  function seededRand(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class PhysicsRenderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.width = Math.max(300, canvas.clientWidth || window.innerWidth);
    this.height = Math.max(200, canvas.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputEncoding = THREE.sRGBEncoding;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x1f3644, 0.0085);

    this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.15, 420);
    this.camera.position.set(1.5, 2.2, 23.5);

    this.controls = new THREE.OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 85;
    this.controls.target.set(0, -1.2, 0);
    // Keep left-click free for physics tools; right/middle mouse orbits/pans!
    this.controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.update();

    // Compatibility camera mirror object for shared app code
    this.cam = { x: 0, y: 0, scale: 42 };
    this.followBodyId = null;
    this.cameraMode = 'cinematic'; // cinematic, side, low, follow_car, follow_human

    this.overlays = {
      grid: false,
      shadows: true,
      textures: true,
      bevels: true,
      velocity: false,
      forces: false,
      contacts: false,
      com: false,
      aabb: false,
      stress: false,
      thermal: false,
      emFields: false,
      trails: false,
      trajectory: true,
      sleepingTint: false,
      rulers: false,
    };
    PS.overlaysRef = this.overlays;

    this.selectedIds = new Set();
    this.hoverBodyId = null;
    this.toolPreview = null;

    // Scene object caches
    this.bodyMeshes = new Map();
    this.jointLines = [];
    this.laserMeshes = [];
    this.fluidInstanced = null;
    this.fxPool = [];
    this.flashLights = [];
    this.softMeshes = new Map();
    this.clothMeshes = new Map();
    this.waterMesh = null;
    this.waterUniforms = null;
    this.grabLine = null;
    this.previewMesh = null;
    this.rayPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.raycaster = new THREE.Raycaster();

    // Procedural Golden-Hour HDR-Style Environment Map (zero external dependencies)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x285870);
    // Warm golden sun softbox
    const sunPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 22),
      new THREE.MeshBasicMaterial({ color: 0xffe0aa })
    );
    sunPanel.position.set(22, 18, 22);
    sunPanel.lookAt(0, 0, 0);
    envScene.add(sunPanel);
    // Cool zenith sky panel
    const skyPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshBasicMaterial({ color: 0x56a8e8 })
    );
    skyPanel.position.set(0, 30, 0);
    skyPanel.rotation.x = Math.PI / 2;
    envScene.add(skyPanel);
    // Sunset horizon bounce
    const horizPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 14),
      new THREE.MeshBasicMaterial({ color: 0xf29f60 })
    );
    horizPanel.position.set(-24, 5, -18);
    horizPanel.lookAt(0, 0, 0);
    envScene.add(horizPanel);
    // Ground bounce
    const groundPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshBasicMaterial({ color: 0x2c3036 })
    );
    groundPanel.position.set(0, -18, 0);
    groundPanel.rotation.x = -Math.PI / 2;
    envScene.add(groundPanel);
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();

    // Build PBR material library
    this.pbrMaterials = {};
    this._buildMaterialLibrary();

    // Build atmospheric sky, sun, lights, proving ground yard, distant skyline
    this._buildLighting();
    this._buildSkyDome();
    this._buildProvingGround();
    this._buildWaterPool();
    this._buildFluidInstanced();
    this._buildFxPool();
    this._buildFlashLights();
    this._buildGrabAndPreview();
  }

  // ==================== PROCEDURAL HIGH-RES PBR MAPS ====================
  _makePBRTextures(kind, baseHex) {
    const size = 512;
    const cAlb = document.createElement('canvas');
    const cBum = document.createElement('canvas');
    const cRou = document.createElement('canvas');
    cAlb.width = cBum.width = cRou.width = size;
    cAlb.height = cBum.height = cRou.height = size;
    const a = cAlb.getContext('2d');
    const b = cBum.getContext('2d');
    const r = cRou.getContext('2d');
    const rand = seededRand(kind.split('').reduce((s, ch) => s * 31 + ch.charCodeAt(0), 91));

    a.fillStyle = baseHex;
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    r.fillStyle = '#909090';
    r.fillRect(0, 0, size, size);

    if (kind === 'asphalt' || kind === 'concrete' || kind === 'granite') {
      const count = kind === 'asphalt' ? 16000 : 9500;
      for (let i = 0; i < count; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const s = 1 + rand() * (kind === 'granite' ? 4.2 : 2.6);
        const light = rand() > 0.48;
        const alpha = 0.04 + rand() * 0.14;
        a.fillStyle = light ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.2})`;
        a.fillRect(x, y, s, s);
        const bv = Math.round(90 + rand() * 90);
        b.fillStyle = `rgb(${bv},${bv},${bv})`;
        b.fillRect(x, y, s, s);
        const rv = Math.round(kind === 'asphalt' ? 165 + rand() * 75 : 140 + rand() * 80);
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(x, y, s * 1.4, s * 1.4);
      }
      if (kind === 'asphalt') {
        // Subtle wet-sheen puddle patches for GTA-style ground specular reflections
        for (let i = 0; i < 6; i++) {
          const px = rand() * size;
          const py = rand() * size;
          const rad = 55 + rand() * 90;
          const rg = r.createRadialGradient(px, py, 8, px, py, rad);
          rg.addColorStop(0, 'rgba(28,28,28,0.85)');
          rg.addColorStop(0.65, 'rgba(70,70,70,0.45)');
          rg.addColorStop(1, 'rgba(180,180,180,0)');
          r.fillStyle = rg;
          r.beginPath(); r.arc(px, py, rad, 0, Math.PI * 2); r.fill();
          const ag = a.createRadialGradient(px, py, 8, px, py, rad);
          ag.addColorStop(0, 'rgba(10,14,18,0.38)');
          ag.addColorStop(1, 'rgba(10,14,18,0)');
          a.fillStyle = ag;
          a.beginPath(); a.arc(px, py, rad, 0, Math.PI * 2); a.fill();
        }
      }
    } else if (kind === 'brushed') {
      r.fillStyle = '#484848';
      r.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y++) {
        const v = (rand() - 0.5) * 0.14;
        a.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
        a.fillRect(0, y, size, 1);
        const bv = Math.round(128 + v * 280);
        b.fillStyle = `rgb(${bv},${bv},${bv})`;
        b.fillRect(0, y, size, 1);
        const rv = Math.round(52 + rand() * 58);
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(0, y, size, 1);
      }
      // Subtle panel rivets / seam lines
      a.strokeStyle = 'rgba(0,0,0,0.22)';
      a.lineWidth = 2;
      a.strokeRect(12, 12, size - 24, size - 24);
      b.strokeStyle = '#303030';
      b.lineWidth = 3;
      b.strokeRect(12, 12, size - 24, size - 24);
    } else if (kind === 'wood') {
      r.fillStyle = '#b4b4b4';
      r.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 2) {
        const waveAmp = 4 + rand() * 5;
        const dark = y % 8 === 0;
        a.strokeStyle = dark ? 'rgba(38,18,6,0.34)' : 'rgba(255,215,160,0.09)';
        a.lineWidth = dark ? 2.2 : 1.0;
        b.strokeStyle = dark ? '#585858' : '#969696';
        b.lineWidth = 1.6;
        a.beginPath(); b.beginPath();
        for (let x = 0; x <= size; x += 16) {
          const wy = y + Math.sin((x / size) * Math.PI * 2 + y * 0.04) * waveAmp;
          if (x === 0) { a.moveTo(x, wy); b.moveTo(x, wy); }
          else { a.lineTo(x, wy); b.lineTo(x, wy); }
        }
        a.stroke(); b.stroke();
      }
    } else if (kind === 'rubber') {
      r.fillStyle = '#d4d4d4';
      r.fillRect(0, 0, size, size);
      for (let i = -size; i < size * 2; i += 28) {
        a.strokeStyle = 'rgba(0,0,0,0.45)';
        a.lineWidth = 10;
        b.strokeStyle = '#202020';
        b.lineWidth = 12;
        a.beginPath(); a.moveTo(i, 0); a.lineTo(i + size * 0.45, size); a.stroke();
        b.beginPath(); b.moveTo(i, 0); b.lineTo(i + size * 0.45, size); b.stroke();
      }
    } else if (kind === 'hazard') {
      a.fillStyle = '#c83c32';
      a.fillRect(0, 0, size, size);
      a.fillStyle = '#1b1d22';
      for (let i = -size; i < size * 2; i += 64) {
        a.beginPath();
        a.moveTo(i, 0); a.lineTo(i + 32, 0);
        a.lineTo(i - 32, size); a.lineTo(i - 64, size);
        a.closePath();
        a.fill();
      }
    }

    const mk = (canvas, isColor) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      if (isColor) tex.encoding = THREE.sRGBEncoding;
      return tex;
    };
    return {
      map: mk(cAlb, true),
      bumpMap: mk(cBum, false),
      roughnessMap: mk(cRou, false),
    };
  }

  _buildMaterialLibrary() {
    const texBrushedSteel = this._makePBRTextures('brushed', '#9aa8b8');
    const texAlum = this._makePBRTextures('brushed', '#cdd6df');
    const texCopper = this._makePBRTextures('brushed', '#c87d52');
    const texGold = this._makePBRTextures('brushed', '#e5b84b');
    const texTungsten = this._makePBRTextures('brushed', '#4a5159');
    const texOak = this._makePBRTextures('wood', '#a87444');
    const texBalsa = this._makePBRTextures('wood', '#d8b482');
    const texCork = this._makePBRTextures('concrete', '#bc9266');
    const texConcrete = this._makePBRTextures('concrete', '#8c9198');
    const texGranite = this._makePBRTextures('granite', '#6a7078');
    const texRubber = this._makePBRTextures('rubber', '#272b32');
    const texHazard = this._makePBRTextures('hazard', '#c83c32');

    this.asphaltTex = this._makePBRTextures('asphalt', '#30363e');
    this.asphaltTex.map.repeat.set(16, 16);
    this.asphaltTex.bumpMap.repeat.set(16, 16);
    this.asphaltTex.roughnessMap.repeat.set(16, 16);

    this.pbrMaterials = {
      steel: new THREE.MeshStandardMaterial({ ...texBrushedSteel, metalness: 0.92, roughness: 0.30, bumpScale: 0.02 }),
      aluminum: new THREE.MeshStandardMaterial({ ...texAlum, metalness: 0.88, roughness: 0.28, bumpScale: 0.015 }),
      copper: new THREE.MeshStandardMaterial({ ...texCopper, metalness: 0.94, roughness: 0.26, bumpScale: 0.018 }),
      gold: new THREE.MeshStandardMaterial({ ...texGold, metalness: 0.98, roughness: 0.16, bumpScale: 0.01 }),
      tungsten: new THREE.MeshStandardMaterial({ ...texTungsten, metalness: 0.90, roughness: 0.38, bumpScale: 0.022 }),
      oak: new THREE.MeshStandardMaterial({ ...texOak, metalness: 0.02, roughness: 0.78, bumpScale: 0.04 }),
      balsa: new THREE.MeshStandardMaterial({ ...texBalsa, metalness: 0.0, roughness: 0.86, bumpScale: 0.03 }),
      cork: new THREE.MeshStandardMaterial({ ...texCork, metalness: 0.0, roughness: 0.92, bumpScale: 0.05 }),
      rubber: new THREE.MeshStandardMaterial({ ...texRubber, metalness: 0.05, roughness: 0.85, bumpScale: 0.06 }),
      concrete: new THREE.MeshStandardMaterial({ ...texConcrete, metalness: 0.02, roughness: 0.88, bumpScale: 0.05 }),
      granite: new THREE.MeshStandardMaterial({ ...texGranite, metalness: 0.05, roughness: 0.68, bumpScale: 0.055 }),
      styrofoam: new THREE.MeshStandardMaterial({ color: 0xe6ebf0, metalness: 0.0, roughness: 0.94 }),
      explosive: new THREE.MeshStandardMaterial({ ...texHazard, metalness: 0.15, roughness: 0.55, bumpScale: 0.02 }),
      mirror: new THREE.MeshStandardMaterial({ color: 0xe8f4ff, metalness: 1.0, roughness: 0.015 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0xcff0ff,
        metalness: 0.0,
        roughness: 0.05,
        transmission: 0.88,
        thickness: 0.8,
        ior: 1.52,
        transparent: true,
        opacity: 0.92,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
      }),
      ice: new THREE.MeshPhysicalMaterial({
        color: 0xcceeff,
        metalness: 0.0,
        roughness: 0.12,
        transmission: 0.76,
        thickness: 0.9,
        ior: 1.31,
        transparent: true,
        opacity: 0.88,
        clearcoat: 0.9,
      }),
    };
  }

  // ==================== LIGHTING & SKY ====================
  _buildLighting() {
    // Golden-hour key sun (GTA 6 warm sunlit coastal aesthetic)
    this.sunLight = new THREE.DirectionalLight(0xffdfb4, 3.2);
    this.sunLight.position.set(22, 28, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 95;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);

    // Cool sky / warm ground hemisphere bounce light
    this.hemiLight = new THREE.HemisphereLight(0x88c9ff, 0x3b352c, 0.95);
    this.scene.add(this.hemiLight);

    // Subtle cool rim backlight from behind for sharp 3D silhouette readability
    this.rimLight = new THREE.DirectionalLight(0x52a8ff, 0.95);
    this.rimLight.position.set(-20, 12, -24);
    this.scene.add(this.rimLight);
  }

  _buildSkyDome() {
    const geo = new THREE.SphereGeometry(260, 40, 28);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(22, 20, -45).normalize() },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform vec3 uSunDir;
        uniform float uTime;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 4; i++) {
            v += amp * noise(p);
            p *= 2.05;
            amp *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);

          // Rich coastal golden-hour sky gradient (GTA 6 vibes!)
          vec3 zenith = vec3(0.05, 0.22, 0.42);
          vec3 midSky = vec3(0.14, 0.46, 0.62);
          vec3 horizon = vec3(0.92, 0.62, 0.42);
          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
          col = mix(col, zenith, smoothstep(0.22, 0.85, h));

          // Sun Mie scattering glow & crisp disk
          float sunAmt = max(dot(dir, uSunDir), 0.0);
          col += vec3(1.0, 0.68, 0.36) * pow(sunAmt, 10.0) * 0.55;
          col += vec3(1.0, 0.92, 0.78) * smoothstep(0.9965, 0.9992, sunAmt) * 2.4;

          // Subtle drifting high-altitude clouds
          if (dir.y > 0.04) {
            vec2 uv = dir.xz / (dir.y + 0.16) * 1.45 + vec2(uTime * 0.012, uTime * 0.004);
            float cl = fbm(uv);
            float cloudMask = smoothstep(0.46, 0.78, cl) * smoothstep(0.04, 0.22, dir.y);
            vec3 cloudCol = mix(vec3(0.75, 0.82, 0.9), vec3(1.0, 0.84, 0.66), pow(sunAmt, 2.0));
            col = mix(col, cloudCol, cloudMask * 0.58);
          }

          // Horizon mist fade
          col = mix(vec3(0.18, 0.29, 0.36), col, smoothstep(-0.08, 0.08, dir.y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyUniforms = mat.uniforms;
    this.skyMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyMesh);
  }

  // ==================== PROVING GROUND ENVIRONMENT ====================
  _buildProvingGround() {
    this.envGroup = new THREE.Group();
    this.scene.add(this.envGroup);

    // Wide weathered asphalt proving ground deck (sits at y = floorY = -6.0)
    const groundGeo = new THREE.BoxGeometry(190, 2.0, 140);
    const groundMat = new THREE.MeshStandardMaterial({
      ...this.asphaltTex,
      roughness: 0.78,
      metalness: 0.08,
      bumpScale: 0.04,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.receiveShadow = true;
    this.groundMesh.position.set(0, -7.0, 0);
    this.envGroup.add(this.groundMesh);

    // Painted concrete testing strip markings (white dashed center line & SI ticks)
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe6e9ee, roughness: 0.65 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xe8b238, roughness: 0.62 });
    const curbFront = new THREE.Mesh(new THREE.BoxGeometry(34, 0.025, 0.16), yellowMat);
    curbFront.position.set(0, -5.985, 2.6);
    curbFront.receiveShadow = true;
    this.envGroup.add(curbFront);
    const curbBack = new THREE.Mesh(new THREE.BoxGeometry(34, 0.025, 0.16), yellowMat);
    curbBack.position.set(0, -5.985, -2.6);
    curbBack.receiveShadow = true;
    this.envGroup.add(curbBack);

    for (let x = -15; x <= 15; x += 2.5) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.02, 0.12), stripeMat);
      dash.position.set(x, -5.988, 0);
      dash.receiveShadow = true;
      this.envGroup.add(dash);
    }

    // Concrete jersey safety barriers flanking the back of the yard
    const barrierMat = this.pbrMaterials.concrete;
    for (let x = -16; x <= 16; x += 4.2) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.05, 0.72), barrierMat);
      b.position.set(x, -5.47, -4.6);
      b.castShadow = true;
      b.receiveShadow = true;
      this.envGroup.add(b);
    }

    // Side structural walls (matching physics arena limits x = +-16)
    const wallMat = new THREE.MeshStandardMaterial({
      ...this.asphaltTex,
      color: 0x5c6773,
      roughness: 0.82,
    });
    this.wallLeftMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 16, 4.4), wallMat);
    this.wallLeftMesh.position.set(-16.6, 2, 0);
    this.wallLeftMesh.castShadow = true;
    this.wallLeftMesh.receiveShadow = true;
    this.envGroup.add(this.wallLeftMesh);

    this.wallRightMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 16, 4.4), wallMat);
    this.wallRightMesh.position.set(16.6, 2, 0);
    this.wallRightMesh.castShadow = true;
    this.wallRightMesh.receiveShadow = true;
    this.envGroup.add(this.wallRightMesh);

    // Tall steel floodlight towers behind the testing yard
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, metalness: 0.82, roughness: 0.38 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffd796, emissiveIntensity: 2.2 });
    [-13.5, 13.5].forEach((px) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 15, 12), poleMat);
      pole.position.set(px, 1.5, -7.2);
      pole.castShadow = true;
      this.envGroup.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.65), lampMat);
      head.position.set(px, 9.0, -6.9);
      this.envGroup.add(head);
    });

    // Distant city skyline silhouette (adds immense GTA-style depth & scale!)
    const rand = seededRand(2026);
    const bldgMat = new THREE.MeshStandardMaterial({ color: 0x1b2834, metalness: 0.55, roughness: 0.32 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffe4ad, emissive: 0xffcc70, emissiveIntensity: 0.9 });
    for (let i = 0; i < 42; i++) {
      const w = 4 + rand() * 8;
      const d = 4 + rand() * 8;
      const h = 14 + rand() * 44;
      const x = (rand() - 0.5) * 190;
      const z = -42 - rand() * 58;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bldgMat);
      tower.position.set(x, h * 0.5 - 6.5, z);
      this.envGroup.add(tower);
      // Warm window band accents
      if (rand() > 0.35) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, h * 0.08, 0.15), winMat);
        band.position.set(x, h * (0.35 + rand() * 0.4) - 6.5, z + d * 0.5 + 0.04);
        this.envGroup.add(band);
      }
    }
  }

  _buildWaterPool() {
    const geo = new THREE.PlaneGeometry(32, 6.4, 48, 8);
    geo.rotateX(-Math.PI / 2);
    this.waterUniforms = {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x1f8fb0) },
      uDeep: { value: new THREE.Color(0x0a3952) },
    };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.waterUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vPos;
        varying vec3 vNorm;
        void main() {
          vec3 p = position;
          float w = sin(p.x * 1.15 + uTime * 2.5) * 0.07 + cos(p.z * 2.2 - uTime * 1.8) * 0.04;
          p.y += w;
          float dx = cos(p.x * 1.15 + uTime * 2.5) * 1.15 * 0.07;
          float dz = -sin(p.z * 2.2 - uTime * 1.8) * 2.2 * 0.04;
          vNorm = normalize(vec3(-dx, 1.0, -dz));
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        varying vec3 vPos;
        varying vec3 vNorm;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vPos);
          float fres = pow(1.0 - max(dot(viewDir, vNorm), 0.0), 3.0);
          vec3 sunDir = normalize(vec3(0.6, 0.7, 0.5));
          vec3 h = normalize(sunDir + viewDir);
          float spec = pow(max(dot(vNorm, h), 0.0), 64.0) * 1.6;
          vec3 skyCol = vec3(0.76, 0.84, 0.94);
          vec3 col = mix(uDeep, uShallow, 0.45 + 0.35 * vNorm.y);
          col = mix(col, skyCol, fres * 0.65) + vec3(1.0, 0.9, 0.72) * spec;
          gl_FragColor = vec4(col, 0.64 + fres * 0.25);
        }
      `,
    });
    this.waterMesh = new THREE.Mesh(geo, mat);
    this.waterMesh.visible = false;
    this.scene.add(this.waterMesh);

    // Front glass tank wall tint for visual depth
    this.waterVolume = new THREE.Mesh(
      new THREE.BoxGeometry(32, 1, 6.4),
      new THREE.MeshPhysicalMaterial({ color: 0x16789c, transparent: true, opacity: 0.28, roughness: 0.1, depthWrite: false })
    );
    this.waterVolume.visible = false;
    this.scene.add(this.waterVolume);
  }

  _buildFluidInstanced() {
    const geo = new THREE.SphereGeometry(0.18, 12, 10);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x38aef0,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.65,
      transparent: true,
      opacity: 0.86,
      ior: 1.33,
    });
    this.fluidInstanced = new THREE.InstancedMesh(geo, mat, 520);
    this.fluidInstanced.count = 0;
    this.fluidInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.fluidInstanced);
  }

  _buildFxPool() {
    const geo = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 220; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0 }));
      m.visible = false;
      this.scene.add(m);
      this.fxPool.push(m);
    }
  }

  _buildFlashLights() {
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffb858, 0, 26, 2);
      this.scene.add(pl);
      this.flashLights.push(pl);
    }
  }

  _buildGrabAndPreview() {
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.grabLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x58a6ff, linewidth: 2 }));
    this.grabLine.visible = false;
    this.scene.add(this.grabLine);

    this.previewMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0x4c9eff, wireframe: true, transparent: true, opacity: 0.75 })
    );
    this.previewMesh.visible = false;
    this.scene.add(this.previewMesh);
  }

  // ==================== GEOMETRY BUILDERS ====================
  _createBodyMesh(b) {
    const mat = this._pickMaterial(b);
    let obj;

    if (b.subType === 'ragdoll') {
      obj = this._buildHumanPartMesh(b);
    } else if (b.isWheel) {
      obj = this._buildWheelMesh(b);
    } else if (b.subType === 'vehicle' && b.shape === 'poly') {
      obj = this._buildVehicleBodyMesh(b, mat);
    } else if (b.shape === 'circle') {
      const geo = new THREE.SphereGeometry(b.radius, 36, 28);
      obj = new THREE.Mesh(geo, mat);
      obj.castShadow = true;
      obj.receiveShadow = true;
      // Add subtle orientation ring band on non-glass spheres so spin is super readable
      if (!PS.MATERIALS[b.material]?.transparent && b.subType !== 'balloon') {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(b.radius * 0.99, Math.max(0.015, b.radius * 0.045), 8, 36),
          new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.4, roughness: 0.4, opacity: 0.35, transparent: true })
        );
        ring.rotation.y = Math.PI / 2;
        obj.add(ring);
      }
    } else {
      const shape = new THREE.Shape();
      const verts = b.gearProfile || b.localVerts;
      for (let i = 0; i < verts.length; i++) {
        if (i === 0) shape.moveTo(verts[i].x, verts[i].y);
        else shape.lineTo(verts[i].x, verts[i].y);
      }
      shape.closePath();
      const depth = b.subType === 'chain' ? 0.24 : b.subType === 'prism' ? 2.2 : b.material === 'mirror' ? 2.0 : 1.15;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: !b.isStatic || b.subType === 'prism',
        bevelThickness: 0.045,
        bevelSize: 0.032,
        bevelSegments: 2,
      });
      geo.translate(0, 0, -depth * 0.5);
      geo.computeVertexNormals();
      obj = new THREE.Mesh(geo, mat);
      obj.castShadow = true;
      obj.receiveShadow = true;

      // Magnetic dipole painted N/S end caps
      if (b.magneticDipole !== 0) {
        const nCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 1.24), new THREE.MeshStandardMaterial({ color: 0xd94242, metalness: 0.5, roughness: 0.35 }));
        nCap.position.x = -0.65;
        const sCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 1.24), new THREE.MeshStandardMaterial({ color: 0x3b7fd9, metalness: 0.5, roughness: 0.35 }));
        sCap.position.x = 0.65;
        obj.add(nCap, sCap);
      }
    }

    obj.userData = { matId: b.material, isStatic: b.isStatic, customColor: b.customColor };
    this.scene.add(obj);
    return obj;
  }

  _buildWheelMesh(b) {
    const g = new THREE.Group();
    const r = b.radius;
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.58, 32), this.pbrMaterials.rubber);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    g.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.61, 20), this.pbrMaterials.aluminum);
    rim.rotation.x = Math.PI / 2;
    g.add(rim);
    const spokeMat = new THREE.MeshStandardMaterial({ color: 0x20262e, metalness: 0.8, roughness: 0.3 });
    for (let k = 0; k < 5; k++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(r * 1.12, r * 0.14, 0.63), spokeMat);
      sp.rotation.z = (k * Math.PI) / 5;
      g.add(sp);
    }
    return g;
  }

  _buildVehicleBodyMesh(b, mat) {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    b.localVerts.forEach((v, i) => (i === 0 ? shape.moveTo(v.x, v.y) : shape.lineTo(v.x, v.y)));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.45, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3 });
    geo.translate(0, 0, -0.725);
    const bodyMesh = new THREE.Mesh(geo, b.name.includes('Canopy') ? this.pbrMaterials.glass : new THREE.MeshPhysicalMaterial({
      color: 0xd95328,
      metalness: 0.72,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }));
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    g.add(bodyMesh);

    if (b.name.includes('Chassis')) {
      // Glowing LED Headlights & Tail Lights
      const hlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0c8, emissiveIntensity: 3.5 });
      const tlMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 2.5 });
      [-0.45, 0.45].forEach((z) => {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.26), hlMat);
        hl.position.set(1.56, 0.05, z);
        g.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.28), tlMat);
        tl.position.set(-1.56, 0.05, z);
        g.add(tl);
      });
    }
    return g;
  }

  _buildHumanPartMesh(b) {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd8a888, roughness: 0.62, metalness: 0.02 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1e5c6b, roughness: 0.78, metalness: 0.04 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2a3340, roughness: 0.85, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x241911, roughness: 0.82 });

    if (b.name.includes('Head')) {
      const g = new THREE.Group();
      const head = new THREE.Mesh(new THREE.SphereGeometry(b.radius, 28, 22), skinMat);
      head.scale.set(0.95, 1.08, 0.96);
      head.castShadow = true;
      g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(b.radius * 1.03, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
      hair.position.y = b.radius * 0.08;
      g.add(hair);
      // Eyes
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 });
      const eL = new THREE.Mesh(new THREE.SphereGeometry(b.radius * 0.12, 10, 10), eyeMat);
      eL.position.set(b.radius * 0.78, b.radius * 0.14, b.radius * 0.34);
      const eR = eL.clone();
      eR.position.z = -b.radius * 0.34;
      g.add(eL, eR);
      return g;
    }

    const mat = b.name.includes('Torso') || b.name.includes('Arm') && !b.name.includes('Fore')
      ? jacketMat
      : b.name.includes('Fore')
        ? skinMat
        : pantsMat;

    const minX = Math.min(...b.localVerts.map((v) => v.x));
    const maxX = Math.max(...b.localVerts.map((v) => v.x));
    const minY = Math.min(...b.localVerts.map((v) => v.y));
    const maxY = Math.max(...b.localVerts.map((v) => v.y));
    const w = maxX - minX;
    const h = maxY - minY;
    const depth = b.name.includes('Torso') ? 0.36 : 0.22;
    const geo = new THREE.CapsuleGeometry(Math.max(0.06, Math.min(w, depth) * 0.52), Math.max(0.08, h * 0.58), 8, 16);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  _pickMaterial(b) {
    if (b.customColor) {
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(b.customColor),
        roughness: b.subType === 'balloon' ? 0.18 : 0.38,
        metalness: b.material === 'steel' ? 0.75 : 0.08,
        clearcoat: b.subType === 'balloon' ? 0.9 : 0.25,
      });
    }
    return this.pbrMaterials[b.material] || this.pbrMaterials.steel;
  }

  // ==================== PUBLIC API ====================
  resize(w, h) {
    this.width = Math.max(100, w);
    this.height = Math.max(100, h);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  worldToScreen(wx, wy) {
    const v = new THREE.Vector3(wx, wy, 0).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.width,
      y: (-v.y * 0.5 + 0.5) * this.height,
    };
  }

  screenToWorld(sx, sy) {
    const ndc = new THREE.Vector2((sx / this.width) * 2 - 1, -(sy / this.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.rayPlane, out);
    return { x: out.x, y: out.y };
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    if (mode === 'cinematic') {
      this.camera.position.set(1.5, 2.2, 23.5);
      this.controls.target.set(0, -1.2, 0);
    } else if (mode === 'side') {
      this.camera.position.set(0, 0.2, 26);
      this.controls.target.set(0, -0.4, 0);
    } else if (mode === 'low') {
      this.camera.position.set(-7.5, -3.5, 16);
      this.controls.target.set(2.0, -2.0, 0);
    }
    this.controls.update();
  }

  resetCamera(world) {
    this.followBodyId = null;
    if (world && !world.hasFloor) {
      this.camera.position.set(0, 2, 28);
      this.controls.target.set(0, 0, 0);
    } else {
      this.setCameraMode('cinematic');
    }
    this.controls.update();
  }

  // ==================== MAIN RENDER FRAME ====================
  render(world) {
    const t = world.time;
    if (this.skyUniforms) this.skyUniforms.uTime.value = t;

    // Camera follow
    if (this.cameraMode === 'follow_car') {
      const car = world.bodies.find((b) => b.name && b.name.includes('Chassis'));
      if (car) {
        this.controls.target.lerp(new THREE.Vector3(car.x, car.y + 0.5, 0), 0.12);
        this.camera.position.lerp(new THREE.Vector3(car.x - 4.5, car.y + 3.2, 13.5), 0.08);
      }
    } else if (this.cameraMode === 'follow_human') {
      const h = world.bodies.find((b) => b.name && b.name.includes('Torso'));
      if (h) {
        this.controls.target.lerp(new THREE.Vector3(h.x, h.y + 0.3, 0), 0.12);
        this.camera.position.lerp(new THREE.Vector3(h.x + 2.5, h.y + 1.8, 10.5), 0.08);
      }
    } else if (this.followBodyId) {
      const fb = world.getBodyById(this.followBodyId);
      if (fb) this.controls.target.lerp(new THREE.Vector3(fb.x, fb.y, 0), 0.12);
    }

    // Subtle camera shake on explosions
    if (world.screenShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * world.screenShake * 0.25;
      this.camera.position.y += (Math.random() - 0.5) * world.screenShake * 0.25;
    }

    this.controls.update();

    // Update arena visibility (orbital preset hides floor/walls)
    this.envGroup.visible = world.hasFloor;
    if (this.groundMesh) this.groundMesh.position.y = world.floorY - 1.0;
    if (this.wallLeftMesh) this.wallLeftMesh.visible = world.hasWalls;
    if (this.wallRightMesh) this.wallRightMesh.visible = world.hasWalls;

    // Sync rigid bodies
    const aliveIds = new Set();
    for (let i = 0; i < world.bodies.length; i++) {
      const b = world.bodies[i];
      aliveIds.add(b.id);
      let mesh = this.bodyMeshes.get(b.id);
      if (!mesh || mesh.userData.matId !== b.material) {
        if (mesh) this.scene.remove(mesh);
        mesh = this._createBodyMesh(b);
        this.bodyMeshes.set(b.id, mesh);
      }
      mesh.position.set(b.x, b.y, 0);
      mesh.rotation.z = b.angle;
      // Selection emissive highlight
      if (mesh.material && mesh.material.emissive && b.temperature < 580) {
        if (this.selectedIds.has(b.id)) {
          mesh.material.emissive.setHex(0x1f5599);
          mesh.material.emissiveIntensity = 0.55;
        } else if (this.hoverBodyId === b.id) {
          mesh.material.emissive.setHex(0x123055);
          mesh.material.emissiveIntensity = 0.25;
        } else {
          mesh.material.emissive.setHex(0x000000);
          mesh.material.emissiveIntensity = 0;
        }
      }
      // Blackbody glow for very hot objects
      if (mesh.material && mesh.material.emissive && b.temperature >= 580) {
        const [r, g, bl] = PS.blackbodyColor(b.temperature * 2.2);
        mesh.material.emissive.setRGB(r / 255, g / 255, bl / 255);
        mesh.material.emissiveIntensity = Math.min(2.2, (b.temperature - 580) / 400);
      }
    }
    for (const [id, mesh] of this.bodyMeshes) {
      if (!aliveIds.has(id)) {
        this.scene.remove(mesh);
        this.bodyMeshes.delete(id);
      }
    }

    // Sync joints as 3D cable/rod lines
    while (this.jointLines.length > world.joints.length) {
      this.scene.remove(this.jointLines.pop());
    }
    for (let i = 0; i < world.joints.length; i++) {
      const j = world.joints[i];
      let line = this.jointLines[i];
      if (!line) {
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xcbd5e1 }));
        this.scene.add(line);
        this.jointLines.push(line);
      }
      const ba = j.bodyA ? world.getBodyById(j.bodyA) : null;
      const bb = j.bodyB ? world.getBodyById(j.bodyB) : null;
      const wa = ba ? world.localToWorld(ba, j.localA) : j.localA;
      const wb = bb ? world.localToWorld(bb, j.localB) : j.localB;
      const pos = line.geometry.attributes.position;
      pos.setXYZ(0, wa.x, wa.y, 0.05);
      pos.setXYZ(1, wb.x, wb.y, 0.05);
      pos.needsUpdate = true;
      line.visible = j.visible && j.type !== 'revolute' && j.type !== 'weld';
      line.material.color.set(this.overlays.stress ? PS.heatmapColor(j.stress) : j.type === 'spring' ? '#f5b942' : '#cfd8e3');
    }

    // Sync water pool
    if (world.waterEnabled && this.waterMesh) {
      const f = PS.FLUID_TYPES[world.waterType] || PS.FLUID_TYPES.water;
      this.waterMesh.visible = true;
      this.waterMesh.position.y = world.waterLevel;
      this.waterUniforms.uTime.value = t;
      const col = new THREE.Color(f.poolTop || '#38b6ff');
      this.waterUniforms.uShallow.value.copy(col);
      this.waterVolume.visible = true;
      const h = Math.max(0.1, world.waterLevel - world.floorY);
      this.waterVolume.scale.set(1, h, 1);
      this.waterVolume.position.y = world.floorY + h * 0.5;
    } else if (this.waterMesh) {
      this.waterMesh.visible = false;
      this.waterVolume.visible = false;
    }

    // Sync SPH fluid instanced spheres
    const fpCount = Math.min(world.fluidParticles.length, 520);
    this.fluidInstanced.count = fpCount;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < fpCount; i++) {
      const p = world.fluidParticles[i];
      dummy.position.set(p.x, p.y, Math.sin(i * 1.7) * 0.25);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      this.fluidInstanced.setMatrixAt(i, dummy.matrix);
    }
    this.fluidInstanced.instanceMatrix.needsUpdate = true;

    // Sync optical lasers
    while (this.laserMeshes.length > world.laserSegments.length) {
      this.scene.remove(this.laserMeshes.pop());
    }
    for (let i = 0; i < world.laserSegments.length; i++) {
      const seg = world.laserSegments[i];
      let mesh = this.laserMeshes[i];
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, 1, 8),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        this.scene.add(mesh);
        this.laserMeshes.push(mesh);
      }
      const dx = seg.x2 - seg.x1;
      const dy = seg.y2 - seg.y1;
      const len = Math.max(0.05, Math.hypot(dx, dy));
      mesh.position.set((seg.x1 + seg.x2) * 0.5, (seg.y1 + seg.y2) * 0.5, 0.2);
      mesh.rotation.z = Math.atan2(dy, dx) - Math.PI * 0.5;
      mesh.scale.set(1, len, 1);
      mesh.material.color.set(seg.color === 'white' ? '#f5fbff' : seg.color);
    }

    // Sync FX particles
    for (let i = 0; i < this.fxPool.length; i++) {
      const m = this.fxPool[i];
      const p = world.fxParticles[i];
      if (!p) { m.visible = false; continue; }
      m.visible = true;
      const a = Math.max(0, Math.min(1, p.life / p.maxLife));
      m.position.set(p.x, p.y, (i % 5 - 2) * 0.08);
      m.scale.setScalar(Math.max(0.05, p.size * (p.kind === 'smoke' ? 2.2 - a : 1.1)));
      if (p.kind === 'fire') m.material.color.setRGB(1, 0.35 + a * 0.5, 0.08);
      else if (p.kind === 'smoke') m.material.color.setRGB(0.28, 0.30, 0.34);
      else if (p.kind === 'spark' || p.kind === 'ember') m.material.color.setHex(0xffe08a);
      else m.material.color.set(p.color || '#d0d8e0');
      m.material.opacity = a * 0.85;
    }

    // Sync soft bodies as translucent 3D blobs
    const aliveSoft = new Set();
    for (const sb of world.softBodies) {
      aliveSoft.add(sb.id);
      const shape = new THREE.Shape();
      sb.points.forEach((p, idx) => (idx === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y)));
      shape.closePath();
      const prev = this.softMeshes.get(sb.id);
      if (prev) { this.scene.remove(prev); prev.geometry.dispose(); }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.1, bevelSegments: 2 });
      geo.translate(0, 0, -0.45);
      const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: sb.color, roughness: 0.25, transmission: 0.4, transparent: true, opacity: 0.88, clearcoat: 0.8 }));
      m.castShadow = true;
      this.scene.add(m);
      this.softMeshes.set(sb.id, m);
    }
    for (const [id, m] of this.softMeshes) {
      if (!aliveSoft.has(id)) { this.scene.remove(m); m.geometry.dispose(); this.softMeshes.delete(id); }
    }

    // Sync tearable cloth as 3D grid lines
    const aliveCloth = new Set();
    for (const cl of world.cloths) {
      aliveCloth.add(cl.id);
      const prev = this.clothMeshes.get(cl.id);
      if (prev) { this.scene.remove(prev); prev.geometry.dispose(); }
      const verts = [];
      for (const lk of cl.links) {
        if (lk.broken) continue;
        const pa = cl.points[lk.a];
        const pb = cl.points[lk.b];
        verts.push(pa.x, pa.y, 0.05, pb.x, pb.y, 0.05);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const ls = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: cl.color }));
      this.scene.add(ls);
      this.clothMeshes.set(cl.id, ls);
    }
    for (const [id, m] of this.clothMeshes) {
      if (!aliveCloth.has(id)) { this.scene.remove(m); m.geometry.dispose(); this.clothMeshes.delete(id); }
    }

    // Dynamic explosion flash point lights
    for (let i = 0; i < this.flashLights.length; i++) {
      const sw = world.shockwaves[i];
      const pl = this.flashLights[i];
      if (sw) {
        pl.position.set(sw.x, sw.y, 2.2);
        pl.intensity = sw.alpha * 18 * sw.power;
      } else {
        pl.intensity = 0;
      }
    }

    // Grab spring line
    if (world.grabSpring) {
      const b = world.getBodyById(world.grabSpring.bodyId);
      if (b) {
        const wa = world.localToWorld(b, world.grabSpring.localAnchor);
        const pos = this.grabLine.geometry.attributes.position;
        pos.setXYZ(0, wa.x, wa.y, 0.4);
        pos.setXYZ(1, world.grabSpring.target.x, world.grabSpring.target.y, 0.4);
        pos.needsUpdate = true;
        this.grabLine.visible = true;
      }
    } else {
      this.grabLine.visible = false;
    }

    // Tool preview box
    if (this.toolPreview && (this.toolPreview.type === 'box' || this.toolPreview.type === 'circle')) {
      const pv = this.toolPreview;
      this.previewMesh.visible = true;
      if (pv.type === 'box') {
        this.previewMesh.position.set((pv.x1 + pv.x2) * 0.5, (pv.y1 + pv.y2) * 0.5, 0);
        this.previewMesh.scale.set(Math.max(0.3, Math.abs(pv.x2 - pv.x1)), Math.max(0.3, Math.abs(pv.y2 - pv.y1)), 1.2);
      } else {
        const r = Math.max(0.3, Math.hypot(pv.x2 - pv.x1, pv.y2 - pv.y1));
        this.previewMesh.position.set(pv.x1, pv.y1, 0);
        this.previewMesh.scale.set(r * 2, r * 2, r * 2);
      }
    } else {
      this.previewMesh.visible = false;
    }

    this.renderer.render(this.scene, this.camera);
  }
}

  PS.PhysicsRenderer3D = PhysicsRenderer3D;
})(window);

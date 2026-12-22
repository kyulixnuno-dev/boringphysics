/**
 * CONTINUUM Physics Lab - Main Application Controller
 */
(function (global) {
  'use strict';
  const PS = (global.PS = global.PS || {});
  const { Vec2, clamp, fmtSI } = PS;

  const TOOL_HINTS = {
    grab: 'Grab tool: drag dynamic bodies with a Hooke spring, click to inspect, right/middle-drag to pan.',
    slingshot: 'Slingshot: click and drag back to launch a projectile with live parabolic trajectory preview.',
    slice: 'Blade Slice: drag across rigid polygons, ropes, or cloth to physically split them in two.',
    erase: 'Eraser: click any body, laser, or force zone to delete it.',
    measure: 'CAD Ruler: click and drag to place a persistent SI distance & angle measurement.',
    box: 'Box: click and drag to draw a rigid rectangle using the selected material.',
    circle: 'Circle: click and drag from center to spawn a sphere using the selected material.',
    poly: 'Polygon: click and drag to spawn a regular hexagon.',
    prism: 'Prism: click and drag to spawn an optical triangle (ideal with Glass material & Laser).',
    freehand: 'Freehand: draw any outline — automatically compiled to a balanced convex rigid body.',
    gear: 'Gear: click and drag to place a toothed mechanical gear.',
    pin: 'Pin / Hinge: click a body (or overlap of two bodies) to pin with a revolute joint.',
    spring: 'Spring: drag between two bodies (or world anchor) to attach a damped Hooke spring.',
    rod: 'Rigid Rod: drag between two bodies or points to attach a distance constraint.',
    rope: 'Chain / Rope: drag between two points to create a pinned multi-link catenary chain.',
    weld: 'Weld: click where two bodies overlap to rigidly glue them together.',
    fluid: 'Fluid Brush: click and hold to emit SPH particles of the selected fluid type.',
    fire: 'Thermal Torch: click and hold over bodies to heat and ignite flammable materials.',
    freeze: 'Cryo Gun: click and hold over bodies to rapidly cool them below freezing.',
    explode: 'Blast Trigger: click anywhere to detonate a shockwave explosion with impulse & shrapnel.',
    laser: 'Optical Laser: click and drag to place and aim a refractive ray-traced laser emitter.',
    vortex: 'Vortex Zone: click to place a swirling tornado force field (drag to adjust radius).',
    shatter: 'Fracture Hammer: click any rigid body to shatter it into momentum-preserving shards.',
  };

  class App {
    constructor() {
      this.canvas2d = document.getElementById('sim-canvas');
      this.canvas3d = document.getElementById('sim-canvas-3d');
      this.canvas = this.canvas2d;
      this.stage = document.getElementById('stage');
      this.world = new PS.PhysicsWorld();
      this.renderer2d = new PS.PhysicsRenderer(this.canvas2d);
      this.renderer3d = null;
      this.renderer = this.renderer2d;
      this.is3D = false;

      this.started = false;
      this.running = true;
      this.timeScale = 1.0;
      this.currentTool = 'grab';
      this.activeMaterial = 'steel';
      this.spawnStatic = false;
      this.snapGrid = false;
      this.currentPresetId = 'proving_ground';

      // Interaction state
      this.pointerDown = false;
      this.isPanning = false;
      this.panStart = { x: 0, y: 0, cx: 0, cy: 0 };
      this.dragStartW = null;
      this.curW = { x: 0, y: 0 };
      this.freehandPts = [];
      this.selectedBodyId = null;
      this.jointStartBody = null;
      this.jointStartWorld = null;
      this.keys = new Set();

      // History stack (undo/redo)
      this.undoStack = [];
      this.redoStack = [];
      this.maxUndo = 20;

      // Timing
      this.lastFrame = performance.now();
      this.fpsSmoothed = 60;
      this.uiTick = 0;

      this._initUI();
      this._bindEvents();
      this._resize();
      this.loadPreset('proving_ground');
      this.pushUndo();
      this._tryEnable3D();
      this._loop();
    }

    _tryEnable3D() {
      if (PS.PhysicsRenderer3D && !this.renderer3d) {
        try {
          this.renderer3d = new PS.PhysicsRenderer3D(this.canvas3d);
          this.setMode3D(true);
        } catch (err) {
          console.warn('3D PBR init failed, using 2D CAD fallback:', err);
          this.setMode3D(false);
          this.toast('3D WebGL error — check browser console');
        }
      } else {
        this.setMode3D(false);
      }
    }

    setMode3D(flag) {
      if (flag && !this.renderer3d) {
        this.toast('3D engine unavailable (offline)');
        return;
      }
      this.is3D = !!flag;
      this.renderer = this.is3D ? this.renderer3d : this.renderer2d;
      this.canvas = this.is3D ? this.canvas3d : this.canvas2d;
      this.stage.classList.toggle('mode-3d', this.is3D);
      const btn = document.getElementById('btn-toggle-3d');
      if (btn) {
        btn.classList.toggle('active', this.is3D);
        btn.textContent = this.is3D ? '3D PBR' : '2D CAD';
      }
      this._resize();
      this.renderer.resetCamera(this.world);
    }

    _initUI() {
      // Material palette
      const matGrid = document.getElementById('material-palette');
      matGrid.innerHTML = '';
      PS.MATERIAL_LIST.forEach((m) => {
        const btn = document.createElement('button');
        btn.className = 'mat-card' + (m.id === this.activeMaterial ? ' active' : '');
        btn.dataset.mat = m.id;
        btn.innerHTML = `
          <span class="mat-swatch" style="background:${m.color}"></span>
          <span class="mat-meta">
            <div class="mat-name">${m.name}</div>
            <div class="mat-sub">${m.realDensity} kg/m3</div>
          </span>`;
        btn.addEventListener('click', () => {
          this.activeMaterial = m.id;
          document.getElementById('active-mat-label').textContent = m.id;
          matGrid.querySelectorAll('.mat-card').forEach((el) => el.classList.toggle('active', el.dataset.mat === m.id));
          this.toast(`Material: ${m.name}`);
        });
        matGrid.appendChild(btn);
      });

      // Physics module toggles
      const physDefs = [
        ['fractureEnabled', 'Fracture'],
        ['thermalEnabled', 'Thermals'],
        ['fireEnabled', 'Fire Spread'],
        ['buoyancyEnabled', 'Buoyancy'],
        ['aerodynamicsEnabled', 'Air Drag'],
        ['magnusEnabled', 'Magnus Spin'],
        ['emEnabled', 'EM Forces'],
        ['opticsEnabled', 'Optics Rays'],
        ['nBodyGravity', 'N-Body Grav'],
        ['acidEnabled', 'Acid Decay'],
        ['fluidCoupling', 'SPH Coupling'],
        ['sleepingEnabled', 'Auto Sleep'],
      ];
      const physBox = document.getElementById('physics-toggles');
      physDefs.forEach(([key, label]) => {
        const chip = document.createElement('div');
        chip.className = 'toggle-chip' + (this.world.settings[key] ? ' on' : '');
        chip.dataset.setting = key;
        chip.innerHTML = `<span class="toggle-dot"></span>${label}`;
        chip.addEventListener('click', () => {
          this.world.settings[key] = !this.world.settings[key];
          chip.classList.toggle('on', this.world.settings[key]);
          if (key === 'nBodyGravity') this.world.wakeAll();
          this.toast(`${label}: ${this.world.settings[key] ? 'ON' : 'OFF'}`);
        });
        physBox.appendChild(chip);
      });

      // Overlay toggles
      const ovDefs = [
        ['grid', 'SI Grid'],
        ['textures', 'Textures'],
        ['bevels', '3D Bevels'],
        ['shadows', 'Shadows'],
        ['velocity', 'Velocity v'],
        ['contacts', 'Contacts'],
        ['com', 'CoM Cross'],
        ['aabb', 'AABBs'],
        ['stress', 'Stress Map'],
        ['thermal', 'Heat Map'],
        ['emFields', 'EM Fields'],
        ['trails', 'Trails'],
        ['trajectory', 'Arc Preview'],
        ['sleepingTint', 'Sleep Tint'],
        ['rulers', 'SI Rulers'],
      ];
      const ovBox = document.getElementById('overlay-toggles');
      ovDefs.forEach(([key, label]) => {
        const chip = document.createElement('div');
        chip.className = 'toggle-chip' + (this.renderer.overlays[key] ? ' on' : '');
        chip.dataset.overlay = key;
        chip.innerHTML = `<span class="toggle-dot"></span>${label}`;
        chip.addEventListener('click', () => {
          this.renderer.overlays[key] = !this.renderer.overlays[key];
          chip.classList.toggle('on', this.renderer.overlays[key]);
          if (key === 'trails' && !this.renderer.overlays.trails) {
            this.world.bodies.forEach((b) => { b.trail = []; });
          }
        });
        ovBox.appendChild(chip);
      });

      // Presets modal
      const presetGrid = document.getElementById('preset-grid');
      PS.PRESETS.forEach((p) => {
        const card = document.createElement('button');
        card.className = 'preset-card';
        card.innerHTML = `
          <div class="preset-cat">${p.category}</div>
          <div class="preset-name">${p.name}</div>
          <div class="preset-desc">${p.desc}</div>`;
        card.addEventListener('click', () => {
          this.loadPreset(p.id);
          document.getElementById('modal-presets').classList.remove('open');
        });
        presetGrid.appendChild(card);
      });

      // 128-Feature directory
      this._renderFeatureList('');
      document.getElementById('feature-count-pill').textContent = PS.FEATURE_CATALOG.length;
    }

    _renderFeatureList(query) {
      const q = query.trim().toLowerCase();
      const box = document.getElementById('feature-list');
      const items = PS.FEATURE_CATALOG.filter(
        (f) => !q || f.name.toLowerCase().includes(q) || f.cat.toLowerCase().includes(q) || f.desc.toLowerCase().includes(q)
      );
      document.getElementById('feat-showing').textContent = `${items.length} / ${PS.FEATURE_CATALOG.length}`;
      box.innerHTML = items
        .map(
          (f) => `
          <div class="feature-item">
            <div class="feature-head">
              <span class="feature-name">${f.name}</span>
              <span class="feature-cat">${f.cat}</span>
            </div>
            <div class="feature-desc">${f.desc}</div>
          </div>`
        )
        .join('');
    }

    _syncWorldControls() {
      const w = this.world;
      document.getElementById('env-select').value = w.envPreset;
      document.getElementById('w-gy').value = w.gravity.y;
      document.getElementById('w-gy-val').textContent = `${w.gravity.y.toFixed(2)} m/s2`;
      document.getElementById('w-gx').value = w.gravity.x;
      document.getElementById('w-gx-val').textContent = `${w.gravity.x.toFixed(2)} m/s2`;
      document.getElementById('w-air').value = w.airDensity;
      document.getElementById('w-air-val').textContent = `${w.airDensity.toFixed(2)} kg/m3`;
      document.getElementById('w-wind').value = w.wind.x;
      document.getElementById('w-wind-val').textContent = `${w.wind.x.toFixed(1)} m/s`;
      document.getElementById('w-gust').value = w.wind.gust;
      document.getElementById('w-gust-val').textContent = `${w.wind.gust.toFixed(1)} m/s`;
      document.getElementById('w-water-en').classList.toggle('on', w.waterEnabled);
      document.getElementById('w-ceil-en').classList.toggle('on', w.hasCeiling);
      document.getElementById('w-water-lvl').value = w.waterLevel;
      document.getElementById('w-water-val').textContent = `${w.waterLevel.toFixed(1)} m`;
      document.getElementById('fluid-type-select').value = w.waterType;
      document.querySelectorAll('#physics-toggles .toggle-chip').forEach((el) => {
        el.classList.toggle('on', !!w.settings[el.dataset.setting]);
      });
      document.querySelectorAll('#overlay-toggles .toggle-chip').forEach((el) => {
        el.classList.toggle('on', !!this.renderer.overlays[el.dataset.overlay]);
      });
    }

    _bindEvents() {
      window.addEventListener('resize', () => this._resize());

      // Teal splash screen start button
      const btnStart = document.getElementById('btn-start');
      if (btnStart) {
        btnStart.addEventListener('click', () => {
          PS.audio.unlock();
          this.started = true;
          this.running = true;
          document.getElementById('splash').classList.add('hidden');
          // Reload fresh proving ground so the user sees the dramatic drop right on start!
          this.loadPreset(this.currentPresetId);
          this._updatePlayBtn();
        });
      }

      // 3D / 2D toggle & camera angle selector
      document.getElementById('btn-toggle-3d').addEventListener('click', () => {
        this.setMode3D(!this.is3D);
      });
      document.getElementById('cam-select').addEventListener('change', (e) => {
        if (this.renderer3d && this.is3D) {
          this.renderer3d.setCameraMode(e.target.value);
          this.toast(`Camera: ${e.target.options[e.target.selectedIndex].text}`);
        }
      });

      // Funny voice SFX test & toggle
      document.getElementById('btn-voice-test').addEventListener('click', () => {
        PS.audio.unlock();
        PS.audio.humanHurt(0.9);
        this.toast('Deep Voice SFX Triggered');
      });
      document.getElementById('btn-funny').addEventListener('click', (e) => {
        PS.audio.unlock();
        const next = !PS.audio.funnyEnabled;
        PS.audio.setFunnyEnabled(next);
        e.currentTarget.classList.toggle('active', next);
        this.toast(`Funny Voice SFX: ${next ? 'ON' : 'OFF'}`);
      });

      // Top bar
      document.getElementById('btn-play').addEventListener('click', () => this.togglePlay());
      document.getElementById('btn-step').addEventListener('click', () => {
        this.running = false;
        this._updatePlayBtn();
        this.world.step(1 / 60);
      });
      document.getElementById('btn-reset-scene').addEventListener('click', () => this.loadPreset(this.currentPresetId));
      document.getElementById('sim-speed').addEventListener('input', (e) => {
        this.timeScale = parseFloat(e.target.value);
        document.getElementById('sim-speed-val').textContent = `${this.timeScale.toFixed(2)}x`;
      });
      document.getElementById('btn-presets').addEventListener('click', () => document.getElementById('modal-presets').classList.add('open'));
      document.getElementById('btn-help').addEventListener('click', () => document.getElementById('modal-help').classList.add('open'));
      document.getElementById('btn-features-badge').addEventListener('click', () => this.switchTab('feats'));
      document.getElementById('btn-clear').addEventListener('click', () => {
        this.pushUndo();
        this.world.clear(true);
        this.selectedBodyId = null;
        this.renderer.selectedIds.clear();
        this._renderInspector();
        this.toast('Scene cleared');
      });
      document.getElementById('btn-undo').addEventListener('click', () => this.undo());
      document.getElementById('btn-redo').addEventListener('click', () => this.redo());
      document.getElementById('btn-sound').addEventListener('click', (e) => {
        PS.audio.unlock();
        const next = !this.world.settings.soundEnabled;
        this.world.settings.soundEnabled = next;
        PS.audio.setEnabled(next);
        e.currentTarget.classList.toggle('active', next);
        this.toast(`Audio: ${next ? 'ON' : 'MUTED'}`);
      });
      document.getElementById('btn-toggle-side').addEventListener('click', (e) => {
        const app = document.getElementById('app');
        app.classList.toggle('side-collapsed');
        e.currentTarget.classList.toggle('active', !app.classList.contains('side-collapsed'));
        setTimeout(() => this._resize(), 30);
      });
      document.getElementById('env-select').addEventListener('change', (e) => {
        this.world.setEnvPreset(e.target.value);
        this._syncWorldControls();
        this.toast(`Environment: ${PS.ENV_PRESETS[e.target.value].name}`);
      });

      // JSON export / import
      document.getElementById('btn-export').addEventListener('click', () => {
        const blob = new Blob([this.world.serialize()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `boringphysics-scene-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        this.toast('Exported JSON scene');
      });
      document.getElementById('btn-import').addEventListener('click', () => document.getElementById('import-file').click());
      document.getElementById('import-file').addEventListener('change', (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          try {
            this.pushUndo();
            this.world.deserialize(r.result);
            this._syncWorldControls();
            this.toast('Imported scene JSON');
          } catch (err) {
            this.toast('Invalid scene JSON');
          }
        };
        r.readAsText(f);
        e.target.value = '';
      });

      // LocalStorage quick save/load
      document.getElementById('btn-quick-save').addEventListener('click', () => {
        try {
          localStorage.setItem('continuum_quicksave', this.world.serialize());
          this.toast('Saved snapshot to browser storage');
        } catch (_) {
          this.toast('Storage save failed');
        }
      });
      document.getElementById('btn-quick-load').addEventListener('click', () => {
        try {
          const s = localStorage.getItem('continuum_quicksave');
          if (!s) return this.toast('No snapshot saved yet');
          this.pushUndo();
          this.world.deserialize(s);
          this._syncWorldControls();
          this.toast('Loaded saved snapshot');
        } catch (_) {
          this.toast('Failed to load snapshot');
        }
      });

      // Close modals
      document.querySelectorAll('.modal-close').forEach((b) => b.addEventListener('click', (e) => e.target.closest('.modal-backdrop').classList.remove('open')));
      document.querySelectorAll('.modal-backdrop').forEach((m) => m.addEventListener('click', (e) => {
        if (e.target === m) m.classList.remove('open');
      }));

      // Tool dock
      document.querySelectorAll('.tool-btn').forEach((b) => {
        b.addEventListener('click', () => this.setTool(b.dataset.tool));
      });

      // Tabs
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.addEventListener('click', () => this.switchTab(b.dataset.tab));
      });

      // Quick spawners
      document.querySelectorAll('[data-spawn]').forEach((b) => {
        b.addEventListener('click', () => this.quickSpawn(b.dataset.spawn));
      });

      // Spawn options
      document.getElementById('opt-static').addEventListener('click', (e) => {
        this.spawnStatic = !this.spawnStatic;
        e.currentTarget.classList.toggle('on', this.spawnStatic);
      });
      document.getElementById('opt-snap').addEventListener('click', (e) => {
        this.snapGrid = !this.snapGrid;
        e.currentTarget.classList.toggle('on', this.snapGrid);
      });
      document.getElementById('fluid-type-select').addEventListener('change', (e) => {
        this.world.waterType = e.target.value;
        this.toast(`Fluid: ${PS.FLUID_TYPES[e.target.value].name}`);
      });

      // World sliders
      const bindRange = (id, valId, fmt, fn) => {
        document.getElementById(id).addEventListener('input', (e) => {
          const v = parseFloat(e.target.value);
          document.getElementById(valId).textContent = fmt(v);
          fn(v);
        });
      };
      bindRange('w-gy', 'w-gy-val', (v) => `${v.toFixed(2)} m/s2`, (v) => { this.world.gravity.y = v; this.world.wakeAll(); });
      bindRange('w-gx', 'w-gx-val', (v) => `${v.toFixed(2)} m/s2`, (v) => { this.world.gravity.x = v; this.world.wakeAll(); });
      bindRange('w-air', 'w-air-val', (v) => `${v.toFixed(2)} kg/m3`, (v) => { this.world.airDensity = v; });
      bindRange('w-wind', 'w-wind-val', (v) => `${v.toFixed(1)} m/s`, (v) => { this.world.wind.x = v; this.world.wakeAll(); });
      bindRange('w-gust', 'w-gust-val', (v) => `${v.toFixed(1)} m/s`, (v) => { this.world.wind.gust = v; });
      bindRange('w-water-lvl', 'w-water-val', (v) => `${v.toFixed(1)} m`, (v) => { this.world.waterLevel = v; this.world.wakeAll(); });
      bindRange('w-substeps', 'w-substeps-val', (v) => `${v}`, (v) => { this.world.settings.substeps = v; });
      bindRange('w-iters', 'w-iters-val', (v) => `${v}`, (v) => { this.world.settings.velocityIterations = v; });

      document.getElementById('w-water-en').addEventListener('click', (e) => {
        this.world.waterEnabled = !this.world.waterEnabled;
        e.currentTarget.classList.toggle('on', this.world.waterEnabled);
        this.world.wakeAll();
      });
      document.getElementById('w-ceil-en').addEventListener('click', (e) => {
        this.world.hasCeiling = !this.world.hasCeiling;
        e.currentTarget.classList.toggle('on', this.world.hasCeiling);
      });

      // Camera & layer clear buttons
      document.getElementById('btn-cam-reset').addEventListener('click', () => this.renderer.resetCamera(this.world));
      document.getElementById('btn-cam-follow').addEventListener('click', () => {
        if (this.selectedBodyId) {
          this.renderer.followBodyId = this.renderer.followBodyId === this.selectedBodyId ? null : this.selectedBodyId;
          this.toast(this.renderer.followBodyId ? 'Following selected body' : 'Stopped following');
        } else {
          this.toast('Select a body first');
        }
      });
      document.getElementById('btn-clear-fluid').addEventListener('click', () => { this.world.fluidParticles = []; this.toast('Fluid cleared'); });
      document.getElementById('btn-clear-lasers').addEventListener('click', () => { this.world.lasers = []; this.world.laserSegments = []; this.toast('Lasers cleared'); });
      document.getElementById('btn-clear-zones').addEventListener('click', () => { this.world.forceZones = []; this.toast('Force zones cleared'); });
      document.getElementById('btn-clear-meas').addEventListener('click', () => { this.world.measurements = []; this.toast('Rulers cleared'); });

      // Feature search
      document.getElementById('feat-search').addEventListener('input', (e) => this._renderFeatureList(e.target.value));

      // Canvas pointer events (bound to both 2D & 3D canvases)
      [this.canvas2d, this.canvas3d].forEach((cv) => {
        cv.addEventListener('contextmenu', (e) => e.preventDefault());
        cv.addEventListener('pointerdown', (e) => this._onPointerDown(e));
        cv.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });
      });
      window.addEventListener('pointermove', (e) => this._onPointerMove(e));
      window.addEventListener('pointerup', (e) => this._onPointerUp(e));

      // Keyboard shortcuts
      window.addEventListener('keydown', (e) => this._onKeyDown(e));
      window.addEventListener('keyup', (e) => this._onKeyUp(e));
    }

    _resize() {
      const r = this.stage.getBoundingClientRect();
      this.renderer.resize(r.width, r.height);
    }

    setTool(tool) {
      this.currentTool = tool;
      document.querySelectorAll('.tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
      document.getElementById('status-hint').textContent = TOOL_HINTS[tool] || '';
      this.renderer.toolPreview = null;
      this.jointStartBody = null;
      this.jointStartWorld = null;
    }

    switchTab(tab) {
      const app = document.getElementById('app');
      if (app.classList.contains('side-collapsed')) {
        app.classList.remove('side-collapsed');
        document.getElementById('btn-toggle-side').classList.add('active');
        setTimeout(() => this._resize(), 30);
      }
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
      document.querySelectorAll('.tab-body').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
      if (tab === 'inspect') this._renderInspector();
    }

    togglePlay() {
      this.running = !this.running;
      this._updatePlayBtn();
    }

    _updatePlayBtn() {
      const label = document.getElementById('play-label');
      const icon = document.getElementById('icon-play');
      label.textContent = this.running ? 'Pause' : 'Play';
      icon.innerHTML = this.running
        ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
        : '<polygon points="6,4 20,12 6,20"/>';
    }

    loadPreset(id) {
      const p = PS.PRESETS.find((x) => x.id === id);
      if (!p) return;
      this.currentPresetId = id;
      this.selectedBodyId = null;
      this.renderer.selectedIds.clear();
      p.build(this.world, this.renderer);
      this._syncWorldControls();
      this._renderInspector();
      this.toast(`Loaded preset: ${p.name}`);
    }

    quickSpawn(kind) {
      this.pushUndo();
      const cx = this.renderer.cam.x + (Math.random() - 0.5) * 2.0;
      const cy = this.renderer.cam.y + 1.5;
      if (kind === 'vehicle') this.world.spawnVehicle(cx, cy - 1.0, 0.9);
      else if (kind === 'ragdoll') this.world.spawnRagdoll(cx, cy, 1.0);
      else if (kind === 'softbody') this.world.spawnSoftBody(cx, cy, 1.0, 14, '#46d2a4');
      else if (kind === 'cloth') this.world.spawnCloth(cx - 2, cy + 2, 4.0, 2.4, 11, 7, '#e06c58', 'corners');
      else if (kind === 'balloon') this.world.spawnBalloon(cx, cy, 0.58, '#f05a5a', true);
      else if (kind === 'magnet') this.world.createBody({ shape: 'box', material: 'steel', x: cx, y: cy, w: 2.2, h: 0.65, magneticDipole: 16, name: 'Bar Magnet' });
      else if (kind === 'c4') this.world.createBody({ shape: 'box', material: 'explosive', x: cx, y: cy, w: 0.8, h: 0.5, blastPower: 1.2, name: 'C4 Charge' });
      else if (kind === 'prism') this.world.createBody({ shape: 'prism', material: 'glass', x: cx, y: cy, w: 2.6, h: 2.3, ior: 1.58, name: 'Glass Prism' });
      else if (kind === 'mirror') this.world.createBody({ shape: 'box', material: 'mirror', x: cx, y: cy, w: 3.4, h: 0.25, isStatic: true, isMirror: true, name: 'Mirror Panel' });
      else if (kind === 'conveyor') this.world.createBody({ shape: 'box', material: 'rubber', x: cx, y: cy - 2.0, w: 5.4, h: 0.45, isStatic: true, conveyorSpeed: 4.5, name: 'Conveyor Belt' });
      else if (kind === 'fan') this.world.addForceZone({ type: 'fan', x: cx, y: cy - 1, radius: 5.0, strength: 18, angle: 0.15 });
      else if (kind === 'gravwell') this.world.addForceZone({ type: 'gravity', x: cx, y: cy, radius: 6.0, strength: 45 });
      this.toast(`Spawned ${kind}`);
    }

    pushUndo() {
      try {
        this.undoStack.push(this.world.serialize());
        if (this.undoStack.length > this.maxUndo) this.undoStack.shift();
        this.redoStack = [];
      } catch (_) {}
    }

    undo() {
      if (this.undoStack.length === 0) return this.toast('Nothing to undo');
      this.redoStack.push(this.world.serialize());
      const prev = this.undoStack.pop();
      this.world.deserialize(prev);
      this._syncWorldControls();
      this._renderInspector();
      this.toast('Undid last action');
    }

    redo() {
      if (this.redoStack.length === 0) return this.toast('Nothing to redo');
      this.undoStack.push(this.world.serialize());
      const next = this.redoStack.pop();
      this.world.deserialize(next);
      this._syncWorldControls();
      this._renderInspector();
      this.toast('Redid action');
    }

    _snap(p) {
      if (!this.snapGrid) return p;
      return { x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2 };
    }

    _getPointerWorld(e) {
      const r = this.canvas.getBoundingClientRect();
      return this.renderer.screenToWorld(e.clientX - r.left, e.clientY - r.top);
    }

    _onPointerDown(e) {
      PS.audio.unlock();
      const r = this.canvas.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      const w = this._snap(this.renderer.screenToWorld(sx, sy));

      // Middle or right mouse pans camera (in 3D, OrbitControls handles orbit/pan natively!)
      if (e.button === 1 || e.button === 2) {
        if (!this.is3D) {
          this.isPanning = true;
          this.panStart = { x: e.clientX, y: e.clientY, cx: this.renderer.cam.x, cy: this.renderer.cam.y };
        }
        return;
      }

      this.pointerDown = true;
      this.dragStartW = w;
      this.curW = w;

      const t = this.currentTool;
      if (t === 'grab') {
        const hit = this.world.queryPoint(w.x, w.y);
        if (hit) {
          this.selectedBodyId = hit.id;
          this.renderer.selectedIds.clear();
          this.renderer.selectedIds.add(hit.id);
          if (!hit.isStatic) {
            this.world.grabSpring = {
              bodyId: hit.id,
              localAnchor: this.world.worldToLocal(hit, w),
              target: { x: w.x, y: w.y },
            };
          }
          this._renderInspector();
        } else {
          this.selectedBodyId = null;
          this.renderer.selectedIds.clear();
          this._renderInspector();
        }
      } else if (t === 'erase') {
        const hit = this.world.queryPoint(w.x, w.y);
        if (hit) {
          this.pushUndo();
          this.world.removeBody(hit.id);
          if (this.selectedBodyId === hit.id) { this.selectedBodyId = null; this._renderInspector(); }
          return;
        }
        // Try laser or force zone
        this.world.lasers = this.world.lasers.filter((l) => Math.hypot(l.x - w.x, l.y - w.y) > 0.8);
        this.world.forceZones = this.world.forceZones.filter((z) => Math.hypot(z.x - w.x, z.y - w.y) > 1.2);
      } else if (t === 'explode') {
        this.world.triggerExplosion(w.x, w.y, 1.2, 8.5);
      } else if (t === 'shatter') {
        const hit = this.world.queryPoint(w.x, w.y);
        if (hit) {
          this.pushUndo();
          this.world.shatterBody(hit, w.x, w.y);
        }
      } else if (t === 'pin') {
        const matches = this.world.bodies.filter((b) => {
          if (b.shape === 'circle') return Vec2.dist(w, b) <= b.radius;
          return PS.pointInPolygon(w, b.worldVerts);
        });
        if (matches.length >= 2) {
          this.pushUndo();
          this.world.createJoint({ type: 'revolute', bodyA: matches[0].id, bodyB: matches[1].id, worldA: w });
          this.toast('Pinned two bodies');
        } else if (matches.length === 1) {
          this.pushUndo();
          this.world.createJoint({ type: 'revolute', bodyA: null, bodyB: matches[0].id, worldA: w });
          this.toast('Pinned body to world');
        }
      } else if (t === 'weld') {
        const matches = this.world.bodies.filter((b) => {
          if (b.shape === 'circle') return Vec2.dist(w, b) <= b.radius;
          return PS.pointInPolygon(w, b.worldVerts);
        });
        if (matches.length >= 2) {
          this.pushUndo();
          this.world.createJoint({ type: 'weld', bodyA: matches[0].id, bodyB: matches[1].id, worldA: w });
          this.toast('Welded bodies together');
        }
      } else if (t === 'spring' || t === 'rod' || t === 'rope') {
        this.jointStartBody = this.world.queryPoint(w.x, w.y);
        this.jointStartWorld = w;
      } else if (t === 'freehand') {
        this.freehandPts = [w];
      } else if (t === 'vortex') {
        this.pushUndo();
        this.world.addForceZone({ type: 'vortex', x: w.x, y: w.y, radius: 5.5, strength: 26 });
        this.toast('Placed vortex zone');
      } else if (t === 'fluid') {
        this.world.spawnFluidCluster(w.x, w.y, 14, 0.55, this.world.waterType);
      }
    }

    _onPointerMove(e) {
      const r = this.canvas.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      const rawW = this.renderer.screenToWorld(sx, sy);
      const w = this._snap(rawW);
      this.curW = w;

      const zoomPct = Math.round((this.renderer.cam.scale / 42) * 100);
      document.getElementById('status-coords').textContent =
        `x: ${rawW.x.toFixed(2)}m  y: ${rawW.y.toFixed(2)}m  |  Zoom: ${zoomPct}%  |  t: ${this.world.time.toFixed(2)}s`;

      if (this.isPanning) {
        this.renderer.followBodyId = null;
        this.renderer.cam.x = this.panStart.cx - (e.clientX - this.panStart.x) / this.renderer.cam.scale;
        this.renderer.cam.y = this.panStart.cy + (e.clientY - this.panStart.y) / this.renderer.cam.scale;
        return;
      }

      const hover = this.world.queryPoint(rawW.x, rawW.y);
      this.renderer.hoverBodyId = hover ? hover.id : null;

      if (!this.pointerDown) return;

      const t = this.currentTool;
      if (t === 'grab' && this.world.grabSpring) {
        this.world.grabSpring.target = { x: rawW.x, y: rawW.y };
      } else if (t === 'box') {
        this.renderer.toolPreview = { type: 'box', x1: this.dragStartW.x, y1: this.dragStartW.y, x2: w.x, y2: w.y };
      } else if (t === 'circle' || t === 'poly' || t === 'prism' || t === 'gear') {
        this.renderer.toolPreview = { type: 'circle', x1: this.dragStartW.x, y1: this.dragStartW.y, x2: w.x, y2: w.y };
      } else if (t === 'slice') {
        this.renderer.toolPreview = { type: 'slice', x1: this.dragStartW.x, y1: this.dragStartW.y, x2: rawW.x, y2: rawW.y };
      } else if (t === 'slingshot') {
        this.renderer.toolPreview = { type: 'slingshot', x1: this.dragStartW.x, y1: this.dragStartW.y, x2: rawW.x, y2: rawW.y };
      } else if (t === 'measure' || t === 'spring' || t === 'rod' || t === 'rope' || t === 'laser') {
        this.renderer.toolPreview = {
          type: 'line', x1: this.dragStartW.x, y1: this.dragStartW.y, x2: w.x, y2: w.y,
          color: t === 'spring' ? '#38d996' : t === 'laser' ? '#f05a5a' : '#38bdf8',
        };
      } else if (t === 'freehand') {
        const last = this.freehandPts[this.freehandPts.length - 1];
        if (!last || Vec2.dist(last, rawW) > 0.16) {
          this.freehandPts.push(rawW);
        }
        this.renderer.toolPreview = { type: 'freehand', points: this.freehandPts };
      } else if (t === 'fluid') {
        this.world.spawnFluidCluster(rawW.x, rawW.y, 4, 0.35, this.world.waterType);
      } else if (t === 'fire') {
        for (let i = 0; i < 3; i++) {
          this.world.spawnFx(rawW.x + (Math.random() - 0.5) * 0.4, rawW.y + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, 'fire', 0.18, 0.4);
        }
        const b = this.world.queryPoint(rawW.x, rawW.y);
        if (b) { b.temperature += 90; const m = PS.MATERIALS[b.material]; if (m && m.flammable) b.burning = true; }
      } else if (t === 'freeze') {
        this.world.spawnFx(rawW.x, rawW.y, (Math.random() - 0.5) * 2, -0.5 + Math.random(), 'bubble', 0.12, 0.4, 'rgba(180,238,255,0.75)');
        const b = this.world.queryPoint(rawW.x, rawW.y);
        if (b) { b.temperature = Math.max(40, b.temperature - 120); b.burning = false; }
      }
    }

    _onPointerUp(e) {
      if (this.isPanning) { this.isPanning = false; return; }
      if (!this.pointerDown) return;
      this.pointerDown = false;
      this.world.grabSpring = null;
      this.renderer.toolPreview = null;

      const s = this.dragStartW;
      const end = this.curW;
      const t = this.currentTool;
      if (!s) return;

      const dx = end.x - s.x;
      const dy = end.y - s.y;
      const dist = Math.hypot(dx, dy);

      if (t === 'box') {
        this.pushUndo();
        const w = Math.max(0.45, Math.abs(dx));
        const h = Math.max(0.45, Math.abs(dy));
        const cx = dist < 0.2 ? s.x : (s.x + end.x) * 0.5;
        const cy = dist < 0.2 ? s.y : (s.y + end.y) * 0.5;
        this.world.createBody({ shape: 'box', material: this.activeMaterial, x: cx, y: cy, w, h, isStatic: this.spawnStatic });
      } else if (t === 'circle') {
        this.pushUndo();
        this.world.createBody({ shape: 'circle', material: this.activeMaterial, x: s.x, y: s.y, radius: Math.max(0.32, dist), isStatic: this.spawnStatic });
      } else if (t === 'poly') {
        this.pushUndo();
        this.world.createBody({ shape: 'poly', sides: 6, material: this.activeMaterial, x: s.x, y: s.y, radius: Math.max(0.42, dist), isStatic: this.spawnStatic });
      } else if (t === 'prism') {
        this.pushUndo();
        const r = Math.max(0.85, dist);
        this.world.createBody({ shape: 'prism', material: this.activeMaterial, x: s.x, y: s.y, w: r * 1.9, h: r * 1.65, isStatic: this.spawnStatic });
      } else if (t === 'gear') {
        this.pushUndo();
        this.world.createBody({ shape: 'gear', teeth: 10, material: this.activeMaterial, x: s.x, y: s.y, radius: Math.max(0.65, dist), isStatic: this.spawnStatic });
      } else if (t === 'freehand' && this.freehandPts.length >= 3) {
        this.pushUndo();
        const simple = PS.simplifyPolyline(this.freehandPts, 0.09);
        const hull = PS.convexHull(simple);
        if (hull.length >= 3 && PS.polygonArea(hull) > 0.05) {
          this.world.createBody({
            shape: 'poly', material: this.activeMaterial,
            x: 0, y: 0, localVerts: hull, preserveWorldVerts: true, isStatic: this.spawnStatic, name: 'Custom Polygon',
          });
        }
        this.freehandPts = [];
      } else if (t === 'slice' && dist > 0.25) {
        this.pushUndo();
        const cnt = this.world.sliceBodiesByLine(s, end);
        if (cnt > 0) this.toast(`Sliced ${cnt} object(s)`);
      } else if (t === 'slingshot') {
        this.pushUndo();
        const vx = (s.x - end.x) * 3.8;
        const vy = (s.y - end.y) * 3.8;
        this.world.createBody({
          shape: 'circle', material: this.activeMaterial,
          x: s.x, y: s.y, radius: 0.42, vx, vy, name: 'Projectile',
        });
      } else if (t === 'measure' && dist > 0.2) {
        this.world.measurements.push({ x1: s.x, y1: s.y, x2: end.x, y2: end.y });
      } else if ((t === 'spring' || t === 'rod') && dist > 0.25) {
        this.pushUndo();
        const endBody = this.world.queryPoint(end.x, end.y);
        if (this.jointStartBody || endBody) {
          this.world.createJoint({
            type: t === 'spring' ? 'spring' : 'distance',
            bodyA: this.jointStartBody ? this.jointStartBody.id : null,
            bodyB: endBody ? endBody.id : null,
            worldA: s, worldB: end,
            stiffness: 180, damping: 8,
          });
          this.toast(t === 'spring' ? 'Attached damped spring' : 'Attached rigid rod');
        }
      } else if (t === 'rope' && dist > 0.4) {
        this.pushUndo();
        const segs = clamp(Math.round(dist / 0.65), 4, 20);
        this.world.spawnChain(s, end, segs, this.activeMaterial, true, !!this.world.queryPoint(end.x, end.y));
        this.toast('Created articulated chain');
      } else if (t === 'laser') {
        const ang = dist > 0.2 ? Math.atan2(dy, dx) : 0;
        this.world.addLaser({ x: s.x, y: s.y, angle: ang, color: 'white', power: 1.2 });
        this.toast('Placed laser emitter');
      }
      void e;
    }

    _onWheel(e) {
      if (this.is3D) return; // Three.js OrbitControls handles smooth 3D zoom
      e.preventDefault();
      const r = this.canvas.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      const before = this.renderer.screenToWorld(sx, sy);
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      this.renderer.cam.scale = clamp(this.renderer.cam.scale * factor, 8, 220);
      const after = this.renderer.screenToWorld(sx, sy);
      this.renderer.cam.x += before.x - after.x;
      this.renderer.cam.y += before.y - after.y;
    }

    _onKeyDown(e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      this.keys.add(e.code);

      if (e.ctrlKey && e.code === 'KeyZ') { e.preventDefault(); this.undo(); return; }
      if (e.ctrlKey && e.code === 'KeyY') { e.preventDefault(); this.redo(); return; }

      switch (e.code) {
        case 'Space':
          // Jump if driving vehicle; otherwise pause
          if (this.world.bodies.some((b) => b.subType === 'vehicle')) {
            this.world.vehicleInput.jump = true;
          } else {
            e.preventDefault();
            this.togglePlay();
          }
          break;
        case 'Period': this.running = false; this._updatePlayBtn(); this.world.step(1 / 60); break;
        case 'KeyR': this.loadPreset(this.currentPresetId); break;
        case 'KeyV': this.setTool('grab'); break;
        case 'KeyL': this.setTool('slingshot'); break;
        case 'KeyX': this.setTool('slice'); break;
        case 'KeyE': this.setTool('erase'); break;
        case 'KeyM': this.setTool('measure'); break;
        case 'KeyB': this.setTool('box'); break;
        case 'KeyC': this.setTool('circle'); break;
        case 'KeyP': this.setTool('poly'); break;
        case 'KeyF': this.setTool('freehand'); break;
        case 'KeyJ': this.setTool('pin'); break;
        case 'KeyS': this.setTool('spring'); break;
        case 'KeyW': this.setTool('fluid'); break;
        case 'KeyT': this.setTool('fire'); break;
        case 'KeyK': this.setTool('explode'); break;
        case 'Delete':
        case 'Backspace':
          if (this.selectedBodyId) {
            this.pushUndo();
            this.world.removeBody(this.selectedBodyId);
            this.selectedBodyId = null;
            this.renderer.selectedIds.clear();
            this._renderInspector();
          }
          break;
      }

      // Vehicle controls
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.world.vehicleInput.throttle = 1;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.world.vehicleInput.throttle = -1;
    }

    _onKeyUp(e) {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.world.vehicleInput.jump = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'ArrowLeft') {
        const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
        const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
        this.world.vehicleInput.throttle = (right ? 1 : 0) - (left ? 1 : 0);
      }
    }

    // ==================== INSPECTOR ====================
    _renderInspector() {
      const box = document.getElementById('inspect-content');
      const b = this.selectedBodyId ? this.world.getBodyById(this.selectedBodyId) : null;
      if (!b) {
        box.innerHTML = `<div class="empty-state">Click or grab any body on the canvas to inspect its SI mass, inertia, energy, temperature, charge, and special modifiers.</div>`;
        return;
      }

      const spd = Math.hypot(b.vx, b.vy);
      const ke = 0.5 * b.mass * spd * spd + 0.5 * b.inertia * b.omega * b.omega;
      const matOpts = PS.MATERIAL_LIST.map((m) => `<option value="${m.id}" ${m.id === b.material ? 'selected' : ''}>${m.name}</option>`).join('');

      box.innerHTML = `
        <div class="section">
          <div class="section-title">
            <span>${b.name}</span>
            <span style="font-family:var(--font-mono);color:var(--accent)">#${b.id}</span>
          </div>
          <div class="stat-grid" style="margin-bottom:8px">
            <div class="stat-card"><div class="stat-label">Mass</div><div class="stat-value">${b.isStatic ? 'Static' : fmtSI(b.mass, 'kg')}</div></div>
            <div class="stat-card"><div class="stat-label">Inertia</div><div class="stat-value">${b.isStatic ? 'Inf' : fmtSI(b.inertia, 'kgm2')}</div></div>
            <div class="stat-card"><div class="stat-label">Speed</div><div class="stat-value" id="ins-spd">${spd.toFixed(2)} m/s</div></div>
            <div class="stat-card"><div class="stat-label">Energy</div><div class="stat-value" id="ins-ke">${fmtSI(ke, 'J')}</div></div>
          </div>
          <div class="field-row">
            <label>Material</label>
            <select id="ins-mat" class="panel-select" style="flex:1">${matOpts}</select>
          </div>
        </div>

        <div class="section">
          <div class="section-title">Physical Properties</div>
          <div class="field-row"><label>Bounce (e)</label><input id="ins-rest" type="range" min="0" max="1" step="0.02" value="${b.restitution}"><span class="field-val" id="ins-rest-v">${b.restitution.toFixed(2)}</span></div>
          <div class="field-row"><label>Friction</label><input id="ins-fric" type="range" min="0" max="1.4" step="0.02" value="${b.staticFriction}"><span class="field-val" id="ins-fric-v">${b.staticFriction.toFixed(2)}</span></div>
          <div class="field-row"><label>Temp (K)</label><input id="ins-temp" type="range" min="50" max="1800" step="10" value="${Math.round(b.temperature)}"><span class="field-val" id="ins-temp-v">${Math.round(b.temperature)} K</span></div>
          <div class="field-row"><label>Charge (q)</label><input id="ins-chg" type="range" min="-20" max="20" step="1" value="${b.charge}"><span class="field-val" id="ins-chg-v">${b.charge} C</span></div>
          <div class="field-row"><label>Magnet</label><input id="ins-mag" type="range" min="-25" max="25" step="1" value="${b.magneticDipole}"><span class="field-val" id="ins-mag-v">${b.magneticDipole}</span></div>
          <div class="field-row"><label>Thruster (N)</label><input id="ins-thr" type="range" min="0" max="120" step="2" value="${b.thruster}"><span class="field-val" id="ins-thr-v">${b.thruster} N</span></div>
        </div>

        <div class="section">
          <div class="section-title">State & Actions</div>
          <div class="toggle-grid" style="margin-bottom:8px">
            <div class="toggle-chip ${b.isStatic ? 'on' : ''}" id="ins-static"><span class="toggle-dot"></span>Static</div>
            <div class="toggle-chip ${b.fixedRotation ? 'on' : ''}" id="ins-fixrot"><span class="toggle-dot"></span>Lock Rot</div>
            <div class="toggle-chip ${b.burning ? 'on' : ''}" id="ins-burn"><span class="toggle-dot"></span>Burning</div>
            <div class="toggle-chip ${b.isMirror ? 'on' : ''}" id="ins-mirror"><span class="toggle-dot"></span>Mirror</div>
          </div>
          <div class="btn-grid">
            <button class="btn small" id="ins-dup">Duplicate</button>
            <button class="btn small" id="ins-shatter">Shatter</button>
            <button class="btn small" id="ins-explode">Detonate</button>
            <button class="btn small danger" id="ins-del">Delete</button>
          </div>
        </div>`;

      document.getElementById('ins-mat').addEventListener('change', (e) => {
        this.world.setBodyMaterial(b, e.target.value);
        this._renderInspector();
      });
      const hook = (id, vid, fmt, fn) => {
        document.getElementById(id).addEventListener('input', (e) => {
          const v = parseFloat(e.target.value);
          document.getElementById(vid).textContent = fmt(v);
          fn(v);
          b.sleeping = false;
        });
      };
      hook('ins-rest', 'ins-rest-v', (v) => v.toFixed(2), (v) => { b.restitution = v; });
      hook('ins-fric', 'ins-fric-v', (v) => v.toFixed(2), (v) => { b.staticFriction = v; b.kineticFriction = v * 0.8; });
      hook('ins-temp', 'ins-temp-v', (v) => `${Math.round(v)} K`, (v) => { b.temperature = v; });
      hook('ins-chg', 'ins-chg-v', (v) => `${v} C`, (v) => { b.charge = v; });
      hook('ins-mag', 'ins-mag-v', (v) => `${v}`, (v) => { b.magneticDipole = v; });
      hook('ins-thr', 'ins-thr-v', (v) => `${v} N`, (v) => { b.thruster = v; });

      document.getElementById('ins-static').addEventListener('click', () => {
        b.isStatic = !b.isStatic;
        b.vx = 0; b.vy = 0; b.omega = 0;
        this.world.recomputeBodyMass(b);
        this._renderInspector();
      });
      document.getElementById('ins-fixrot').addEventListener('click', () => {
        b.fixedRotation = !b.fixedRotation;
        b.omega = 0;
        this.world.recomputeBodyMass(b);
        this._renderInspector();
      });
      document.getElementById('ins-burn').addEventListener('click', () => {
        b.burning = !b.burning;
        this._renderInspector();
      });
      document.getElementById('ins-mirror').addEventListener('click', () => {
        b.isMirror = !b.isMirror;
        this._renderInspector();
      });
      document.getElementById('ins-dup').addEventListener('click', () => {
        this.pushUndo();
        const nb = this.world.createBody({
          shape: b.shape, material: b.material, x: b.x + 0.8, y: b.y + 0.8, angle: b.angle,
          radius: b.radius, localVerts: b.localVerts ? b.localVerts.map((v) => ({ ...v })) : null,
          charge: b.charge, magneticDipole: b.magneticDipole, thruster: b.thruster,
          customColor: b.customColor, isMirror: b.isMirror, name: b.name,
        });
        this.selectedBodyId = nb.id;
        this.renderer.selectedIds.clear();
        this.renderer.selectedIds.add(nb.id);
        this._renderInspector();
      });
      document.getElementById('ins-shatter').addEventListener('click', () => {
        this.pushUndo();
        this.world.shatterBody(b, b.x, b.y);
        this.selectedBodyId = null;
        this._renderInspector();
      });
      document.getElementById('ins-explode').addEventListener('click', () => {
        this.pushUndo();
        const x = b.x, y = b.y;
        this.world.removeBody(b.id);
        this.world.triggerExplosion(x, y, 1.3, 9.0);
        this.selectedBodyId = null;
        this._renderInspector();
      });
      document.getElementById('ins-del').addEventListener('click', () => {
        this.pushUndo();
        this.world.removeBody(b.id);
        this.selectedBodyId = null;
        this.renderer.selectedIds.clear();
        this._renderInspector();
      });
    }

    // ==================== TELEMETRY CHART ====================
    _drawEnergyChart() {
      const c = document.getElementById('energy-chart');
      if (!c) return;
      const ctx = c.getContext('2d');
      const w = c.width, h = c.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0a0e14';
      ctx.fillRect(0, 0, w, h);

      // Horizontal guide lines
      ctx.strokeStyle = 'rgba(140, 170, 210, 0.08)';
      ctx.lineWidth = 1;
      for (let y = 1; y < 4; y++) {
        ctx.beginPath(); ctx.moveTo(0, (h * y) / 4); ctx.lineTo(w, (h * y) / 4); ctx.stroke();
      }

      const hist = this.world.energyHistory;
      if (hist.length < 2) return;
      let maxE = 10;
      for (const pt of hist) if (pt.t > maxE) maxE = pt.t;
      maxE *= 1.1;

      const drawLine = (key, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < hist.length; i++) {
          const x = (i / (this.world.maxHistory - 1)) * w;
          const y = h - 6 - (hist[i][key] / maxE) * (h - 14);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };

      drawLine('p', '#f5b942');
      drawLine('k', '#38bdf8');
      drawLine('t', '#38d996');
    }

    _updateHUD() {
      const w = this.world;
      const s = w.stats;
      document.getElementById('hud-fps').textContent = Math.round(this.fpsSmoothed);
      document.getElementById('hud-bodies').textContent = w.bodies.length;
      document.getElementById('hud-joints').textContent = w.joints.length;
      document.getElementById('hud-fluid').textContent = w.fluidParticles.length;
      document.getElementById('hud-ms').textContent = w.lastSolveMs.toFixed(1);

      document.getElementById('st-ke').textContent = fmtSI(s.kinetic + s.rotational, 'J', 1);
      document.getElementById('st-pe').textContent = fmtSI(s.potential, 'J', 1);
      document.getElementById('st-te').textContent = fmtSI(s.totalEnergy, 'J', 1);
      document.getElementById('st-L').textContent = s.angularMomentum.toFixed(1);
      document.getElementById('st-px').textContent = s.momentumX.toFixed(1);
      document.getElementById('st-py').textContent = s.momentumY.toFixed(1);
      document.getElementById('st-vpk').textContent = `${w.peakSpeed.toFixed(1)} m/s`;
      document.getElementById('st-ipk').textContent = `${w.peakImpact.toFixed(0)} Ns`;
      document.getElementById('st-tpk').textContent = `${Math.round(w.peakTemp)} K`;
      document.getElementById('st-cnt').textContent = s.contacts;
      document.getElementById('st-as').textContent = `${s.activeBodies} / ${s.sleepingBodies}`;
      document.getElementById('st-sb').textContent = `${w.shatterCount} / ${w.explosionCount}`;

      // Live speed/KE update in inspector if selected
      if (this.selectedBodyId) {
        const b = w.getBodyById(this.selectedBodyId);
        if (b) {
          const elSpd = document.getElementById('ins-spd');
          const elKe = document.getElementById('ins-ke');
          if (elSpd) {
            const spd = Math.hypot(b.vx, b.vy);
            elSpd.textContent = `${spd.toFixed(2)} m/s`;
            elKe.textContent = fmtSI(0.5 * b.mass * spd * spd + 0.5 * b.inertia * b.omega * b.omega, 'J');
          }
        }
      }

      this._drawEnergyChart();
    }

    toast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
    }

    _loop() {
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
      this.lastFrame = now;
      this.fpsSmoothed = this.fpsSmoothed * 0.9 + (1 / rawDt) * 0.1;

      if (this.running && this.started) {
        this.world.step(rawDt * this.timeScale);
      }

      this.renderer.render(this.world);

      this.uiTick++;
      if (this.uiTick % 4 === 0) {
        this._updateHUD();
      }

      requestAnimationFrame(() => this._loop());
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    PS.app = new App();
  });
})(window);

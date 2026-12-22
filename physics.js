/**
 * CONTINUUM Physics Lab - Multi-Physics Simulation Engine
 * Coordinate system: SI meters, Y-UP (g = -9.81 m/s^2).
 * Includes:
 *   - Sub-stepped Rigid Body Dynamics (Sequential Impulse + Warm Starting)
 *   - SAT + Sutherland-Hodgman Multi-Point Contact Manifolds
 *   - Spatial Hash Broadphase + Sleep/Wake System
 *   - 10 Joint/Constraint Types (Distance, Spring, Revolute+Motor, Weld, Rope,
 *     Elastic, Slider, Wheel Suspension, Gear Ratio, Pulley)
 *   - Dynamic Polygon Fracture & Blade Slicing
 *   - Exact Archimedes Buoyancy (horizontal plane clipping) + Hydrodynamic Drag
 *   - SPH-lite Fluid Simulation (two-way rigid coupling, 6 fluid types)
 *   - XPBD Soft Bodies & Tearable Cloth
 *   - Aerodynamics (Quadratic Drag, Magnus Effect, Airfoil Lift, Wind/Vortex)
 *   - Thermodynamics (Conduction, Convection, Fire, Melting, Explosions, Acid)
 *   - Electromagnetism (Coulomb Charge, Magnetic Dipoles, Ferromagnetism)
 *   - Mutual N-Body Gravity & Gravity Wells
 *   - Recursive Optical Ray Tracing (Snell's Law, TIR, Dispersion, Mirrors, Heating)
 */
(function (global) {
  'use strict';
  const PS = (global.PS = global.PS || {});
  const { Vec2, clamp, EPS, TWO_PI } = PS;

  let nextId = 1;
  function genId() {
    return nextId++;
  }

  class PhysicsWorld {
    constructor() {
      this.bodies = [];
      this.joints = [];
      this.fluidParticles = [];
      this.fxParticles = [];      // sparks, fire, smoke, steam, embers, bubbles, debris
      this.shockwaves = [];       // expanding blast rings
      this.forceZones = [];       // wind fan, vortex, gravity well, anti-gravity, conveyor
      this.lasers = [];           // optical laser emitters
      this.laserSegments = [];    // computed optical ray paths each frame
      this.cloths = [];           // XPBD cloth meshes
      this.softBodies = [];       // deformable spring-mass / pressure soft bodies
      this.contacts = [];         // current frame contact manifolds (for rendering & telemetry)
      this.contactCache = new Map(); // warm-starting cache
      this.measurements = [];     // CAD rulers / protractors

      // World boundaries & environment (SI units: meters)
      this.envPreset = 'earth';
      this.gravity = { x: 0, y: -9.81 };
      this.airDensity = 1.225;       // kg/m^3
      this.ambientTemp = 293.15;     // K (20 C)
      this.wind = { x: 0, y: 0, gust: 0, gustFreq: 0.6 };

      // Global fluid pool
      this.waterEnabled = false;
      this.waterLevel = -3.8;        // y coordinate in meters
      this.waterType = 'water';

      // Ground plane & arena walls
      this.hasFloor = true;
      this.floorY = -6.0;
      this.hasWalls = true;
      this.wallLeft = -16.0;
      this.wallRight = 16.0;
      this.hasCeiling = false;
      this.ceilingY = 14.0;

      // Simulation feature toggles
      this.settings = {
        substeps: 3,
        velocityIterations: 10,
        positionIterations: 4,
        nBodyGravity: false,
        gravityConstant: 4.5,
        fractureEnabled: true,
        thermalEnabled: true,
        fireEnabled: true,
        buoyancyEnabled: true,
        aerodynamicsEnabled: true,
        magnusEnabled: true,
        emEnabled: true,
        opticsEnabled: true,
        soundEnabled: true,
        sleepingEnabled: true,
        ccdEnabled: true,
        acidEnabled: true,
        fluidCoupling: true,
        trailsEnabled: false,
        maxFluidParticles: 480,
        maxFxParticles: 520,
      };

      // Runtime state & telemetry
      this.time = 0;
      this.stepCount = 0;
      this.vehicleInput = { throttle: 0, steer: 0, jump: false };
      this.grabSpring = null; // { bodyId, localAnchor, target }
      this.lastSolveMs = 0;
      this.peakSpeed = 0;
      this.peakImpact = 0;
      this.peakTemp = 293.15;
      this.shatterCount = 0;
      this.explosionCount = 0;
      this.screenShake = 0;
      this.energyHistory = [];
      this.maxHistory = 140;
      this.stats = {
        kinetic: 0,
        rotational: 0,
        potential: 0,
        totalEnergy: 0,
        momentumX: 0,
        momentumY: 0,
        angularMomentum: 0,
        activeBodies: 0,
        sleepingBodies: 0,
        contacts: 0,
      };

      // Callbacks for UI
      this.onEvent = null;
    }

    resetIdCounter(val = 1) {
      nextId = val;
    }

    clear(keepWalls = true) {
      this.bodies = [];
      this.joints = [];
      this.fluidParticles = [];
      this.fxParticles = [];
      this.shockwaves = [];
      this.forceZones = [];
      this.lasers = [];
      this.laserSegments = [];
      this.cloths = [];
      this.softBodies = [];
      this.contacts = [];
      this.contactCache.clear();
      this.measurements = [];
      this.grabSpring = null;
      this.time = 0;
      this.stepCount = 0;
      this.peakSpeed = 0;
      this.peakImpact = 0;
      this.peakTemp = this.ambientTemp;
      this.shatterCount = 0;
      this.explosionCount = 0;
      this.screenShake = 0;
      this.energyHistory = [];
      if (keepWalls) {
        this.hasFloor = true;
        this.hasWalls = true;
        this.hasCeiling = false;
      }
      this.waterEnabled = false;
      this.wind = { x: 0, y: 0, gust: 0, gustFreq: 0.6 };
    }

    setEnvPreset(presetId) {
      const p = PS.ENV_PRESETS[presetId];
      if (!p) return;
      this.envPreset = presetId;
      this.gravity.x = p.gx;
      this.gravity.y = p.gy;
      this.airDensity = p.airDensity;
      this.ambientTemp = p.ambientTemp;
      this.wakeAll();
    }

    wakeAll() {
      for (let i = 0; i < this.bodies.length; i++) {
        this.bodies[i].sleeping = false;
        this.bodies[i].sleepTimer = 0;
      }
    }

    getBodyById(id) {
      for (let i = 0; i < this.bodies.length; i++) {
        if (this.bodies[i].id === id) return this.bodies[i];
      }
      return null;
    }

    // Create rigid body (circle or polygon)
    createBody(opts) {
      const matId = opts.material || 'steel';
      const mat = PS.MATERIALS[matId] || PS.MATERIALS.steel;
      const shape = opts.shape || 'box';
      const isStatic = !!opts.isStatic;

      const body = {
        id: opts.id || genId(),
        name: opts.name || `${mat.name} ${shape}`,
        shape: shape === 'circle' ? 'circle' : 'poly',
        subType: opts.subType || shape, // box, circle, poly, ramp, gear, prism, balloon, wheel, ragdoll
        material: matId,
        x: opts.x || 0,
        y: opts.y || 0,
        angle: opts.angle || 0,
        vx: opts.vx || 0,
        vy: opts.vy || 0,
        omega: opts.omega || 0,
        fx: 0,
        fy: 0,
        torque: 0,
        isStatic,
        isSensor: !!opts.isSensor,
        fixedRotation: !!opts.fixedRotation,
        collisionGroup: opts.collisionGroup || 0, // negative = never collide within same group
        collisionMask: opts.collisionMask !== undefined ? opts.collisionMask : 0xffffffff,
        collisionCategory: opts.collisionCategory !== undefined ? opts.collisionCategory : 1,
        // Material overrides (null = use material default)
        staticFriction: opts.staticFriction !== undefined ? opts.staticFriction : mat.staticFriction,
        kineticFriction: opts.kineticFriction !== undefined ? opts.kineticFriction : mat.kineticFriction,
        restitution: opts.restitution !== undefined ? opts.restitution : mat.restitution,
        density: opts.density !== undefined ? opts.density : mat.density,
        rollingResistance: opts.rollingResistance !== undefined ? opts.rollingResistance : mat.rollingResistance,
        // Shape geometry
        radius: opts.radius || 0.5,
        localVerts: null,
        localNormals: null,
        worldVerts: null,
        worldNormals: null,
        gearProfile: opts.gearProfile || null,
        area: 1,
        mass: 0,
        invMass: 0,
        inertia: 0,
        invInertia: 0,
        aabb: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
        // Physical states
        temperature: opts.temperature !== undefined ? opts.temperature : this.ambientTemp,
        burning: !!opts.burning,
        burnFuel: opts.burnFuel !== undefined ? opts.burnFuel : 12,
        damage: 0,          // 0..1 visual crack damage
        health: 1,          // acid / fire integrity
        charge: opts.charge || 0,          // electrostatic Coulombs (scaled)
        magneticDipole: opts.magneticDipole || 0, // magnetic moment
        // Special attachments / modifiers
        thruster: opts.thruster || 0,      // Newtons along local +X or thrusterAngle
        thrusterAngle: opts.thrusterAngle || 0,
        balloonBuoyancy: opts.balloonBuoyancy || 0, // upward lift force multiplier
        conveyorSpeed: opts.conveyorSpeed || 0,     // tangential surface speed (m/s)
        wingLift: opts.wingLift || 0,      // airfoil lift coefficient
        dragMult: opts.dragMult !== undefined ? opts.dragMult : 1.0,
        customColor: opts.customColor || null,
        // Explosive properties
        isExplosive: opts.isExplosive !== undefined ? opts.isExplosive : !!mat.explosive,
        fuseTimer: opts.fuseTimer !== undefined ? opts.fuseTimer : -1, // >=0 counts down
        blastPower: opts.blastPower || 1.0,
        // Vehicle tag
        isWheel: !!opts.isWheel,
        driveTorque: opts.driveTorque || 0,
        // Optical prism/mirror flags
        isMirror: opts.isMirror !== undefined ? opts.isMirror : matId === 'mirror',
        ior: opts.ior !== undefined ? opts.ior : mat.ior || 0,
        // Sleep & trail
        sleeping: false,
        sleepTimer: 0,
        trail: [],
        lastImpactForce: 0,
        depth: opts.depth || 0, // fracture recursion depth
        lockedColor: opts.lockedColor || null,
        noGravity: !!opts.noGravity,
        submergedFraction: 0,
      };

      if (body.shape === 'circle') {
        body.radius = Math.max(0.05, opts.radius || 0.45);
        body.area = Math.PI * body.radius * body.radius;
        body.mass = isStatic ? 0 : Math.max(0.02, body.area * body.density);
        body.inertia = isStatic || body.fixedRotation ? 0 : 0.5 * body.mass * body.radius * body.radius;
      } else {
        let localVerts = opts.localVerts;
        if (!localVerts) {
          if (shape === 'ramp') {
            localVerts = PS.makeRampVerts(opts.w || 2.5, opts.h || 1.2, !!opts.flip);
          } else if (shape === 'triangle' || shape === 'prism') {
            localVerts = PS.makeTriangleVerts(opts.w || 1.8, opts.h || 1.6);
          } else if (shape === 'poly') {
            localVerts = PS.makeRegularPolyVerts(opts.sides || 6, opts.radius || 0.6);
          } else if (shape === 'gear') {
            const g = PS.makeGearVerts(opts.teeth || 10, opts.radius || 0.9, (opts.radius || 0.9) * 0.72);
            localVerts = g.hull;
            body.gearProfile = g.profile;
          } else {
            localVerts = PS.makeBoxVerts(opts.w || 1.0, opts.h || 1.0);
          }
        }
        const centered = PS.centerPolygon(localVerts);
        body.localVerts = centered.local;
        // If caller supplied localVerts not centered, preserve visual position shift
        if (opts.preserveWorldVerts) {
          body.x += centered.centroid.x;
          body.y += centered.centroid.y;
        }
        body.localNormals = PS.computeNormals(body.localVerts);
        body.area = Math.max(0.005, PS.polygonArea(body.localVerts));
        // Bounding radius
        let maxR = 0;
        for (let i = 0; i < body.localVerts.length; i++) {
          const d = Vec2.len(body.localVerts[i]);
          if (d > maxR) maxR = d;
        }
        body.radius = maxR;
        body.mass = isStatic ? 0 : Math.max(0.02, body.area * body.density);
        body.inertia = isStatic || body.fixedRotation ? 0 : Math.max(0.005, PS.polygonInertiaAboutOrigin(body.localVerts, body.mass));
        body.worldVerts = body.localVerts.map((v) => ({ x: v.x, y: v.y }));
        body.worldNormals = body.localNormals.map((n) => ({ x: n.x, y: n.y }));
      }

      if (opts.massOverride && !isStatic) {
        const scale = opts.massOverride / body.mass;
        body.mass = opts.massOverride;
        body.inertia *= scale;
      }

      body.invMass = body.isStatic ? 0 : 1 / body.mass;
      body.invInertia = body.isStatic || body.fixedRotation ? 0 : 1 / body.inertia;
      this.updateBodyTransform(body);
      this.bodies.push(body);
      return body;
    }

    recomputeBodyMass(body) {
      const mat = PS.MATERIALS[body.material] || PS.MATERIALS.steel;
      if (body.isStatic) {
        body.mass = 0;
        body.invMass = 0;
        body.inertia = 0;
        body.invInertia = 0;
        return;
      }
      body.mass = Math.max(0.02, body.area * body.density);
      if (body.shape === 'circle') {
        body.inertia = body.fixedRotation ? 0 : 0.5 * body.mass * body.radius * body.radius;
      } else {
        body.inertia = body.fixedRotation ? 0 : Math.max(0.005, PS.polygonInertiaAboutOrigin(body.localVerts, body.mass));
      }
      body.invMass = 1 / body.mass;
      body.invInertia = body.fixedRotation ? 0 : 1 / body.inertia;
      if (!body.customColor && mat) {
        body.isMirror = body.material === 'mirror';
        body.ior = mat.ior || 0;
      }
    }

    setBodyMaterial(body, matId) {
      const mat = PS.MATERIALS[matId];
      if (!mat) return;
      body.material = matId;
      body.density = mat.density;
      body.staticFriction = mat.staticFriction;
      body.kineticFriction = mat.kineticFriction;
      body.restitution = mat.restitution;
      body.rollingResistance = mat.rollingResistance;
      body.isExplosive = !!mat.explosive;
      body.isMirror = matId === 'mirror';
      body.ior = mat.ior || 0;
      body.damage = 0;
      this.recomputeBodyMass(body);
      body.sleeping = false;
    }

    removeBody(bodyId) {
      const idx = this.bodies.findIndex((b) => b.id === bodyId);
      if (idx === -1) return false;
      this.bodies.splice(idx, 1);
      this.joints = this.joints.filter((j) => j.bodyA !== bodyId && j.bodyB !== bodyId);
      if (this.grabSpring && this.grabSpring.bodyId === bodyId) this.grabSpring = null;
      return true;
    }

    // Transform helpers
    localToWorld(body, lp) {
      const c = Math.cos(body.angle);
      const s = Math.sin(body.angle);
      return {
        x: body.x + lp.x * c - lp.y * s,
        y: body.y + lp.x * s + lp.y * c,
      };
    }

    worldToLocal(body, wp) {
      const dx = wp.x - body.x;
      const dy = wp.y - body.y;
      const c = Math.cos(-body.angle);
      const s = Math.sin(-body.angle);
      return {
        x: dx * c - dy * s,
        y: dx * s + dy * c,
      };
    }

    updateBodyTransform(body) {
      if (body.shape === 'circle') {
        const r = body.radius;
        body.aabb.minX = body.x - r;
        body.aabb.maxX = body.x + r;
        body.aabb.minY = body.y - r;
        body.aabb.maxY = body.y + r;
        return;
      }
      const c = Math.cos(body.angle);
      const s = Math.sin(body.angle);
      const lv = body.localVerts;
      const ln = body.localNormals;
      const wv = body.worldVerts;
      const wn = body.worldNormals;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < lv.length; i++) {
        const vx = lv[i].x;
        const vy = lv[i].y;
        const wx = body.x + vx * c - vy * s;
        const wy = body.y + vx * s + vy * c;
        wv[i].x = wx;
        wv[i].y = wy;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;

        const nx = ln[i].x;
        const ny = ln[i].y;
        wn[i].x = nx * c - ny * s;
        wn[i].y = nx * s + ny * c;
      }
      body.aabb.minX = minX;
      body.aabb.minY = minY;
      body.aabb.maxX = maxX;
      body.aabb.maxY = maxY;
    }

    // Create constraint / joint
    createJoint(opts) {
      const a = opts.bodyA !== null && opts.bodyA !== undefined ? this.getBodyById(opts.bodyA) : null;
      const b = opts.bodyB !== null && opts.bodyB !== undefined ? this.getBodyById(opts.bodyB) : null;
      if (!a && !b) return null;

      const worldA = opts.worldA || (a ? { x: a.x, y: a.y } : opts.worldB || { x: 0, y: 0 });
      const worldB = opts.worldB || (b ? { x: b.x, y: b.y } : worldA);
      const localA = a ? (opts.localA || this.worldToLocal(a, worldA)) : { x: worldA.x, y: worldA.y };
      const localB = b ? (opts.localB || this.worldToLocal(b, worldB)) : { x: worldB.x, y: worldB.y };
      const dist = Vec2.dist(worldA, worldB);

      const j = {
        id: opts.id || genId(),
        type: opts.type || 'distance', // distance, spring, revolute, weld, rope, elastic, slider, wheel, gear, pulley
        bodyA: a ? a.id : null,
        bodyB: b ? b.id : null,
        localA,
        localB,
        length: opts.length !== undefined ? opts.length : Math.max(0.05, dist),
        stiffness: opts.stiffness !== undefined ? opts.stiffness : 180,
        damping: opts.damping !== undefined ? opts.damping : 6.0,
        breakForce: opts.breakForce !== undefined ? opts.breakForce : 0, // 0 = unbreakable
        // Revolute / Motor / Limits
        motorEnabled: !!opts.motorEnabled,
        motorSpeed: opts.motorSpeed || 0,       // rad/s
        motorTorque: opts.motorTorque || 45,    // N*m
        limitEnabled: !!opts.limitEnabled,
        minAngle: opts.minAngle !== undefined ? opts.minAngle : -Math.PI,
        maxAngle: opts.maxAngle !== undefined ? opts.maxAngle : Math.PI,
        refAngle: a && b ? b.angle - a.angle : (b ? b.angle : (a ? a.angle : 0)),
        // Slider / Wheel axis in localA space
        axis: opts.axis ? Vec2.norm(opts.axis) : { x: 0, y: -1 },
        minTrans: opts.minTrans !== undefined ? opts.minTrans : -2,
        maxTrans: opts.maxTrans !== undefined ? opts.maxTrans : 2,
        // Gear ratio
        gearRatio: opts.gearRatio || 1.0,
        // Pulley fixed anchors
        pulleyAnchorA: opts.pulleyAnchorA || null,
        pulleyAnchorB: opts.pulleyAnchorB || null,
        // Stress telemetry
        stress: 0,      // 0..1 normalized
        forceMag: 0,
        color: opts.color || null,
        visible: opts.visible !== false,
        broken: false,
      };
      this.joints.push(j);
      return j;
    }

    // Add laser emitter
    addLaser(opts) {
      const l = {
        id: genId(),
        x: opts.x || -8,
        y: opts.y || 2,
        angle: opts.angle || 0,
        color: opts.color || 'white', // white, red, green, blue, uv
        power: opts.power !== undefined ? opts.power : 1.0,
        maxBounces: opts.maxBounces || 10,
        enabled: opts.enabled !== false,
        heating: opts.heating !== false,
      };
      this.lasers.push(l);
      return l;
    }

    // Add force zone (fan, vortex, gravity well, repulsor, anti-grav)
    addForceZone(opts) {
      const z = {
        id: genId(),
        type: opts.type || 'fan', // fan, vortex, gravity, repulsor, antigrav
        x: opts.x || 0,
        y: opts.y || 0,
        radius: opts.radius || 4.0,
        strength: opts.strength !== undefined ? opts.strength : 25,
        angle: opts.angle || 0, // direction for fan
        enabled: true,
      };
      this.forceZones.push(z);
      return z;
    }

    // Add fluid particles
    spawnFluidCluster(cx, cy, count = 24, spread = 0.9, type = null, vx = 0, vy = 0) {
      const fType = type || this.waterType || 'water';
      const maxP = this.settings.maxFluidParticles;
      for (let i = 0; i < count; i++) {
        if (this.fluidParticles.length >= maxP) {
          this.fluidParticles.shift();
        }
        const ang = Math.random() * TWO_PI;
        const r = Math.sqrt(Math.random()) * spread;
        this.fluidParticles.push({
          x: cx + Math.cos(ang) * r,
          y: cy + Math.sin(ang) * r,
          vx: vx + (Math.random() - 0.5) * 0.6,
          vy: vy + (Math.random() - 0.5) * 0.6,
          density: 1,
          pressure: 0,
          type: fType,
          life: 1,
        });
      }
    }

    // Spawn FX particle
    spawnFx(x, y, vx, vy, kind, size = 0.08, life = 0.8, color = null) {
      if (this.fxParticles.length >= this.settings.maxFxParticles) {
        this.fxParticles.shift();
      }
      this.fxParticles.push({
        x, y, vx, vy,
        kind, // spark, fire, smoke, steam, ember, debris, bubble, shard
        size,
        life,
        maxLife: life,
        color,
      });
    }

    // Create articulated Ragdoll
    spawnRagdoll(x, y, scale = 1.0) {
      const grp = -genId();
      const s = scale;
      const head = this.createBody({
        shape: 'circle', subType: 'ragdoll', material: 'cork',
        x, y: y + 1.55 * s, radius: 0.24 * s,
        collisionGroup: grp, customColor: '#d9b59a', name: 'Ragdoll Head',
      });
      const torso = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'oak',
        x, y: y + 0.9 * s, w: 0.48 * s, h: 0.85 * s,
        collisionGroup: grp, customColor: '#3d6f9e', name: 'Ragdoll Torso',
      });
      const uArmL = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'cork',
        x: x - 0.36 * s, y: y + 1.08 * s, w: 0.16 * s, h: 0.44 * s,
        collisionGroup: grp, customColor: '#4c84b8', name: 'Ragdoll Arm',
      });
      const lArmL = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'cork',
        x: x - 0.36 * s, y: y + 0.66 * s, w: 0.14 * s, h: 0.42 * s,
        collisionGroup: grp, customColor: '#d9b59a', name: 'Ragdoll Forearm',
      });
      const uArmR = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'cork',
        x: x + 0.36 * s, y: y + 1.08 * s, w: 0.16 * s, h: 0.44 * s,
        collisionGroup: grp, customColor: '#4c84b8', name: 'Ragdoll Arm',
      });
      const lArmR = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'cork',
        x: x + 0.36 * s, y: y + 0.66 * s, w: 0.14 * s, h: 0.42 * s,
        collisionGroup: grp, customColor: '#d9b59a', name: 'Ragdoll Forearm',
      });
      const uLegL = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'oak',
        x: x - 0.14 * s, y: y + 0.22 * s, w: 0.19 * s, h: 0.54 * s,
        collisionGroup: grp, customColor: '#35414f', name: 'Ragdoll Thigh',
      });
      const lLegL = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'oak',
        x: x - 0.14 * s, y: y - 0.30 * s, w: 0.16 * s, h: 0.52 * s,
        collisionGroup: grp, customColor: '#2c3642', name: 'Ragdoll Shin',
      });
      const uLegR = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'oak',
        x: x + 0.14 * s, y: y + 0.22 * s, w: 0.19 * s, h: 0.54 * s,
        collisionGroup: grp, customColor: '#35414f', name: 'Ragdoll Thigh',
      });
      const lLegR = this.createBody({
        shape: 'box', subType: 'ragdoll', material: 'oak',
        x: x + 0.14 * s, y: y - 0.30 * s, w: 0.16 * s, h: 0.52 * s,
        collisionGroup: grp, customColor: '#2c3642', name: 'Ragdoll Shin',
      });

      const pin = (a, b, wx, wy, minA, maxA) => this.createJoint({
        type: 'revolute', bodyA: a.id, bodyB: b.id, worldA: { x: wx, y: wy },
        limitEnabled: true, minAngle: minA, maxAngle: maxA, damping: 2.2,
      });

      pin(torso, head, x, y + 1.33 * s, -0.75, 0.75);
      pin(torso, uArmL, x - 0.26 * s, y + 1.24 * s, -2.4, 1.4);
      pin(uArmL, lArmL, x - 0.36 * s, y + 0.86 * s, -2.1, 0.2);
      pin(torso, uArmR, x + 0.26 * s, y + 1.24 * s, -1.4, 2.4);
      pin(uArmR, lArmR, x + 0.36 * s, y + 0.86 * s, -0.2, 2.1);
      pin(torso, uLegL, x - 0.14 * s, y + 0.48 * s, -1.4, 1.2);
      pin(uLegL, lLegL, x - 0.14 * s, y - 0.04 * s, -0.15, 2.1);
      pin(torso, uLegR, x + 0.14 * s, y + 0.48 * s, -1.2, 1.4);
      pin(uLegR, lLegR, x + 0.14 * s, y - 0.04 * s, -2.1, 0.15);
      return torso;
    }

    // Create driveable suspension buggy / car
    spawnVehicle(x, y, scale = 1.0) {
      const grp = -genId();
      const s = scale;
      const chassis = this.createBody({
        shape: 'box', subType: 'vehicle', material: 'aluminum',
        x, y: y + 0.55 * s, w: 3.1 * s, h: 0.62 * s,
        collisionGroup: grp, customColor: '#d96b38', name: 'Vehicle Chassis',
      });
      const cab = this.createBody({
        shape: 'poly', subType: 'vehicle', material: 'glass',
        x: x - 0.15 * s, y: y + 1.15 * s,
        localVerts: [
          { x: -0.95 * s, y: -0.28 * s },
          { x: 0.95 * s, y: -0.28 * s },
          { x: 0.45 * s, y: 0.32 * s },
          { x: -0.65 * s, y: 0.32 * s },
        ],
        collisionGroup: grp, name: 'Vehicle Canopy',
      });
      this.createJoint({ type: 'weld', bodyA: chassis.id, bodyB: cab.id, worldA: { x: x - 0.15 * s, y: y + 0.86 * s } });

      const wRear = this.createBody({
        shape: 'circle', subType: 'wheel', material: 'rubber',
        x: x - 1.15 * s, y: y + 0.0, radius: 0.52 * s,
        collisionGroup: grp, isWheel: true, name: 'Rear Wheel',
      });
      const wFront = this.createBody({
        shape: 'circle', subType: 'wheel', material: 'rubber',
        x: x + 1.15 * s, y: y + 0.0, radius: 0.52 * s,
        collisionGroup: grp, isWheel: true, name: 'Front Wheel',
      });

      this.createJoint({
        type: 'wheel', bodyA: chassis.id, bodyB: wRear.id,
        worldA: { x: x - 1.15 * s, y: y + 0.45 * s },
        worldB: { x: wRear.x, y: wRear.y },
        length: 0.55 * s, stiffness: 120 * s, damping: 14 * s,
        axis: { x: 0, y: -1 }, minTrans: -0.35 * s, maxTrans: 0.45 * s,
      });
      this.createJoint({
        type: 'wheel', bodyA: chassis.id, bodyB: wFront.id,
        worldA: { x: x + 1.15 * s, y: y + 0.45 * s },
        worldB: { x: wFront.x, y: wFront.y },
        length: 0.55 * s, stiffness: 120 * s, damping: 14 * s,
        axis: { x: 0, y: -1 }, minTrans: -0.35 * s, maxTrans: 0.45 * s,
      });
      return { chassis, wRear, wFront };
    }

    // Create XPBD soft body (pressure-preserved ring blob)
    spawnSoftBody(x, y, radius = 0.9, nodes = 14, color = '#46d2a4') {
      const pts = [];
      const springs = [];
      for (let i = 0; i < nodes; i++) {
        const a = (TWO_PI * i) / nodes;
        pts.push({
          x: x + Math.cos(a) * radius,
          y: y + Math.sin(a) * radius,
          px: x + Math.cos(a) * radius,
          py: y + Math.sin(a) * radius,
          vx: 0, vy: 0,
        });
      }
      // Structural perimeter + skip-one bending + cross-chord support
      for (let i = 0; i < nodes; i++) {
        const j = (i + 1) % nodes;
        const k = (i + 2) % nodes;
        const opp = (i + Math.floor(nodes / 2)) % nodes;
        springs.push({ a: i, b: j, rest: Vec2.dist(pts[i], pts[j]), stiffness: 0.92 });
        springs.push({ a: i, b: k, rest: Vec2.dist(pts[i], pts[k]), stiffness: 0.5 });
        if (i < Math.floor(nodes / 2)) {
          springs.push({ a: i, b: opp, rest: Vec2.dist(pts[i], pts[opp]), stiffness: 0.25 });
        }
      }
      const restArea = PS.polygonArea(pts);
      const sb = {
        id: genId(),
        points: pts,
        springs,
        restArea,
        pressure: 1.0,
        color,
        mass: 1.0,
      };
      this.softBodies.push(sb);
      return sb;
    }

    // Create tearable XPBD cloth / curtain
    spawnCloth(x, y, w = 4.0, h = 2.6, cols = 11, rows = 8, color = '#e06c58', pinMode = 'corners') {
      const pts = [];
      const links = [];
      const dx = w / (cols - 1);
      const dy = h / (rows - 1);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const px = x + c * dx;
          const py = y - r * dy;
          let pinned = false;
          if (r === 0) {
            if (pinMode === 'top') pinned = true;
            else if (pinMode === 'corners' && (c === 0 || c === cols - 1 || c === Math.floor(cols / 2))) pinned = true;
          }
          pts.push({ x: px, y: py, px, py, vx: 0, vy: 0, pinned });
        }
      }
      const idx = (r, c) => r * cols + c;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (c < cols - 1) links.push({ a: idx(r, c), b: idx(r, c + 1), rest: dx, broken: false });
          if (r < rows - 1) links.push({ a: idx(r, c), b: idx(r + 1, c), rest: dy, broken: false });
        }
      }
      const cloth = { id: genId(), cols, rows, points: pts, links, color, tearRatio: 2.35 };
      this.cloths.push(cloth);
      return cloth;
    }

    // Create Rope / Chain between two points
    spawnChain(p1, p2, segments = 10, matId = 'steel', pinStart = true, pinEnd = false) {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const total = Math.hypot(dx, dy);
      const segLen = Math.max(0.18, total / segments);
      const links = [];
      let prev = null;
      for (let i = 0; i < segments; i++) {
        const t = (i + 0.5) / segments;
        const angle = Math.atan2(dy, dx);
        const b = this.createBody({
          shape: 'box', subType: 'chain', material: matId,
          x: p1.x + dx * t, y: p1.y + dy * t,
          w: segLen * 0.92, h: Math.min(0.16, segLen * 0.32),
          angle, name: 'Chain Link',
        });
        if (i === 0 && pinStart) {
          this.createJoint({ type: 'revolute', bodyA: null, bodyB: b.id, worldA: { x: p1.x, y: p1.y }, worldB: { x: p1.x, y: p1.y } });
        }
        if (prev) {
          const jx = p1.x + dx * (i / segments);
          const jy = p1.y + dy * (i / segments);
          this.createJoint({ type: 'revolute', bodyA: prev.id, bodyB: b.id, worldA: { x: jx, y: jy }, damping: 0.6 });
        }
        if (i === segments - 1 && pinEnd) {
          this.createJoint({ type: 'revolute', bodyA: null, bodyB: b.id, worldA: { x: p2.x, y: p2.y }, worldB: { x: p2.x, y: p2.y } });
        }
        links.push(b);
        prev = b;
      }
      return links;
    }

    // Create Helium Balloon tethered optionally
    spawnBalloon(x, y, radius = 0.55, color = '#e35d6a', tetherToGround = false) {
      const b = this.createBody({
        shape: 'circle', subType: 'balloon', material: 'rubber',
        x, y, radius, density: 0.08, restitution: 0.72,
        balloonBuoyancy: 18.0, customColor: color, name: 'Helium Balloon',
        dragMult: 3.2,
      });
      if (tetherToGround) {
        this.createJoint({
          type: 'rope', bodyA: null, bodyB: b.id,
          worldA: { x, y: this.floorY },
          worldB: { x, y: y - radius * 0.9 },
          length: Math.max(1.2, y - this.floorY - radius * 0.9),
          color: 'rgba(220,230,240,0.65)',
        });
      }
      return b;
    }

    // Trigger Explosion (shockwave, blast impulse, shrapnel, chain reaction)
    triggerExplosion(x, y, power = 1.0, radius = 7.5) {
      this.explosionCount++;
      this.screenShake = Math.min(1.8, this.screenShake + 0.55 * power);
      this.shockwaves.push({
        x, y,
        r: 0.1,
        maxR: radius * (0.9 + power * 0.35),
        speed: 22 + power * 8,
        alpha: 1.0,
        power,
      });

      const blastImpulse = 95 * power;
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        const dx = b.x - x;
        const dy = b.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < radius && dist > 1e-4) {
          const falloff = Math.pow(1 - dist / radius, 1.5);
          if (!b.isStatic) {
            b.sleeping = false;
            const nx = dx / dist;
            const ny = dy / dist;
            const j = blastImpulse * falloff;
            b.vx += nx * j * b.invMass;
            b.vy += ny * j * b.invMass;
            b.omega += (Math.random() - 0.5) * 8 * falloff;
          }
          // Thermal pulse
          if (this.settings.thermalEnabled) {
            b.temperature += 550 * falloff * power;
          }
          // Human scream reaction when caught in explosion shockwave
          if (this.settings.soundEnabled && PS.audio && b.subType === 'ragdoll' && falloff > 0.22) {
            PS.audio.humanHurt(Math.min(1, 0.65 + falloff * 0.35), 'ah_long');
          }
          // Chain reaction for explosive bodies
          if (b.isExplosive && b.fuseTimer < 0 && falloff > 0.25) {
            b.fuseTimer = 0.08 + Math.random() * 0.18;
          }
          // Shatter fragile objects near blast
          if (this.settings.fractureEnabled && !b.isStatic && b.shape === 'poly' && b.depth < 2) {
            const mat = PS.MATERIALS[b.material];
            if (mat && mat.fracturable && blastImpulse * falloff > mat.toughness * 0.9) {
              b._pendingShatter = { x, y, force: blastImpulse * falloff };
            }
          }
        }
      }

      // Push fluid particles
      for (let i = 0; i < this.fluidParticles.length; i++) {
        const p = this.fluidParticles[i];
        const dx = p.x - x;
        const dy = p.y - y;
        const d = Math.hypot(dx, dy);
        if (d < radius && d > 1e-3) {
          const f = (1 - d / radius) * 18 * power;
          p.vx += (dx / d) * f;
          p.vy += (dy / d) * f;
        }
      }

      // Fire, embers, smoke
      for (let i = 0; i < 42; i++) {
        const ang = Math.random() * TWO_PI;
        const spd = 3 + Math.random() * 14 * power;
        this.spawnFx(
          x + Math.cos(ang) * 0.2,
          y + Math.sin(ang) * 0.2,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd + 1.5,
          i < 16 ? 'fire' : i < 30 ? 'ember' : 'smoke',
          i < 16 ? 0.35 + Math.random() * 0.4 : 0.12 + Math.random() * 0.22,
          0.4 + Math.random() * 0.85
        );
      }

      if (this.settings.soundEnabled && PS.audio) PS.audio.explode(power);
      if (this.onEvent) this.onEvent('explosion', { x, y, power });
    }

    // Physically slice polygons along line segment a -> b
    sliceBodiesByLine(a, b) {
      let slicedCount = 0;
      const toRemove = [];
      const toAdd = [];

      for (let i = 0; i < this.bodies.length; i++) {
        const body = this.bodies[i];
        if (body.isStatic) continue;
        if (body.shape === 'circle') {
          // Approximate circle with 12-gon when sliced
          const c = PS.closestPointOnSegment({ x: body.x, y: body.y }, a, b);
          if (Vec2.dist(c, { x: body.x, y: body.y }) < body.radius * 0.92) {
            const polyVerts = PS.makeRegularPolyVerts(12, body.radius);
            const wv = polyVerts.map((v) => ({ x: body.x + v.x, y: body.y + v.y }));
            const split = PS.splitPolygonByLine(wv, a, b);
            if (split) {
              toRemove.push(body.id);
              split.forEach((sv) => toAdd.push(this._makeShard(body, sv, a, b)));
              slicedCount++;
            }
          }
          continue;
        }
        // Test if segment crosses polygon AABB and edges
        let hits = 0;
        const wv = body.worldVerts;
        for (let k = 0; k < wv.length; k++) {
          if (PS.segmentSegmentIntersection(a, b, wv[k], wv[(k + 1) % wv.length])) hits++;
        }
        if (hits >= 2) {
          const split = PS.splitPolygonByLine(wv, a, b);
          if (split) {
            toRemove.push(body.id);
            split.forEach((sv) => toAdd.push(this._makeShard(body, sv, a, b)));
            slicedCount++;
          }
        }
      }

      // Also slice intersecting ropes/springs
      const cutJoints = [];
      for (let i = 0; i < this.joints.length; i++) {
        const j = this.joints[i];
        const ba = j.bodyA ? this.getBodyById(j.bodyA) : null;
        const bb = j.bodyB ? this.getBodyById(j.bodyB) : null;
        const wa = ba ? this.localToWorld(ba, j.localA) : j.localA;
        const wb = bb ? this.localToWorld(bb, j.localB) : j.localB;
        if (PS.segmentSegmentIntersection(a, b, wa, wb)) {
          cutJoints.push(j.id);
        }
      }
      if (cutJoints.length > 0) {
        this.joints = this.joints.filter((j) => !cutJoints.includes(j.id));
        slicedCount += cutJoints.length;
      }

      // Also tear cloth links
      for (const cl of this.cloths) {
        for (const lk of cl.links) {
          if (lk.broken) continue;
          const pa = cl.points[lk.a];
          const pb = cl.points[lk.b];
          if (PS.segmentSegmentIntersection(a, b, pa, pb)) {
            lk.broken = true;
            slicedCount++;
          }
        }
      }

      if (toRemove.length > 0) {
        toRemove.forEach((id) => this.removeBody(id));
        toAdd.forEach((cfg) => this.createBody(cfg));
      }

      if (slicedCount > 0 && this.settings.soundEnabled && PS.audio) {
        PS.audio.slice();
      }
      return slicedCount;
    }

    _makeShard(parent, worldVerts, cutA, cutB) {
      const { local, centroid } = PS.centerPolygon(worldVerts);
      const rx = centroid.x - parent.x;
      const ry = centroid.y - parent.y;
      const n = Vec2.norm({ x: -(cutB.y - cutA.y), y: cutB.x - cutA.x });
      const side = Math.sign((centroid.x - cutA.x) * n.x + (centroid.y - cutA.y) * n.y) || 1;
      return {
        shape: 'poly',
        material: parent.material,
        x: centroid.x,
        y: centroid.y,
        angle: 0,
        vx: parent.vx - parent.omega * ry + n.x * side * 0.45,
        vy: parent.vy + parent.omega * rx + n.y * side * 0.45,
        omega: parent.omega + (Math.random() - 0.5) * 0.4,
        localVerts: local,
        density: parent.density,
        staticFriction: parent.staticFriction,
        kineticFriction: parent.kineticFriction,
        restitution: parent.restitution,
        temperature: parent.temperature,
        burning: parent.burning,
        customColor: parent.customColor,
        charge: parent.charge * 0.5,
        ior: parent.ior,
        isMirror: parent.isMirror,
        depth: parent.depth + 1,
        name: `${parent.name} Shard`,
      };
    }

    // Dynamic fracture into convex shards
    shatterBody(body, impactX = null, impactY = null) {
      if (body.isStatic || body.depth >= 2 || body.area < 0.08) return false;
      const cx = impactX !== null ? impactX : body.x;
      const cy = impactY !== null ? impactY : body.y;

      let polyWorld = body.shape === 'poly'
        ? body.worldVerts.map((v) => ({ x: v.x, y: v.y }))
        : PS.makeRegularPolyVerts(8, body.radius).map((v) => ({ x: body.x + v.x, y: body.y + v.y }));

      // Split iteratively by 2-3 randomized stress planes passing near impact point
      let pieces = [polyWorld];
      const cuts = body.area > 1.2 ? 3 : 2;
      for (let c = 0; c < cuts; c++) {
        const ang = (Math.PI * c) / cuts + (Math.random() - 0.5) * 0.9;
        const p0 = { x: cx + (Math.random() - 0.5) * 0.25, y: cy + (Math.random() - 0.5) * 0.25 };
        const p1 = { x: p0.x + Math.cos(ang), y: p0.y + Math.sin(ang) };
        const nextPieces = [];
        for (const p of pieces) {
          const sp = PS.splitPolygonByLine(p, p0, p1);
          if (sp) {
            nextPieces.push(sp[0], sp[1]);
          } else {
            nextPieces.push(p);
          }
        }
        pieces = nextPieces;
      }

      if (pieces.length < 2) return false;
      this.shatterCount++;
      this.removeBody(body.id);

      const mat = PS.MATERIALS[body.material];
      for (const pv of pieces) {
        const { local, centroid } = PS.centerPolygon(pv);
        if (PS.polygonArea(local) < 0.015) continue;
        const rx = centroid.x - body.x;
        const ry = centroid.y - body.y;
        const pushDir = Vec2.norm({ x: centroid.x - cx, y: centroid.y - cy });
        this.createBody({
          shape: 'poly',
          material: body.material,
          x: centroid.x,
          y: centroid.y,
          angle: 0,
          vx: body.vx - body.omega * ry + pushDir.x * (0.8 + Math.random() * 1.4),
          vy: body.vy + body.omega * rx + pushDir.y * (0.8 + Math.random() * 1.4),
          omega: body.omega + (Math.random() - 0.5) * 4.0,
          localVerts: local,
          density: body.density,
          temperature: body.temperature,
          burning: body.burning,
          customColor: body.customColor,
          depth: body.depth + 1,
          name: `${mat ? mat.name : 'Body'} Shard`,
        });
      }

      // Micro debris
      for (let i = 0; i < 12; i++) {
        const ang = Math.random() * TWO_PI;
        const spd = 1.5 + Math.random() * 5.0;
        this.spawnFx(
          cx, cy,
          body.vx * 0.5 + Math.cos(ang) * spd,
          body.vy * 0.5 + Math.sin(ang) * spd,
          'shard',
          0.05 + Math.random() * 0.07,
          0.6 + Math.random() * 0.7,
          body.customColor || (mat ? mat.color : '#aaa')
        );
      }

      if (this.settings.soundEnabled && PS.audio) {
        if (body.material === 'glass' || body.material === 'ice' || body.material === 'mirror') {
          PS.audio.shatter();
        } else {
          PS.audio.impact(mat ? mat.acoustic : 'stone', 0.85, body.mass);
        }
      }
      return true;
    }

    // ==================== MAIN SIMULATION STEP ====================
    step(dt) {
      const t0 = performance.now();
      const clampedDt = clamp(dt, 0.0005, 0.05);
      const substeps = Math.max(1, Math.min(8, this.settings.substeps));
      const sdt = clampedDt / substeps;

      this.contacts = [];
      this.screenShake = Math.max(0, this.screenShake - clampedDt * 2.8);

      for (let s = 0; s < substeps; s++) {
        this._substep(sdt, s === substeps - 1);
      }

      this.time += clampedDt;
      this.stepCount++;

      // Update FX particles & shockwaves once per frame
      this._updateFx(clampedDt);
      this._updateShockwaves(clampedDt);

      // Update optical ray tracing
      if (this.settings.opticsEnabled && this.lasers.length > 0) {
        this._traceLasers(clampedDt);
      } else {
        this.laserSegments = [];
      }

      // Compute telemetry & energy history
      this._updateTelemetry();
      this.lastSolveMs = performance.now() - t0;
    }

    _substep(dt, recordContacts) {
      const bodies = this.bodies;
      const n = bodies.length;

      // 1. Apply external forces (gravity, drag, Magnus, lift, buoyancy, wind, EM, grabber)
      this._applyForces(dt);

      // 2. Integrate velocities
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        if (b.isStatic || b.sleeping) continue;
        b.vx += b.fx * b.invMass * dt;
        b.vy += b.fy * b.invMass * dt;
        b.omega += b.torque * b.invInertia * dt;
        b.fx = 0;
        b.fy = 0;
        b.torque = 0;

        // Mild stability cap
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 68) {
          const k = 68 / spd;
          b.vx *= k;
          b.vy *= k;
        }
        if (Math.abs(b.omega) > 40) b.omega = Math.sign(b.omega) * 40;
      }

      // 3. Vehicle motor drive input
      if (this.vehicleInput.throttle !== 0 || this.vehicleInput.jump) {
        for (let i = 0; i < n; i++) {
          const b = bodies[i];
          if (b.isWheel && !b.isStatic) {
            b.sleeping = false;
            b.omega -= this.vehicleInput.throttle * 28 * dt;
            if (Math.abs(b.omega) > 36) b.omega = Math.sign(b.omega) * 36;
          }
          if (this.vehicleInput.jump && b.subType === 'vehicle' && !b.isStatic) {
            b.vy += 4.5 * dt;
          }
        }
      }

      // 4. Broadphase + Narrowphase collision detection
      const manifolds = this._detectCollisions();

      // 5. Solve velocity constraints (joints + contacts)
      const iters = this.settings.velocityIterations;
      for (let it = 0; it < iters; it++) {
        this._solveJoints(dt, it === 0);
        this._solveContactVelocities(manifolds, it === 0);
      }

      // 6. Integrate positions
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        if (b.isStatic || b.sleeping) continue;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.angle += b.omega * dt;
        this.updateBodyTransform(b);
      }

      // 7. Positional correction (remove overlap without adding energy)
      const posIters = this.settings.positionIterations;
      for (let it = 0; it < posIters; it++) {
        this._solveContactPositions(manifolds);
      }

      // Update sleeping & trails
      const sleepEn = this.settings.sleepingEnabled;
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        if (b.isStatic) continue;
        if (sleepEn && !b.burning && b.fuseTimer < 0 && b.thruster === 0 && !this.grabSpring) {
          const ke = b.vx * b.vx + b.vy * b.vy + b.omega * b.omega * 0.2;
          if (ke < 0.008) {
            b.sleepTimer += dt;
            if (b.sleepTimer > 0.75) {
              b.sleeping = true;
              b.vx = 0;
              b.vy = 0;
              b.omega = 0;
            }
          } else {
            b.sleepTimer = 0;
            b.sleeping = false;
          }
        }
        // Motion trails
        if (recordContacts && PS.overlaysRef && PS.overlaysRef.trails) {
          const last = b.trail[b.trail.length - 1];
          if (!last || Vec2.distSq(last, b) > 0.015) {
            b.trail.push({ x: b.x, y: b.y });
            if (b.trail.length > 48) b.trail.shift();
          }
        }
      }

      // 8. Process pending fractures & explosions
      const toShatter = [];
      const toExplode = [];
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b._pendingShatter) {
          toShatter.push({ body: b, info: b._pendingShatter });
          b._pendingShatter = null;
        }
        if (b.fuseTimer >= 0) {
          b.fuseTimer -= dt;
          if (Math.random() < 0.45) {
            this.spawnFx(b.x, b.y + 0.2, (Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, 'spark', 0.06, 0.25);
          }
          if (b.fuseTimer <= 0) {
            toExplode.push(b);
          }
        }
      }
      for (const item of toShatter) {
        if (this.getBodyById(item.body.id)) {
          this.shatterBody(item.body, item.info.x, item.info.y);
        }
      }
      for (const b of toExplode) {
        if (this.getBodyById(b.id)) {
          const bx = b.x, by = b.y, pw = b.blastPower;
          this.removeBody(b.id);
          this.triggerExplosion(bx, by, pw, 7.5 + pw * 2.5);
        }
      }

      // 9. Thermodynamics, fire, melting, acid
      if (this.settings.thermalEnabled) {
        this._updateThermodynamics(dt, manifolds);
      }

      // 10. SPH fluid particles
      if (this.fluidParticles.length > 0) {
        this._updateFluid(dt);
      }

      // 11. XPBD soft bodies & cloth
      if (this.softBodies.length > 0) {
        this._updateSoftBodies(dt);
      }
      if (this.cloths.length > 0) {
        this._updateCloths(dt);
      }

      if (recordContacts) {
        this.contacts = manifolds;
      }
    }

    _applyForces(dt) {
      const bodies = this.bodies;
      const n = bodies.length;
      const gx = this.gravity.x;
      const gy = this.gravity.y;
      const rhoAir = this.airDensity;
      const gust = this.wind.gust * Math.sin(this.time * this.wind.gustFreq * TWO_PI);
      const wx = this.wind.x + gust;
      const wy = this.wind.y;
      const fluidInfo = PS.FLUID_TYPES[this.waterType] || PS.FLUID_TYPES.water;

      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        b.submergedFraction = 0;
        b.lastImpactForce *= 0.9;
        if (b.isStatic || b.sleeping) continue;

        // Gravity (uniform or off if N-body / noGravity)
        if (!b.noGravity && !this.settings.nBodyGravity) {
          b.fx += b.mass * gx;
          b.fy += b.mass * gy;
        }

        // Helium Balloon lift
        if (b.balloonBuoyancy > 0 && rhoAir > 0.01) {
          b.fy += b.balloonBuoyancy * b.area * Math.min(2.0, rhoAir / 1.225);
        }

        // Thruster / Rocket propulsion
        if (b.thruster !== 0) {
          const ang = b.angle + b.thrusterAngle;
          const tx = Math.cos(ang);
          const ty = Math.sin(ang);
          b.fx += tx * b.thruster;
          b.fy += ty * b.thruster;
          if (Math.random() < 0.65) {
            this.spawnFx(
              b.x - tx * b.radius * 0.85,
              b.y - ty * b.radius * 0.85,
              b.vx - tx * (6 + Math.random() * 5) + (Math.random() - 0.5) * 1.4,
              b.vy - ty * (6 + Math.random() * 5) + (Math.random() - 0.5) * 1.4,
              'fire', 0.14 + Math.random() * 0.12, 0.25 + Math.random() * 0.2
            );
          }
        }

        // Aerodynamics: Quadratic drag + Wind + Airfoil Lift + Magnus Effect
        if (this.settings.aerodynamicsEnabled && rhoAir > 0.001) {
          const rvx = b.vx - wx;
          const rvy = b.vy - wy;
          const speedSq = rvx * rvx + rvy * rvy;
          if (speedSq > 1e-4) {
            const speed = Math.sqrt(speedSq);
            const cd = (b.shape === 'circle' ? 0.47 : 1.05) * b.dragMult;
            const area = b.shape === 'circle' ? 2 * b.radius : Math.max(0.2, b.radius * 1.5);
            const dragMag = 0.5 * rhoAir * cd * area * speedSq * 0.04;
            b.fx -= (rvx / speed) * dragMag;
            b.fy -= (rvy / speed) * dragMag;

            // Magnus effect (F_M proportional to omega x v)
            if (this.settings.magnusEnabled && Math.abs(b.omega) > 0.2) {
              const magScale = 0.032 * rhoAir * area * b.omega;
              b.fx += -rvy * magScale;
              b.fy += rvx * magScale;
            }

            // Airfoil Lift
            if (b.wingLift > 0) {
              const fwdX = Math.cos(b.angle);
              const fwdY = Math.sin(b.angle);
              const vDotF = rvx * fwdX + rvy * fwdY;
              const vCrossF = rvx * fwdY - rvy * fwdX;
              const aoa = Math.atan2(vCrossF, Math.abs(vDotF) + 0.01);
              const cl = Math.sin(2 * aoa) * b.wingLift;
              const lift = 0.5 * rhoAir * area * speedSq * cl * 0.08;
              b.fx += (-rvy / speed) * lift;
              b.fy += (rvx / speed) * lift;
            }
          }
          // Subtle rotational air damping
          b.torque -= b.omega * 0.025 * rhoAir * b.radius * b.radius;
        }

        // Exact Archimedes Buoyancy (horizontal fluid pool clipping)
        if (this.settings.buoyancyEnabled && this.waterEnabled) {
          this._applyArchimedesBuoyancy(b, fluidInfo);
        }

        // Force Zones (fans, vortices, gravity wells, repulsors)
        for (let zIdx = 0; zIdx < this.forceZones.length; zIdx++) {
          const z = this.forceZones[zIdx];
          if (!z.enabled) continue;
          const dx = b.x - z.x;
          const dy = b.y - z.y;
          const dist = Math.hypot(dx, dy);
          if (dist < z.radius && dist > 1e-4) {
            const falloff = 1 - dist / z.radius;
            if (z.type === 'fan') {
              b.fx += Math.cos(z.angle) * z.strength * falloff * 2.5;
              b.fy += Math.sin(z.angle) * z.strength * falloff * 2.5;
            } else if (z.type === 'vortex') {
              const tx = -dy / dist;
              const ty = dx / dist;
              b.fx += (tx * z.strength * 2.2 - (dx / dist) * z.strength * 0.7) * falloff;
              b.fy += (ty * z.strength * 2.2 - (dy / dist) * z.strength * 0.7) * falloff;
              b.torque += z.strength * 0.15 * falloff;
            } else if (z.type === 'gravity') {
              const f = (z.strength * b.mass) / Math.max(0.6, dist * dist);
              b.fx -= (dx / dist) * f;
              b.fy -= (dy / dist) * f;
            } else if (z.type === 'repulsor') {
              const f = (z.strength * b.mass) / Math.max(0.6, dist * dist);
              b.fx += (dx / dist) * f;
              b.fy += (dy / dist) * f;
            } else if (z.type === 'antigrav') {
              b.fx -= b.mass * gx * falloff * 1.4;
              b.fy -= b.mass * gy * falloff * 1.4;
            }
          }
        }
      }

      // Pairwise N-Body Gravity + Electromagnetism (Coulomb charge & magnetic dipoles)
      const doNBody = this.settings.nBodyGravity;
      const doEM = this.settings.emEnabled;
      if (doNBody || doEM) {
        const G = this.settings.gravityConstant;
        for (let i = 0; i < n; i++) {
          const a = bodies[i];
          for (let j = i + 1; j < n; j++) {
            const b = bodies[j];
            if (a.isStatic && b.isStatic) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < 1e-4) continue;
            const dist = Math.sqrt(dSq);
            const nx = dx / dist;
            const ny = dy / dist;

            // Mutual N-Body Gravity
            if (doNBody && !a.noGravity && !b.noGravity) {
              const softSq = dSq + 0.25;
              const f = (G * (a.mass || 80) * (b.mass || 80)) / softSq;
              if (!a.isStatic) { a.sleeping = false; a.fx += nx * f; a.fy += ny * f; }
              if (!b.isStatic) { b.sleeping = false; b.fx -= nx * f; b.fy -= ny * f; }
            }

            // Electromagnetism
            if (doEM && dist < 14) {
              // Coulomb electrostatic force
              if (a.charge !== 0 && b.charge !== 0) {
                const f = (12.0 * a.charge * b.charge) / Math.max(0.35, dSq);
                // like charges repel (+f pushes apart)
                if (!a.isStatic) { a.sleeping = false; a.fx -= nx * f; a.fy -= ny * f; }
                if (!b.isStatic) { b.sleeping = false; b.fx += nx * f; b.fy += ny * f; }
              }

              // Magnetic attraction between magnets & ferromagnetic metals (steel)
              const aMag = a.magneticDipole !== 0;
              const bMag = b.magneticDipole !== 0;
              const aFerro = PS.MATERIALS[a.material] && PS.MATERIALS[a.material].ferromagnetic;
              const bFerro = PS.MATERIALS[b.material] && PS.MATERIALS[b.material].ferromagnetic;

              if (aMag && bMag) {
                const f = (22.0 * a.magneticDipole * b.magneticDipole) / Math.max(0.4, dSq * Math.sqrt(dist));
                // Torque alignment (simplified dipole-dipole alignment)
                const alignA = Math.sin(b.angle - a.angle);
                if (!a.isStatic) {
                  a.sleeping = false;
                  a.fx -= nx * f; a.fy -= ny * f;
                  a.torque += alignA * 6.0 / Math.max(0.8, dist);
                }
                if (!b.isStatic) {
                  b.sleeping = false;
                  b.fx += nx * f; b.fy += ny * f;
                  b.torque -= alignA * 6.0 / Math.max(0.8, dist);
                }
              } else if ((aMag && bFerro) || (bMag && aFerro)) {
                const strength = Math.abs(aMag ? a.magneticDipole : b.magneticDipole);
                const massTarget = aMag ? b.mass : a.mass;
                const f = (14.0 * strength * Math.min(20, massTarget || 10)) / Math.max(0.35, dSq);
                if (!a.isStatic) { a.sleeping = false; a.fx += nx * f; a.fy += ny * f; }
                if (!b.isStatic) { b.sleeping = false; b.fx -= nx * f; b.fy -= ny * f; }
              }
            }
          }
        }
      }

      // Interactive Mouse Grab Spring (Hooke's law)
      if (this.grabSpring) {
        const b = this.getBodyById(this.grabSpring.bodyId);
        if (b && !b.isStatic) {
          b.sleeping = false;
          const anchor = this.localToWorld(b, this.grabSpring.localAnchor);
          const dx = this.grabSpring.target.x - anchor.x;
          const dy = this.grabSpring.target.y - anchor.y;
          const k = 110 * Math.max(0.8, Math.min(40, b.mass));
          const c = 16 * Math.max(0.8, Math.min(40, b.mass));
          const rx = anchor.x - b.x;
          const ry = anchor.y - b.y;
          const vx = b.vx - b.omega * ry;
          const vy = b.vy + b.omega * rx;
          const fx = dx * k - vx * c;
          const fy = dy * k - vy * c;
          b.fx += fx;
          b.fy += fy;
          b.torque += rx * fy - ry * fx;
        }
      }
    }

    _applyArchimedesBuoyancy(b, fluid) {
      const wl = this.waterLevel;
      if (b.aabb.minY >= wl) return;

      let subArea = 0;
      let cx = b.x;
      let cy = b.y;

      if (b.shape === 'circle') {
        const r = b.radius;
        const h = clamp(wl - (b.y - r), 0, 2 * r);
        if (h <= 0) return;
        if (h >= 2 * r) {
          subArea = b.area;
        } else {
          const d = r - h;
          subArea = r * r * Math.acos(clamp(d / r, -1, 1)) - d * Math.sqrt(Math.max(0, r * r - d * d));
          cy = b.y - r + h * 0.45;
        }
      } else {
        // Exact polygon clipping below horizontal water plane y <= wl
        const clipped = PS.clipPolygonHalfPlane(b.worldVerts, { x: 0, y: wl }, { x: 0, y: -1 });
        if (clipped.length < 3) return;
        subArea = PS.polygonArea(clipped);
        const c = PS.polygonCentroid(clipped);
        cx = c.x;
        cy = c.y;
      }

      if (subArea <= 1e-5) return;
      const frac = clamp(subArea / b.area, 0, 1);
      b.submergedFraction = frac;

      // Archimedes upward buoyancy: F_b = rho_fluid * V_sub * |g|
      const gMag = Math.hypot(this.gravity.x, this.gravity.y);
      const buoyF = fluid.density * subArea * gMag;
      const rx = cx - b.x;
      const ry = cy - b.y;
      // Apply opposite gravity direction
      const ux = gMag > 1e-4 ? -this.gravity.x / gMag : 0;
      const uy = gMag > 1e-4 ? -this.gravity.y / gMag : 1;
      b.fx += ux * buoyF;
      b.fy += uy * buoyF;
      b.torque += rx * (uy * buoyF) - ry * (ux * buoyF);

      // Hydrodynamic drag & angular damping
      const dragC = (2.2 + fluid.viscosity * 6.5) * frac;
      b.fx -= b.vx * dragC * Math.max(0.4, b.radius);
      b.fy -= b.vy * dragC * Math.max(0.4, b.radius);
      b.torque -= b.omega * dragC * b.radius * b.radius * 1.1;

      // Thermal exchange with fluid pool (e.g. lava heats, cryo freezes)
      if (this.settings.thermalEnabled) {
        b.temperature += (fluid.tempK - b.temperature) * 0.015 * frac;
      }

      // Splash particles & audio when hitting water surface fast
      if (Math.abs(b.vy) > 2.2 && b.y > wl - b.radius && b.y < wl + b.radius && Math.random() < 0.35) {
        const s = clamp(Math.abs(b.vy) / 12, 0.2, 1);
        if (this.settings.soundEnabled && PS.audio) PS.audio.splash(s);
        this.spawnFx(
          cx + (Math.random() - 0.5) * b.radius,
          wl + 0.05,
          (Math.random() - 0.5) * 3,
          1.5 + s * 4.5,
          'bubble', 0.07 + Math.random() * 0.06, 0.5 + Math.random() * 0.35, fluid.foamColor
        );
      }

      // Acid corrosion
      if (this.settings.acidEnabled && fluid.corrosive > 0 && b.material !== 'glass' && b.material !== 'gold') {
        b.health -= 0.0025 * frac * fluid.corrosive;
        if (Math.random() < 0.12) {
          this.spawnFx(cx + (Math.random() - 0.5) * b.radius, wl + 0.08, (Math.random() - 0.5), 1.2 + Math.random() * 1.6, 'bubble', 0.06, 0.55, fluid.foamColor);
        }
      }
    }

    // ==================== COLLISION DETECTION ====================
    _detectCollisions() {
      const manifolds = [];
      const bodies = this.bodies;
      const n = bodies.length;

      // World walls / floor / ceiling collisions
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        if (b.isStatic || b.sleeping) continue;
        this._collideBodyWithBounds(b, manifolds);
      }

      // Spatial hash broadphase
      const cellSize = 2.6;
      const grid = new Map();
      const tested = new Set();

      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        const minX = Math.floor(b.aabb.minX / cellSize);
        const maxX = Math.floor(b.aabb.maxX / cellSize);
        const minY = Math.floor(b.aabb.minY / cellSize);
        const maxY = Math.floor(b.aabb.maxY / cellSize);
        // Guard against huge static ramps blowing up cell counts
        if ((maxX - minX + 1) * (maxY - minY + 1) > 80) {
          // Put in a dedicated large-body list by testing against all
          for (let j = 0; j < n; j++) {
            if (i === j) continue;
            const o = bodies[j];
            const key = i < j ? i * 100000 + j : j * 100000 + i;
            if (tested.has(key)) continue;
            tested.add(key);
            if (this._canCollide(b, o)) {
              const m = this._narrowphase(b, o);
              if (m) manifolds.push(m);
            }
          }
          continue;
        }
        for (let gx = minX; gx <= maxX; gx++) {
          for (let gy = minY; gy <= maxY; gy++) {
            const h = gx * 73856093 ^ gy * 19349663;
            let bucket = grid.get(h);
            if (!bucket) {
              bucket = [];
              grid.set(h, bucket);
            }
            for (let k = 0; k < bucket.length; k++) {
              const j = bucket[k];
              const key = i < j ? i * 100000 + j : j * 100000 + i;
              if (tested.has(key)) continue;
              tested.add(key);
              const o = bodies[j];
              if (this._canCollide(b, o)) {
                const m = this._narrowphase(b, o);
                if (m) manifolds.push(m);
              }
            }
            bucket.push(i);
          }
        }
      }

      return manifolds;
    }

    _canCollide(a, b) {
      if (a.isStatic && b.isStatic) return false;
      if (a.sleeping && b.sleeping) return false;
      if (a.collisionGroup !== 0 && a.collisionGroup === b.collisionGroup && a.collisionGroup < 0) return false;
      if ((a.collisionCategory & b.collisionMask) === 0 || (b.collisionCategory & a.collisionMask) === 0) return false;
      if (a.aabb.maxX < b.aabb.minX || a.aabb.minX > b.aabb.maxX || a.aabb.maxY < b.aabb.minY || a.aabb.minY > b.aabb.maxY) return false;
      return true;
    }

    _collideBodyWithBounds(b, manifolds) {
      const staticDummy = {
        id: -1, isStatic: true, x: 0, y: 0, vx: 0, vy: 0, omega: 0,
        invMass: 0, invInertia: 0, staticFriction: 0.72, kineticFriction: 0.56,
        restitution: 0.25, material: 'concrete', sleeping: true, conveyorSpeed: 0,
      };
      const addBound = (nx, ny, distFn, name) => {
        const pts = [];
        if (b.shape === 'circle') {
          const px = b.x - nx * b.radius;
          const py = b.y - ny * b.radius;
          const pen = distFn(px, py);
          if (pen > 0) pts.push({ x: px, y: py, depth: pen });
        } else {
          for (let i = 0; i < b.worldVerts.length; i++) {
            const v = b.worldVerts[i];
            const pen = distFn(v.x, v.y);
            if (pen > 0) pts.push({ x: v.x, y: v.y, depth: pen });
          }
        }
        if (pts.length > 0) {
          pts.sort((p1, p2) => p2.depth - p1.depth);
          const kept = pts.slice(0, 2);
          manifolds.push({
            a: staticDummy,
            b,
            nx,
            ny,
            points: kept.map((p) => ({ x: p.x, y: p.y, depth: p.depth, jn: 0, jt: 0 })),
            key: `wall_${name}_${b.id}`,
          });
        }
      };

      if (this.hasFloor) addBound(0, 1, (x, y) => this.floorY - y, 'floor');
      if (this.hasWalls) {
        addBound(1, 0, (x) => this.wallLeft - x, 'left');
        addBound(-1, 0, (x) => x - this.wallRight, 'right');
      }
      if (this.hasCeiling) addBound(0, -1, (x, y) => y - this.ceilingY, 'ceil');
    }

    _narrowphase(a, b) {
      if (a.shape === 'circle' && b.shape === 'circle') {
        return this._circleCircle(a, b);
      }
      if (a.shape === 'circle' && b.shape === 'poly') {
        return this._circlePoly(a, b, false);
      }
      if (a.shape === 'poly' && b.shape === 'circle') {
        return this._circlePoly(b, a, true);
      }
      return this._polyPoly(a, b);
    }

    _circleCircle(a, b) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rSum = a.radius + b.radius;
      const dSq = dx * dx + dy * dy;
      if (dSq >= rSum * rSum) return null;
      const d = Math.sqrt(dSq);
      const nx = d > EPS ? dx / d : 0;
      const ny = d > EPS ? dy / d : 1;
      const depth = rSum - d;
      return {
        a, b, nx, ny,
        points: [{ x: a.x + nx * a.radius, y: a.y + ny * a.radius, depth, jn: 0, jt: 0 }],
        key: `${a.id}_${b.id}`,
      };
    }

    _circlePoly(circle, poly, flip) {
      const verts = poly.worldVerts;
      const normals = poly.worldNormals;
      // Transform circle center into closest edge / SAT
      let maxSep = -Infinity;
      let faceIdx = 0;
      for (let i = 0; i < verts.length; i++) {
        const sep = (circle.x - verts[i].x) * normals[i].x + (circle.y - verts[i].y) * normals[i].y;
        if (sep > circle.radius) return null;
        if (sep > maxSep) {
          maxSep = sep;
          faceIdx = i;
        }
      }

      const v1 = verts[faceIdx];
      const v2 = verts[(faceIdx + 1) % verts.length];
      let nx, ny, cx, cy, depth;

      if (maxSep < 0) {
        // Circle center is inside polygon
        nx = -normals[faceIdx].x;
        ny = -normals[faceIdx].y;
        depth = circle.radius - maxSep;
        cx = circle.x + nx * circle.radius;
        cy = circle.y + ny * circle.radius;
      } else {
        const closest = PS.closestPointOnSegment(circle, v1, v2);
        const dx = closest.x - circle.x;
        const dy = closest.y - circle.y;
        const dSq = dx * dx + dy * dy;
        if (dSq > circle.radius * circle.radius) return null;
        const d = Math.sqrt(dSq);
        if (d < EPS) {
          nx = -normals[faceIdx].x;
          ny = -normals[faceIdx].y;
          depth = circle.radius;
          cx = closest.x;
          cy = closest.y;
        } else {
          nx = dx / d;
          ny = dy / d;
          depth = circle.radius - d;
          cx = closest.x;
          cy = closest.y;
        }
      }

      if (flip) {
        return {
          a: poly, b: circle, nx: -nx, ny: -ny,
          points: [{ x: cx, y: cy, depth, jn: 0, jt: 0 }],
          key: `${poly.id}_${circle.id}`,
        };
      }
      return {
        a: circle, b: poly, nx, ny,
        points: [{ x: cx, y: cy, depth, jn: 0, jt: 0 }],
        key: `${circle.id}_${poly.id}`,
      };
    }

    _findAxisOfLeastPenetration(polyA, polyB) {
      let bestDist = -Infinity;
      let bestIdx = 0;
      const va = polyA.worldVerts;
      const na = polyA.worldNormals;
      const vb = polyB.worldVerts;
      for (let i = 0; i < va.length; i++) {
        const n = na[i];
        const v0 = va[i];
        // Support point of B in direction -n
        let minProj = Infinity;
        for (let j = 0; j < vb.length; j++) {
          const p = (vb[j].x - v0.x) * n.x + (vb[j].y - v0.y) * n.y;
          if (p < minProj) minProj = p;
        }
        if (minProj > 0) return { dist: minProj, idx: i }; // separated
        if (minProj > bestDist) {
          bestDist = minProj;
          bestIdx = i;
        }
      }
      return { dist: bestDist, idx: bestIdx };
    }

    _polyPoly(a, b) {
      const sepA = this._findAxisOfLeastPenetration(a, b);
      if (sepA.dist > 0) return null;
      const sepB = this._findAxisOfLeastPenetration(b, a);
      if (sepB.dist > 0) return null;

      let refPoly, incPoly, refIdx, flip;
      const bias = 0.005;
      if (sepA.dist >= sepB.dist - bias) {
        refPoly = a;
        incPoly = b;
        refIdx = sepA.idx;
        flip = false;
      } else {
        refPoly = b;
        incPoly = a;
        refIdx = sepB.idx;
        flip = true;
      }

      const refV1 = refPoly.worldVerts[refIdx];
      const refV2 = refPoly.worldVerts[(refIdx + 1) % refPoly.worldVerts.length];
      const refN = refPoly.worldNormals[refIdx];

      // Find incident edge on incPoly (most anti-parallel normal)
      let minDot = Infinity;
      let incIdx = 0;
      const incNormals = incPoly.worldNormals;
      for (let i = 0; i < incNormals.length; i++) {
        const d = incNormals[i].x * refN.x + incNormals[i].y * refN.y;
        if (d < minDot) {
          minDot = d;
          incIdx = i;
        }
      }
      let cp = [
        incPoly.worldVerts[incIdx],
        incPoly.worldVerts[(incIdx + 1) % incPoly.worldVerts.length],
      ];

      // Clip incident edge against side planes of reference edge
      const side = Vec2.norm(Vec2.sub(refV2, refV1));
      const clipEdge = (pts, p0, n) => {
        const out = [];
        const d0 = (pts[0].x - p0.x) * n.x + (pts[0].y - p0.y) * n.y;
        const d1 = (pts[1].x - p0.x) * n.x + (pts[1].y - p0.y) * n.y;
        if (d0 >= 0) out.push(pts[0]);
        if (d1 >= 0) out.push(pts[1]);
        if (d0 * d1 < 0) {
          const t = d0 / (d0 - d1);
          out.push({ x: pts[0].x + (pts[1].x - pts[0].x) * t, y: pts[0].y + (pts[1].y - pts[0].y) * t });
        }
        return out;
      };

      cp = clipEdge(cp, refV1, side);
      if (cp.length < 2) return null;
      cp = clipEdge(cp, refV2, { x: -side.x, y: -side.y });
      if (cp.length < 2) return null;

      const points = [];
      for (let i = 0; i < cp.length; i++) {
        const sep = (cp[i].x - refV1.x) * refN.x + (cp[i].y - refV1.y) * refN.y;
        if (sep <= 0.002) {
          points.push({ x: cp[i].x, y: cp[i].y, depth: -sep, jn: 0, jt: 0 });
        }
      }
      if (points.length === 0) return null;

      const nx = flip ? -refN.x : refN.x;
      const ny = flip ? -refN.y : refN.y;
      return { a, b, nx, ny, points, key: `${a.id}_${b.id}` };
    }

    // ==================== SEQUENTIAL IMPULSE SOLVER ====================
    _solveContactVelocities(manifolds, firstIter) {
      const cache = this.contactCache;

      for (let mIdx = 0; mIdx < manifolds.length; mIdx++) {
        const m = manifolds[mIdx];
        const a = m.a;
        const b = m.b;
        const nx = m.nx;
        const ny = m.ny;
        const tx = -ny;
        const ty = nx;
        const muS = Math.sqrt(a.staticFriction * b.staticFriction);
        const muK = Math.sqrt(a.kineticFriction * b.kineticFriction);
        const eBase = Math.max(a.restitution, b.restitution);
        const conveyor = (a.conveyorSpeed || 0) - (b.conveyorSpeed || 0);

        for (let i = 0; i < m.points.length; i++) {
          const p = m.points[i];
          const rax = p.x - a.x;
          const ray = p.y - a.y;
          const rbx = p.x - b.x;
          const rby = p.y - b.y;

          // Warm start on first iteration
          if (firstIter && cache.has(m.key)) {
            const prev = cache.get(m.key);
            if (prev && prev[i]) {
              const jn = prev[i].jn * 0.72;
              const jt = prev[i].jt * 0.72;
              p.jn = jn;
              p.jt = jt;
              const px = nx * jn + tx * jt;
              const py = ny * jn + ty * jt;
              if (!a.isStatic) {
                a.vx -= px * a.invMass;
                a.vy -= py * a.invMass;
                a.omega -= (rax * py - ray * px) * a.invInertia;
              }
              if (!b.isStatic) {
                b.vx += px * b.invMass;
                b.vy += py * b.invMass;
                b.omega += (rbx * py - rby * px) * b.invInertia;
              }
            }
          }

          // Relative velocity at contact point
          const rvx = (b.vx - b.omega * rby) - (a.vx - a.omega * ray);
          const rvy = (b.vy + b.omega * rbx) - (a.vy + a.omega * rax);
          const velAlongN = rvx * nx + rvy * ny;

          // Wake sleeping body on significant impact
          if (Math.abs(velAlongN) > 0.65) {
            if (!a.isStatic) { a.sleeping = false; a.sleepTimer = 0; }
            if (!b.isStatic) { b.sleeping = false; b.sleepTimer = 0; }
          }

          const raCrossN = rax * ny - ray * nx;
          const rbCrossN = rbx * ny - rby * nx;
          const invMassN = a.invMass + b.invMass + raCrossN * raCrossN * a.invInertia + rbCrossN * rbCrossN * b.invInertia;
          if (invMassN <= EPS) continue;

          // Restitution threshold to prevent resting jitter
          const e = -velAlongN > 1.25 ? eBase : 0;
          let jn = (-(1 + e) * velAlongN) / invMassN;
          const oldJn = p.jn;
          p.jn = Math.max(oldJn + jn, 0);
          jn = p.jn - oldJn;

          const impX = nx * jn;
          const impY = ny * jn;
          if (!a.isStatic) {
            a.vx -= impX * a.invMass;
            a.vy -= impY * a.invMass;
            a.omega -= (rax * impY - ray * impX) * a.invInertia;
          }
          if (!b.isStatic) {
            b.vx += impX * b.invMass;
            b.vy += impY * b.invMass;
            b.omega += (rbx * impY - rby * impX) * b.invInertia;
          }

          // Impact telemetry, audio, sparks, fracture (first iteration only)
          if (firstIter && -velAlongN > 1.6) {
            const effMass = 1 / invMassN;
            const impactMag = Math.abs(velAlongN) * effMass;
            if (impactMag > this.peakImpact) this.peakImpact = impactMag;
            if (!a.isStatic) a.lastImpactForce = Math.max(a.lastImpactForce, impactMag);
            if (!b.isStatic) b.lastImpactForce = Math.max(b.lastImpactForce, impactMag);

            // Audio synthesis + funny deep-voice human reactions & bonk
            if (this.settings.soundEnabled && PS.audio && -velAlongN > 2.0) {
              const matA = PS.MATERIALS[a.material] || PS.MATERIALS.steel;
              const matB = PS.MATERIALS[b.material] || PS.MATERIALS.steel;
              const norm = clamp(impactMag / 45, 0.08, 1.0);
              const isHumanHit = (a.subType === 'ragdoll' && !b.isStatic && b.collisionGroup !== a.collisionGroup) ||
                                 (b.subType === 'ragdoll' && a.collisionGroup !== b.collisionGroup);
              if (isHumanHit && -velAlongN > 2.6) {
                const humanBody = b.subType === 'ragdoll' ? b : a;
                const sev = clamp((-velAlongN - 2.0) / 11.0, 0.25, 1.0);
                if (humanBody.name && humanBody.name.includes('Head') && -velAlongN > 4.2) {
                  PS.audio.bonk(sev);
                  PS.audio.humanHurt(sev, 'oof');
                } else if (-velAlongN > 8.5) {
                  PS.audio.humanHurt(sev, 'ah_long');
                } else {
                  PS.audio.humanHurt(sev);
                }
              } else if (eBase > 0.8 && -velAlongN > 5.5 && (a.material === 'rubber' || b.material === 'rubber')) {
                PS.audio.boing(norm);
              } else {
                PS.audio.impact(b.isStatic ? matA.acoustic : matB.acoustic, norm, b.mass || a.mass || 1);
              }
            }

            // Sparks for high-speed metallic impacts
            if (-velAlongN > 6.5 && ((a.material === 'steel' || a.material === 'tungsten') || (b.material === 'steel' || b.material === 'tungsten'))) {
              for (let s = 0; s < 3; s++) {
                this.spawnFx(
                  p.x, p.y,
                  tx * (Math.random() - 0.5) * 6 + nx * (Math.random() - 0.5) * 4,
                  ty * (Math.random() - 0.5) * 6 + ny * (Math.random() - 0.5) * 4,
                  'spark', 0.05, 0.25 + Math.random() * 0.2
                );
              }
            }

            // Fracture check
            if (this.settings.fractureEnabled) {
              [a, b].forEach((body) => {
                if (!body.isStatic && body.depth < 2 && body.area > 0.09) {
                  const mat = PS.MATERIALS[body.material];
                  if (mat && mat.fracturable && impactMag > mat.toughness) {
                    body._pendingShatter = { x: p.x, y: p.y, force: impactMag };
                  } else if (mat && mat.fracturable && impactMag > mat.toughness * 0.45) {
                    body.damage = Math.min(1, body.damage + (impactMag / mat.toughness) * 0.35);
                    if (body.damage >= 1) body._pendingShatter = { x: p.x, y: p.y, force: impactMag };
                  }
                }
              });
            }

            // Impact detonation for sensitive explosives
            if (impactMag > 45) {
              if (!a.isStatic && a.isExplosive && a.fuseTimer < 0) a.fuseTimer = 0.04;
              if (!b.isStatic && b.isExplosive && b.fuseTimer < 0) b.fuseTimer = 0.04;
            }
          }

          // Coulomb Friction (static vs kinetic cone clamping)
          const rvx2 = (b.vx - b.omega * rby) - (a.vx - a.omega * ray);
          const rvy2 = (b.vy + b.omega * rbx) - (a.vy + a.omega * rax);
          const vt = (rvx2 * tx + rvy2 * ty) + conveyor;

          const raCrossT = rax * ty - ray * tx;
          const rbCrossT = rbx * ty - rby * tx;
          const invMassT = a.invMass + b.invMass + raCrossT * raCrossT * a.invInertia + rbCrossT * rbCrossT * b.invInertia;
          if (invMassT <= EPS) continue;

          let jt = -vt / invMassT;
          const oldJt = p.jt;
          const maxStatic = p.jn * muS;
          const maxKinetic = p.jn * muK;
          if (Math.abs(oldJt + jt) <= maxStatic) {
            p.jt = oldJt + jt;
          } else {
            p.jt = clamp(oldJt + jt, -maxKinetic, maxKinetic);
          }
          jt = p.jt - oldJt;

          const fImpX = tx * jt;
          const fImpY = ty * jt;
          if (!a.isStatic) {
            a.vx -= fImpX * a.invMass;
            a.vy -= fImpY * a.invMass;
            a.omega -= (rax * fImpY - ray * fImpX) * a.invInertia;
          }
          if (!b.isStatic) {
            b.vx += fImpX * b.invMass;
            b.vy += fImpY * b.invMass;
            b.omega += (rbx * fImpY - rby * fImpX) * b.invInertia;
          }

          // Rolling resistance for circles
          if (!b.isStatic && b.shape === 'circle' && b.rollingResistance > 0 && Math.abs(b.omega) > 0.01) {
            b.omega -= Math.sign(b.omega) * Math.min(Math.abs(b.omega), p.jn * b.rollingResistance * b.invInertia * 0.45);
          }
          if (!a.isStatic && a.shape === 'circle' && a.rollingResistance > 0 && Math.abs(a.omega) > 0.01) {
            a.omega -= Math.sign(a.omega) * Math.min(Math.abs(a.omega), p.jn * a.rollingResistance * a.invInertia * 0.45);
          }
        }
      }

      // Store cache for warm-starting next substep
      cache.clear();
      for (let i = 0; i < manifolds.length; i++) {
        const m = manifolds[i];
        cache.set(m.key, m.points.map((p) => ({ jn: p.jn, jt: p.jt })));
      }
    }

    _solveContactPositions(manifolds) {
      const slop = 0.008;
      const percent = 0.42;
      for (let i = 0; i < manifolds.length; i++) {
        const m = manifolds[i];
        const a = m.a;
        const b = m.b;
        const invSum = a.invMass + b.invMass;
        if (invSum <= EPS) continue;
        let maxDepth = 0;
        for (let k = 0; k < m.points.length; k++) {
          if (m.points[k].depth > maxDepth) maxDepth = m.points[k].depth;
        }
        const corr = (Math.max(maxDepth - slop, 0) / invSum) * percent;
        const cx = m.nx * corr;
        const cy = m.ny * corr;
        if (!a.isStatic) {
          a.x -= cx * a.invMass;
          a.y -= cy * a.invMass;
          this.updateBodyTransform(a);
        }
        if (!b.isStatic) {
          b.x += cx * b.invMass;
          b.y += cy * b.invMass;
          this.updateBodyTransform(b);
        }
      }
    }

    // ==================== JOINT / CONSTRAINT SOLVER ====================
    _solveJoints(dt, firstIter) {
      const toRemove = [];
      for (let i = 0; i < this.joints.length; i++) {
        const j = this.joints[i];
        const a = j.bodyA ? this.getBodyById(j.bodyA) : null;
        const b = j.bodyB ? this.getBodyById(j.bodyB) : null;
        if (!a && !b) {
          toRemove.push(j.id);
          continue;
        }

        const invMassA = a && !a.isStatic ? a.invMass : 0;
        const invMassB = b && !b.isStatic ? b.invMass : 0;
        const invInA = a && !a.isStatic ? a.invInertia : 0;
        const invInB = b && !b.isStatic ? b.invInertia : 0;

        const wa = a ? this.localToWorld(a, j.localA) : j.localA;
        const wb = b ? this.localToWorld(b, j.localB) : j.localB;
        const ra = a ? { x: wa.x - a.x, y: wa.y - a.y } : { x: 0, y: 0 };
        const rb = b ? { x: wb.x - b.x, y: wb.y - b.y } : { x: 0, y: 0 };

        const dx = wb.x - wa.x;
        const dy = wb.y - wa.y;
        const dist = Math.hypot(dx, dy);
        const nx = dist > EPS ? dx / dist : 0;
        const ny = dist > EPS ? dy / dist : 1;

        const va = a ? { x: a.vx - a.omega * ra.y, y: a.vy + a.omega * ra.x } : { x: 0, y: 0 };
        const vb = b ? { x: b.vx - b.omega * rb.y, y: b.vy + b.omega * rb.x } : { x: 0, y: 0 };
        const rvx = vb.x - va.x;
        const rvy = vb.y - va.y;

        if (j.type === 'spring' || j.type === 'elastic') {
          if (j.type === 'elastic' && dist <= j.length) {
            j.stress = 0;
            j.forceMag = 0;
            continue;
          }
          if (firstIter) {
            const stretch = dist - j.length;
            const relV = rvx * nx + rvy * ny;
            const f = stretch * j.stiffness + relV * j.damping;
            j.forceMag = Math.abs(f);
            j.stress = j.breakForce > 0 ? clamp(j.forceMag / j.breakForce, 0, 1) : clamp(Math.abs(stretch) / Math.max(0.5, j.length), 0, 1);
            if (j.breakForce > 0 && j.forceMag > j.breakForce) {
              toRemove.push(j.id);
              continue;
            }
            const fx = nx * f * dt;
            const fy = ny * f * dt;
            if (a && !a.isStatic) {
              a.sleeping = false;
              a.vx += fx * invMassA;
              a.vy += fy * invMassA;
              a.omega += (ra.x * fy - ra.y * fx) * invInA;
            }
            if (b && !b.isStatic) {
              b.sleeping = false;
              b.vx -= fx * invMassB;
              b.vy -= fy * invMassB;
              b.omega -= (rb.x * fy - rb.y * fx) * invInB;
            }
          }
        } else if (j.type === 'distance' || j.type === 'rope') {
          const C = dist - j.length;
          if (j.type === 'rope' && C <= 0) {
            j.stress = 0;
            continue;
          }
          const raCrossN = ra.x * ny - ra.y * nx;
          const rbCrossN = rb.x * ny - rb.y * nx;
          const K = invMassA + invMassB + raCrossN * raCrossN * invInA + rbCrossN * rbCrossN * invInB;
          if (K <= EPS) continue;
          const bias = (C * 0.25) / dt;
          const velN = rvx * nx + rvy * ny;
          let lambda = -(velN + bias) / K;
          if (j.type === 'rope' && lambda > 0) lambda = 0;
          j.forceMag = Math.abs(lambda) / dt;
          j.stress = j.breakForce > 0 ? clamp(j.forceMag / j.breakForce, 0, 1) : clamp(Math.abs(C) * 4, 0, 0.85);
          if (j.breakForce > 0 && j.forceMag > j.breakForce) {
            toRemove.push(j.id);
            continue;
          }
          const px = nx * lambda;
          const py = ny * lambda;
          if (a && !a.isStatic) {
            a.vx -= px * invMassA; a.vy -= py * invMassA;
            a.omega -= (ra.x * py - ra.y * px) * invInA;
          }
          if (b && !b.isStatic) {
            b.vx += px * invMassB; b.vy += py * invMassB;
            b.omega += (rb.x * py - rb.y * px) * invInB;
          }
        } else if (j.type === 'revolute' || j.type === 'weld') {
          // Point-to-point 2D constraint
          const ra2 = ra.x * ra.x + ra.y * ra.y;
          const rb2 = rb.x * rb.x + rb.y * rb.y;
          const k00 = invMassA + invMassB + ra.y * ra.y * invInA + rb.y * rb.y * invInB;
          const k01 = -ra.x * ra.y * invInA - rb.x * rb.y * invInB;
          const k11 = invMassA + invMassB + ra.x * ra.x * invInA + rb.x * rb.x * invInB;
          const det = k00 * k11 - k01 * k01;
          if (Math.abs(det) > EPS) {
            const bx = (dx * 0.35) / dt;
            const by = (dy * 0.35) / dt;
            const ex = rvx + bx;
            const ey = rvy + by;
            const invDet = 1 / det;
            const px = -(k11 * ex - k01 * ey) * invDet;
            const py = -(-k01 * ex + k00 * ey) * invDet;
            j.forceMag = Math.hypot(px, py) / dt;
            j.stress = j.breakForce > 0 ? clamp(j.forceMag / j.breakForce, 0, 1) : clamp(dist * 3, 0, 0.75);
            if (j.breakForce > 0 && j.forceMag > j.breakForce) {
              toRemove.push(j.id);
              continue;
            }
            if (a && !a.isStatic) {
              a.vx -= px * invMassA; a.vy -= py * invMassA;
              a.omega -= (ra.x * py - ra.y * px) * invInA;
            }
            if (b && !b.isStatic) {
              b.vx += px * invMassB; b.vy += py * invMassB;
              b.omega += (rb.x * py - rb.y * px) * invInB;
            }
          }

          // Angular constraint for weld
          if (j.type === 'weld' && invInA + invInB > EPS) {
            const relAng = (b ? b.angle : 0) - (a ? a.angle : 0) - j.refAngle;
            const relW = (b ? b.omega : 0) - (a ? a.omega : 0);
            const lambda = -(relW + (relAng * 0.32) / dt) / (invInA + invInB);
            if (a && !a.isStatic) a.omega -= lambda * invInA;
            if (b && !b.isStatic) b.omega += lambda * invInB;
          }

          // Motor for revolute joint
          if (j.type === 'revolute' && j.motorEnabled && invInA + invInB > EPS) {
            const relW = (b ? b.omega : 0) - (a ? a.omega : 0);
            let impulse = (j.motorSpeed - relW) / (invInA + invInB);
            const maxImp = j.motorTorque * dt;
            impulse = clamp(impulse, -maxImp, maxImp);
            if (a && !a.isStatic) { a.sleeping = false; a.omega -= impulse * invInA; }
            if (b && !b.isStatic) { b.sleeping = false; b.omega += impulse * invInB; }
          }

          // Angle limits for revolute joint
          if (j.type === 'revolute' && j.limitEnabled && invInA + invInB > EPS) {
            let relAng = (b ? b.angle : 0) - (a ? a.angle : 0) - j.refAngle;
            if (relAng < j.minAngle || relAng > j.maxAngle) {
              const target = relAng < j.minAngle ? j.minAngle : j.maxAngle;
              const err = relAng - target;
              const relW = (b ? b.omega : 0) - (a ? a.omega : 0);
              const lambda = -(relW + (err * 0.25) / dt) / (invInA + invInB);
              if (a && !a.isStatic) a.omega -= lambda * invInA;
              if (b && !b.isStatic) b.omega += lambda * invInB;
            }
          }
          // Subtle angular damping on joints
          if (j.type === 'revolute' && j.damping > 0 && invInA + invInB > EPS) {
            const relW = (b ? b.omega : 0) - (a ? a.omega : 0);
            const damp = -relW * Math.min(0.25, j.damping * dt * 0.15) / (invInA + invInB);
            if (a && !a.isStatic) a.omega -= damp * invInA;
            if (b && !b.isStatic) b.omega += damp * invInB;
          }
          void ra2; void rb2;
        } else if (j.type === 'wheel' || j.type === 'slider') {
          // Prismatic axis in world coordinates (relative to bodyA)
          const cA = a ? Math.cos(a.angle) : 1;
          const sA = a ? Math.sin(a.angle) : 0;
          const ax = j.axis.x * cA - j.axis.y * sA;
          const ay = j.axis.x * sA + j.axis.y * cA;
          const pxN = -ay; // perpendicular constraint axis
          const pyN = ax;

          // Keep bodyB aligned along the sliding line
          const perpErr = dx * pxN + dy * pyN;
          const perpV = rvx * pxN + rvy * pyN;
          const raCrossP = ra.x * pyN - ra.y * pxN;
          const rbCrossP = rb.x * pyN - rb.y * pxN;
          const Kp = invMassA + invMassB + raCrossP * raCrossP * invInA + rbCrossP * rbCrossP * invInB;
          if (Kp > EPS) {
            const lambda = -(perpV + (perpErr * 0.35) / dt) / Kp;
            const ix = pxN * lambda;
            const iy = pyN * lambda;
            if (a && !a.isStatic) { a.vx -= ix * invMassA; a.vy -= iy * invMassA; a.omega -= (ra.x * iy - ra.y * ix) * invInA; }
            if (b && !b.isStatic) { b.vx += ix * invMassB; b.vy += iy * invMassB; b.omega += (rb.x * iy - rb.y * ix) * invInB; }
          }

          // Suspension spring along axis for wheels
          const along = dx * ax + dy * ay;
          const alongV = rvx * ax + rvy * ay;
          if (j.type === 'wheel' && firstIter) {
            const stretch = along - j.length;
            const f = stretch * j.stiffness + alongV * j.damping;
            j.stress = clamp(Math.abs(stretch) / Math.max(0.25, j.length), 0, 1);
            const fx = ax * f * dt;
            const fy = ay * f * dt;
            if (a && !a.isStatic) { a.vx += fx * invMassA; a.vy += fy * invMassA; a.omega += (ra.x * fy - ra.y * fx) * invInA; }
            if (b && !b.isStatic) { b.vx -= fx * invMassB; b.vy -= fy * invMassB; b.omega -= (rb.x * fy - rb.y * fx) * invInB; }
          }

          // Linear limits
          if (along < j.minTrans || along > j.maxTrans) {
            const err = along < j.minTrans ? along - j.minTrans : along - j.maxTrans;
            const K = invMassA + invMassB;
            if (K > EPS) {
              const lambda = -(alongV + (err * 0.3) / dt) / K;
              if (a && !a.isStatic) { a.vx -= ax * lambda * invMassA; a.vy -= ay * lambda * invMassA; }
              if (b && !b.isStatic) { b.vx += ax * lambda * invMassB; b.vy += ay * lambda * invMassB; }
            }
          }
          if (j.type === 'slider' && invInA + invInB > EPS) {
            const relAng = (b ? b.angle : 0) - (a ? a.angle : 0) - j.refAngle;
            const relW = (b ? b.omega : 0) - (a ? a.omega : 0);
            const lam = -(relW + (relAng * 0.25) / dt) / (invInA + invInB);
            if (a && !a.isStatic) a.omega -= lam * invInA;
            if (b && !b.isStatic) b.omega += lam * invInB;
          }
        } else if (j.type === 'gear' && a && b) {
          // Couples omegaA + ratio * omegaB = 0
          const r = j.gearRatio;
          const Cdot = a.omega + r * b.omega;
          const K = invInA + r * r * invInB;
          if (K > EPS) {
            const lambda = -Cdot / K;
            if (!a.isStatic) a.omega += lambda * invInA;
            if (!b.isStatic) b.omega += lambda * r * invInB;
          }
        } else if (j.type === 'pulley' && a && b && j.pulleyAnchorA && j.pulleyAnchorB) {
          const ua = Vec2.sub(wa, j.pulleyAnchorA);
          const ub = Vec2.sub(wb, j.pulleyAnchorB);
          const la = Vec2.len(ua);
          const lb = Vec2.len(ub);
          const C = la + lb - j.length;
          if (C > 0 && la > EPS && lb > EPS) {
            const na = Vec2.scale(ua, 1 / la);
            const nb = Vec2.scale(ub, 1 / lb);
            const Cdot = (va.x * na.x + va.y * na.y) + (vb.x * nb.x + vb.y * nb.y);
            const K = invMassA + invMassB;
            if (K > EPS) {
              const lambda = -(Cdot + (C * 0.2) / dt) / K;
              if (!a.isStatic) { a.vx += na.x * lambda * invMassA; a.vy += na.y * lambda * invMassA; }
              if (!b.isStatic) { b.vx += nb.x * lambda * invMassB; b.vy += nb.y * lambda * invMassB; }
            }
          }
        }
      }

      if (toRemove.length > 0) {
        this.joints = this.joints.filter((j) => !toRemove.includes(j.id));
        if (this.settings.soundEnabled && PS.audio) PS.audio.impact('metal', 0.45, 2);
      }
    }

    // ==================== THERMODYNAMICS & FIRE ====================
    _updateThermodynamics(dt, manifolds) {
      const amb = this.ambientTemp;
      const bodies = this.bodies;
      const toRemove = [];
      const toExplode = [];

      // Contact conduction (Fourier's law)
      for (let i = 0; i < manifolds.length; i++) {
        const m = manifolds[i];
        if (m.a.isStatic && m.b.isStatic) continue;
        if (m.a.id === -1) continue;
        const ma = PS.MATERIALS[m.a.material];
        const mb = PS.MATERIALS[m.b.material];
        const k = Math.min(ma ? ma.thermalCond : 1, mb ? mb.thermalCond : 1) * 0.008;
        const diff = m.a.temperature - m.b.temperature;
        const q = diff * clamp(k, 0.002, 0.35) * dt * 8;
        if (!m.a.isStatic) m.a.temperature -= q;
        if (!m.b.isStatic) m.b.temperature += q;
        if (this.settings.fireEnabled) {
          if (m.a.burning && mb && mb.flammable && m.b.temperature > mb.ignitionTemp * 0.85) m.b.burning = true;
          if (m.b.burning && ma && ma.flammable && m.a.temperature > ma.ignitionTemp * 0.85) m.a.burning = true;
        }
      }

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const mat = PS.MATERIALS[b.material];
        if (!mat) continue;

        // Ambient convection
        b.temperature += (amb - b.temperature) * 0.08 * dt;
        b.temperature = clamp(b.temperature, 20, 4500);
        if (b.temperature > this.peakTemp) this.peakTemp = b.temperature;

        // Auto-ignition
        if (this.settings.fireEnabled && mat.flammable && b.temperature >= mat.ignitionTemp && !b.burning) {
          b.burning = true;
        }

        // Explosive cook-off
        if (b.isExplosive && b.temperature >= 460 && b.fuseTimer < 0) {
          b.fuseTimer = 0.25;
        }

        // Active fire simulation
        if (b.burning && this.settings.fireEnabled) {
          b.temperature = Math.min(1150, b.temperature + 120 * dt);
          b.burnFuel -= dt * 0.4;
          if (Math.random() < 0.32) {
            this.spawnFx(
              b.x + (Math.random() - 0.5) * b.radius,
              b.y + (Math.random() - 0.5) * b.radius * 0.6,
              (Math.random() - 0.5) * 1.4 + this.wind.x * 0.35,
              1.6 + Math.random() * 2.8,
              Math.random() < 0.72 ? 'fire' : 'smoke',
              0.16 + Math.random() * 0.16,
              0.45 + Math.random() * 0.45
            );
          }
          if (b.burnFuel <= 0) {
            b.burning = false;
            if (b.material === 'balsa' || b.material === 'styrofoam') {
              toRemove.push(b.id);
            }
          }
        }

        // Ice melting into water droplets
        if (b.material === 'ice' && b.temperature > mat.meltTemp + 8 && !b.isStatic) {
          b.health -= 0.05 * dt;
          if (Math.random() < 0.2) {
            this.spawnFluidCluster(b.x + (Math.random() - 0.5) * b.radius, b.y - b.radius * 0.3, 1, 0.1, 'water', 0, -0.5);
          }
          if (b.health <= 0.15) toRemove.push(b.id);
        }

        // Acid dissolved removal
        if (b.health <= 0) {
          toRemove.push(b.id);
        }
      }

      toRemove.forEach((id) => this.removeBody(id));
      toExplode.forEach((b) => this.triggerExplosion(b.x, b.y, b.blastPower));
    }

    // ==================== SPH FLUID SIMULATION ====================
    _updateFluid(dt) {
      const pts = this.fluidParticles;
      const n = pts.length;
      const h = 0.52;
      const hSq = h * h;
      const cell = h;
      const grid = new Map();

      // Build spatial hash
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        const cx = Math.floor(p.x / cell);
        const cy = Math.floor(p.y / cell);
        const k = cx * 73856093 ^ cy * 19349663;
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(i);
      }

      // Compute density & pressure
      for (let i = 0; i < n; i++) {
        const pi = pts[i];
        const ft = PS.FLUID_TYPES[pi.type] || PS.FLUID_TYPES.water;
        const cx = Math.floor(pi.x / cell);
        const cy = Math.floor(pi.y / cell);
        let rho = 0;
        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const arr = grid.get((cx + ox) * 73856093 ^ (cy + oy) * 19349663);
            if (!arr) continue;
            for (let m = 0; m < arr.length; m++) {
              const pj = pts[arr[m]];
              const dx = pj.x - pi.x;
              const dy = pj.y - pi.y;
              const r2 = dx * dx + dy * dy;
              if (r2 < hSq) {
                const q = 1 - Math.sqrt(r2) / h;
                rho += q * q;
              }
            }
          }
        }
        pi.density = Math.max(0.25, rho);
        pi.pressure = ft.stiffness * (pi.density - ft.restDensity);
      }

      // Compute forces & integrate
      const gx = this.gravity.x;
      const gy = this.gravity.y;
      for (let i = 0; i < n; i++) {
        const pi = pts[i];
        const ft = PS.FLUID_TYPES[pi.type] || PS.FLUID_TYPES.water;
        const cx = Math.floor(pi.x / cell);
        const cy = Math.floor(pi.y / cell);
        let fx = gx;
        let fy = gy;

        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const arr = grid.get((cx + ox) * 73856093 ^ (cy + oy) * 19349663);
            if (!arr) continue;
            for (let m = 0; m < arr.length; m++) {
              const j = arr[m];
              if (j === i) continue;
              const pj = pts[j];
              const dx = pj.x - pi.x;
              const dy = pj.y - pi.y;
              const r2 = dx * dx + dy * dy;
              if (r2 < hSq && r2 > 1e-6) {
                const r = Math.sqrt(r2);
                const q = 1 - r / h;
                const nx = dx / r;
                const ny = dy / r;
                const press = 0.5 * (pi.pressure + pj.pressure) * q;
                const coh = ft.surfaceTension * (q - 0.55);
                fx -= nx * (press - coh * 1.4);
                fy -= ny * (press - coh * 1.4);
                // Viscosity
                const visc = ft.viscosity * q * 5.0;
                fx += (pj.vx - pi.vx) * visc;
                fy += (pj.vy - pi.vy) * visc;
              }
            }
          }
        }

        // Force zones also affect fluids
        for (const z of this.forceZones) {
          if (!z.enabled) continue;
          const dx = pi.x - z.x;
          const dy = pi.y - z.y;
          const d = Math.hypot(dx, dy);
          if (d < z.radius && d > 1e-3) {
            const f = 1 - d / z.radius;
            if (z.type === 'fan') { fx += Math.cos(z.angle) * z.strength * f; fy += Math.sin(z.angle) * z.strength * f; }
            else if (z.type === 'vortex') { fx += (-dy / d * z.strength - dx / d * z.strength * 0.3) * f; fy += (dx / d * z.strength - dy / d * z.strength * 0.3) * f; }
            else if (z.type === 'gravity') { fx -= (dx / d) * z.strength * f; fy -= (dy / d) * z.strength * f; }
            else if (z.type === 'repulsor') { fx += (dx / d) * z.strength * f; fy += (dy / d) * z.strength * f; }
          }
        }

        pi.vx += fx * dt;
        pi.vy += fy * dt;
        pi.vx *= 0.996;
        pi.vy *= 0.996;
        const spd = Math.hypot(pi.vx, pi.vy);
        if (spd > 28) { pi.vx *= 28 / spd; pi.vy *= 28 / spd; }
        pi.x += pi.vx * dt;
        pi.y += pi.vy * dt;

        // Bounds
        if (this.hasFloor && pi.y < this.floorY + 0.1) { pi.y = this.floorY + 0.1; pi.vy = Math.abs(pi.vy) * 0.12; pi.vx *= 0.96; }
        if (this.hasWalls) {
          if (pi.x < this.wallLeft + 0.1) { pi.x = this.wallLeft + 0.1; pi.vx = Math.abs(pi.vx) * 0.18; }
          if (pi.x > this.wallRight - 0.1) { pi.x = this.wallRight - 0.1; pi.vx = -Math.abs(pi.vx) * 0.18; }
        }

        // Rigid body two-way coupling
        if (this.settings.fluidCoupling) {
          for (let bIdx = 0; bIdx < this.bodies.length; bIdx++) {
            const b = this.bodies[bIdx];
            if (pi.x < b.aabb.minX - 0.12 || pi.x > b.aabb.maxX + 0.12 || pi.y < b.aabb.minY - 0.12 || pi.y > b.aabb.maxY + 0.12) continue;
            if (b.shape === 'circle') {
              const dx = pi.x - b.x;
              const dy = pi.y - b.y;
              const d = Math.hypot(dx, dy);
              const rLim = b.radius + 0.11;
              if (d < rLim && d > 1e-4) {
                const nx = dx / d;
                const ny = dy / d;
                pi.x = b.x + nx * rLim;
                pi.y = b.y + ny * rLim;
                const relVn = (pi.vx - b.vx) * nx + (pi.vy - b.vy) * ny;
                if (relVn < 0) {
                  pi.vx -= nx * relVn * 1.15;
                  pi.vy -= ny * relVn * 1.15;
                  if (!b.isStatic) {
                    b.sleeping = false;
                    const imp = -relVn * ft.density * 0.04;
                    b.vx -= nx * imp * b.invMass;
                    b.vy -= ny * imp * b.invMass;
                  }
                }
              }
            } else if (PS.pointInPolygon(pi, b.worldVerts)) {
              // Push out along nearest edge
              let bestD = Infinity, bnx = 0, bny = 1, bp = pi;
              for (let e = 0; e < b.worldVerts.length; e++) {
                const v1 = b.worldVerts[e];
                const v2 = b.worldVerts[(e + 1) % b.worldVerts.length];
                const cp = PS.closestPointOnSegment(pi, v1, v2);
                const d = Vec2.dist(pi, cp);
                if (d < bestD) { bestD = d; bp = cp; bnx = b.worldNormals[e].x; bny = b.worldNormals[e].y; }
              }
              pi.x = bp.x + bnx * 0.08;
              pi.y = bp.y + bny * 0.08;
              const relVn = (pi.vx - b.vx) * bnx + (pi.vy - b.vy) * bny;
              if (relVn < 0) {
                pi.vx -= bnx * relVn * 1.1;
                pi.vy -= bny * relVn * 1.1;
                if (!b.isStatic) {
                  b.sleeping = false;
                  const imp = -relVn * ft.density * 0.045;
                  b.vx -= bnx * imp * b.invMass;
                  b.vy -= bny * imp * b.invMass;
                }
              }
            }
          }
        }
      }
    }

    // ==================== XPBD SOFT BODIES ====================
    _updateSoftBodies(dt) {
      const gx = this.gravity.x;
      const gy = this.gravity.y;
      for (const sb of this.softBodies) {
        const pts = sb.points;
        for (const p of pts) {
          p.px = p.x;
          p.py = p.y;
          p.vx += gx * dt;
          p.vy += gy * dt;
          p.vx *= 0.996;
          p.vy *= 0.996;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        // Satisfy spring constraints
        for (let it = 0; it < 4; it++) {
          for (const sp of sb.springs) {
            const pa = pts[sp.a];
            const pb = pts[sp.b];
            const dx = pb.x - pa.x;
            const dy = pb.y - pa.y;
            const d = Math.hypot(dx, dy);
            if (d < 1e-5) continue;
            const diff = ((d - sp.rest) / d) * 0.5 * sp.stiffness;
            pa.x += dx * diff; pa.y += dy * diff;
            pb.x -= dx * diff; pb.y -= dy * diff;
          }
          // Floor / wall bounds + rigid collision
          for (const p of pts) {
            if (this.hasFloor && p.y < this.floorY + 0.05) { p.y = this.floorY + 0.05; p.vx *= 0.92; }
            if (this.hasWalls) {
              if (p.x < this.wallLeft + 0.05) p.x = this.wallLeft + 0.05;
              if (p.x > this.wallRight - 0.05) p.x = this.wallRight - 0.05;
            }
            for (const b of this.bodies) {
              if (p.x < b.aabb.minX || p.x > b.aabb.maxX || p.y < b.aabb.minY || p.y > b.aabb.maxY) continue;
              if (b.shape === 'circle') {
                const dx = p.x - b.x;
                const dy = p.y - b.y;
                const d = Math.hypot(dx, dy);
                if (d < b.radius + 0.05 && d > 1e-4) {
                  p.x = b.x + (dx / d) * (b.radius + 0.05);
                  p.y = b.y + (dy / d) * (b.radius + 0.05);
                }
              }
            }
          }
        }
        // Area / pressure inflation correction
        const curArea = Math.max(0.05, PS.polygonArea(pts));
        if (curArea < sb.restArea * 0.96) {
          const c = PS.polygonCentroid(pts);
          const scale = Math.min(1.08, Math.sqrt(sb.restArea / curArea));
          for (const p of pts) {
            p.x = c.x + (p.x - c.x) * (1 + (scale - 1) * 0.35);
            p.y = c.y + (p.y - c.y) * (1 + (scale - 1) * 0.35);
          }
        }
        for (const p of pts) {
          p.vx = (p.x - p.px) / dt;
          p.vy = (p.y - p.py) / dt;
        }
      }
    }

    // ==================== XPBD TEARABLE CLOTH ====================
    _updateCloths(dt) {
      const gx = this.gravity.x;
      const gy = this.gravity.y;
      const gust = this.wind.gust * Math.sin(this.time * this.wind.gustFreq * TWO_PI);
      const wx = this.wind.x + gust;
      const wy = this.wind.y;

      for (const cl of this.cloths) {
        const pts = cl.points;
        for (const p of pts) {
          if (p.pinned) continue;
          p.px = p.x;
          p.py = p.y;
          p.vx += (gx + (wx - p.vx) * 0.45) * dt;
          p.vy += (gy + (wy - p.vy) * 0.45) * dt;
          p.vx *= 0.99;
          p.vy *= 0.99;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }

        for (let it = 0; it < 4; it++) {
          for (const lk of cl.links) {
            if (lk.broken) continue;
            const pa = pts[lk.a];
            const pb = pts[lk.b];
            const dx = pb.x - pa.x;
            const dy = pb.y - pa.y;
            const d = Math.hypot(dx, dy);
            if (d > lk.rest * cl.tearRatio) {
              lk.broken = true;
              continue;
            }
            if (d < 1e-5) continue;
            const err = (d - lk.rest) / d;
            if (pa.pinned && !pb.pinned) { pb.x -= dx * err; pb.y -= dy * err; }
            else if (!pa.pinned && pb.pinned) { pa.x += dx * err; pa.y += dy * err; }
            else if (!pa.pinned && !pb.pinned) {
              pa.x += dx * err * 0.5; pa.y += dy * err * 0.5;
              pb.x -= dx * err * 0.5; pb.y -= dy * err * 0.5;
            }
          }
          for (const p of pts) {
            if (p.pinned) continue;
            if (this.hasFloor && p.y < this.floorY + 0.04) p.y = this.floorY + 0.04;
            for (const b of this.bodies) {
              if (p.x < b.aabb.minX || p.x > b.aabb.maxX || p.y < b.aabb.minY || p.y > b.aabb.maxY) continue;
              if (b.shape === 'circle') {
                const dx = p.x - b.x;
                const dy = p.y - b.y;
                const d = Math.hypot(dx, dy);
                if (d < b.radius + 0.06 && d > 1e-4) {
                  p.x = b.x + (dx / d) * (b.radius + 0.06);
                  p.y = b.y + (dy / d) * (b.radius + 0.06);
                }
              }
            }
          }
        }
        for (const p of pts) {
          if (p.pinned) continue;
          p.vx = (p.x - p.px) / dt;
          p.vy = (p.y - p.py) / dt;
        }
      }
    }

    // ==================== FX PARTICLES & SHOCKWAVES ====================
    _updateFx(dt) {
      const next = [];
      for (let i = 0; i < this.fxParticles.length; i++) {
        const p = this.fxParticles[i];
        p.life -= dt;
        if (p.life <= 0) continue;
        if (p.kind === 'fire' || p.kind === 'smoke' || p.kind === 'steam') {
          p.vy += (p.kind === 'fire' ? 3.2 : 1.8) * dt;
          p.vx += (this.wind.x * 0.4 + (Math.random() - 0.5) * 1.4) * dt;
          p.vx *= 0.96;
        } else if (p.kind === 'bubble') {
          p.vy += 2.2 * dt;
          p.vx *= 0.95;
        } else {
          p.vy += this.gravity.y * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if ((p.kind === 'spark' || p.kind === 'shard' || p.kind === 'ember') && this.hasFloor && p.y < this.floorY + 0.02) {
          p.y = this.floorY + 0.02;
          p.vy = Math.abs(p.vy) * 0.45;
          p.vx *= 0.72;
        }
        next.push(p);
      }
      this.fxParticles = next;
    }

    _updateShockwaves(dt) {
      const next = [];
      for (let i = 0; i < this.shockwaves.length; i++) {
        const sw = this.shockwaves[i];
        sw.r += sw.speed * dt;
        sw.alpha = Math.max(0, 1 - sw.r / sw.maxR);
        if (sw.r < sw.maxR) next.push(sw);
      }
      this.shockwaves = next;
    }

    // ==================== RECURSIVE OPTICS RAY TRACER ====================
    _traceLasers(dt) {
      const segs = [];
      const traceRay = (ro, rd, color, iorCurrent, bouncesLeft, power, isDispersionChild) => {
        if (bouncesLeft <= 0 || power < 0.06) return;
        let bestHit = null;
        let hitBody = null;

        for (let i = 0; i < this.bodies.length; i++) {
          const b = this.bodies[i];
          let hit = null;
          if (b.shape === 'circle') {
            hit = PS.rayCircleIntersection(ro, rd, b.x, b.y, b.radius);
          } else {
            const wv = b.worldVerts;
            for (let e = 0; e < wv.length; e++) {
              const h = PS.raySegmentIntersection(ro, rd, wv[e], wv[(e + 1) % wv.length]);
              if (h && (!hit || h.t < hit.t)) hit = h;
            }
          }
          if (hit && (!bestHit || hit.t < bestHit.t)) {
            bestHit = hit;
            hitBody = b;
          }
        }

        // Arena bounds
        if (this.hasFloor) {
          const h = PS.raySegmentIntersection(ro, rd, { x: -100, y: this.floorY }, { x: 100, y: this.floorY });
          if (h && (!bestHit || h.t < bestHit.t)) { bestHit = h; hitBody = null; }
        }
        if (this.hasWalls) {
          const hl = PS.raySegmentIntersection(ro, rd, { x: this.wallLeft, y: -50 }, { x: this.wallLeft, y: 50 });
          if (hl && (!bestHit || hl.t < bestHit.t)) { bestHit = hl; hitBody = null; }
          const hr = PS.raySegmentIntersection(ro, rd, { x: this.wallRight, y: -50 }, { x: this.wallRight, y: 50 });
          if (hr && (!bestHit || hr.t < bestHit.t)) { bestHit = hr; hitBody = null; }
        }

        const maxLen = 40;
        if (!bestHit) {
          segs.push({ x1: ro.x, y1: ro.y, x2: ro.x + rd.x * maxLen, y2: ro.y + rd.y * maxLen, color, power });
          return;
        }

        segs.push({ x1: ro.x, y1: ro.y, x2: bestHit.x, y2: bestHit.y, color, power });

        if (!hitBody) return;
        const mat = PS.MATERIALS[hitBody.material] || PS.MATERIALS.steel;
        const n = { x: bestHit.nx, y: bestHit.ny };
        const dotIN = rd.x * n.x + rd.y * n.y;

        // Specular reflection off mirrors & polished metals
        if (hitBody.isMirror || (mat.reflective && mat.reflective > 0.7 && !mat.transparent)) {
          const rdx = rd.x - 2 * dotIN * n.x;
          const rdy = rd.y - 2 * dotIN * n.y;
          traceRay({ x: bestHit.x + n.x * 0.01, y: bestHit.y + n.y * 0.01 }, { x: rdx, y: rdy }, color, iorCurrent, bouncesLeft - 1, power * (hitBody.isMirror ? 0.96 : 0.78), isDispersionChild);
          return;
        }

        // Snell's Law refraction through glass / ice
        if (mat.transparent && (hitBody.ior || mat.ior) > 1.01) {
          const baseIor = hitBody.ior || mat.ior;
          const inside = hitBody.shape === 'poly'
            ? PS.pointInPolygon({ x: ro.x + rd.x * 0.02, y: ro.y + rd.y * 0.02 }, hitBody.worldVerts)
            : Vec2.dist(ro, hitBody) < hitBody.radius;

          const doRefract = (rayColor, n2, pwr, child) => {
            const eta = inside ? n2 / 1.0 : 1.0 / n2;
            const cosI = -dotIN;
            const sinT2 = eta * eta * (1 - cosI * cosI);
            if (sinT2 > 1.0) {
              // Total Internal Reflection!
              const rdx = rd.x - 2 * dotIN * n.x;
              const rdy = rd.y - 2 * dotIN * n.y;
              traceRay({ x: bestHit.x + n.x * 0.012, y: bestHit.y + n.y * 0.012 }, { x: rdx, y: rdy }, rayColor, n2, bouncesLeft - 1, pwr * 0.9, child);
            } else {
              const cosT = Math.sqrt(1 - sinT2);
              const rdx = eta * rd.x + (eta * cosI - cosT) * n.x;
              const rdy = eta * rd.y + (eta * cosI - cosT) * n.y;
              const norm = Vec2.norm({ x: rdx, y: rdy });
              traceRay({ x: bestHit.x - n.x * 0.015, y: bestHit.y - n.y * 0.015 }, norm, rayColor, inside ? 1.0 : n2, bouncesLeft - 1, pwr * 0.92, child);
            }
          };

          // Chromatic dispersion: white light splits into R/G/B spectrum!
          if (color === 'white' && !isDispersionChild && mat.dispersion) {
            const d = mat.dispersion;
            doRefract('#ff4444', baseIor - d * 1.4, power * 0.72, true);
            doRefract('#ffbb33', baseIor - d * 0.5, power * 0.65, true);
            doRefract('#38f06a', baseIor, power * 0.72, true);
            doRefract('#38c6ff', baseIor + d * 0.9, power * 0.65, true);
            doRefract('#9b5cff', baseIor + d * 1.7, power * 0.68, true);
          } else {
            doRefract(color, baseIor, power, isDispersionChild);
          }
          return;
        }

        // Laser heating on opaque target
        if (this.settings.thermalEnabled && !hitBody.isStatic) {
          hitBody.temperature += 140 * power * dt;
          if (Math.random() < 0.25) {
            this.spawnFx(bestHit.x, bestHit.y, n.x * (0.8 + Math.random() * 1.5), n.y * (0.8 + Math.random() * 1.5), 'spark', 0.04, 0.22, color === 'white' ? '#fff3c4' : color);
          }
        }
      };

      for (const l of this.lasers) {
        if (!l.enabled) continue;
        const rd = { x: Math.cos(l.angle), y: Math.sin(l.angle) };
        traceRay({ x: l.x, y: l.y }, rd, l.color, 1.0, l.maxBounces, l.power, false);
      }
      this.laserSegments = segs;
    }

    // ==================== TELEMETRY ====================
    _updateTelemetry() {
      let ke = 0, rot = 0, pe = 0, px = 0, py = 0, L = 0;
      let active = 0, sleeping = 0;
      const g = -this.gravity.y;

      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        if (b.isStatic) continue;
        if (b.sleeping) sleeping++;
        else active++;
        const v2 = b.vx * b.vx + b.vy * b.vy;
        const spd = Math.sqrt(v2);
        if (spd > this.peakSpeed) this.peakSpeed = spd;
        ke += 0.5 * b.mass * v2;
        rot += 0.5 * b.inertia * b.omega * b.omega;
        pe += b.mass * g * (b.y - this.floorY);
        px += b.mass * b.vx;
        py += b.mass * b.vy;
        L += b.inertia * b.omega + b.mass * (b.x * b.vy - b.y * b.vx);
      }

      this.stats.kinetic = ke;
      this.stats.rotational = rot;
      this.stats.potential = Math.max(0, pe);
      this.stats.totalEnergy = ke + rot + Math.max(0, pe);
      this.stats.momentumX = px;
      this.stats.momentumY = py;
      this.stats.angularMomentum = L;
      this.stats.activeBodies = active;
      this.stats.sleepingBodies = sleeping;
      this.stats.contacts = this.contacts.length;

      if (this.stepCount % 3 === 0) {
        this.energyHistory.push({
          k: ke + rot,
          p: Math.max(0, pe),
          t: this.stats.totalEnergy,
        });
        if (this.energyHistory.length > this.maxHistory) this.energyHistory.shift();
      }
    }

    // Hit test body at world coordinate
    queryPoint(wx, wy) {
      for (let i = this.bodies.length - 1; i >= 0; i--) {
        const b = this.bodies[i];
        if (wx < b.aabb.minX || wx > b.aabb.maxX || wy < b.aabb.minY || wy > b.aabb.maxY) continue;
        if (b.shape === 'circle') {
          if (Vec2.distSq({ x: wx, y: wy }, b) <= b.radius * b.radius) return b;
        } else {
          if (PS.pointInPolygon({ x: wx, y: wy }, b.worldVerts)) return b;
        }
      }
      return null;
    }

    // Serialize scene to clean JSON
    serialize() {
      return JSON.stringify({
        version: 1,
        envPreset: this.envPreset,
        gravity: this.gravity,
        airDensity: this.airDensity,
        ambientTemp: this.ambientTemp,
        wind: this.wind,
        waterEnabled: this.waterEnabled,
        waterLevel: this.waterLevel,
        waterType: this.waterType,
        hasFloor: this.hasFloor,
        floorY: this.floorY,
        hasWalls: this.hasWalls,
        wallLeft: this.wallLeft,
        wallRight: this.wallRight,
        hasCeiling: this.hasCeiling,
        ceilingY: this.ceilingY,
        settings: this.settings,
        bodies: this.bodies.map((b) => ({
          id: b.id, name: b.name, shape: b.shape, subType: b.subType,
          material: b.material, x: b.x, y: b.y, angle: b.angle,
          vx: b.vx, vy: b.vy, omega: b.omega, isStatic: b.isStatic,
          fixedRotation: b.fixedRotation, collisionGroup: b.collisionGroup,
          radius: b.radius, localVerts: b.localVerts, gearProfile: b.gearProfile,
          density: b.density, staticFriction: b.staticFriction, kineticFriction: b.kineticFriction,
          restitution: b.restitution, temperature: b.temperature, burning: b.burning,
          charge: b.charge, magneticDipole: b.magneticDipole, thruster: b.thruster,
          thrusterAngle: b.thrusterAngle, balloonBuoyancy: b.balloonBuoyancy,
          conveyorSpeed: b.conveyorSpeed, wingLift: b.wingLift,
          customColor: b.customColor, isExplosive: b.isExplosive, blastPower: b.blastPower,
          isWheel: b.isWheel, isMirror: b.isMirror, ior: b.ior, noGravity: b.noGravity,
        })),
        joints: this.joints,
        lasers: this.lasers,
        forceZones: this.forceZones,
        fluidParticles: this.fluidParticles.slice(0, 300),
      });
    }

    deserialize(jsonStr) {
      const data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
      this.clear(false);
      this.envPreset = data.envPreset || 'earth';
      if (data.gravity) this.gravity = { ...data.gravity };
      if (data.airDensity !== undefined) this.airDensity = data.airDensity;
      if (data.ambientTemp !== undefined) this.ambientTemp = data.ambientTemp;
      if (data.wind) this.wind = { ...data.wind };
      this.waterEnabled = !!data.waterEnabled;
      if (data.waterLevel !== undefined) this.waterLevel = data.waterLevel;
      if (data.waterType) this.waterType = data.waterType;
      this.hasFloor = data.hasFloor !== false;
      if (data.floorY !== undefined) this.floorY = data.floorY;
      this.hasWalls = data.hasWalls !== false;
      if (data.wallLeft !== undefined) this.wallLeft = data.wallLeft;
      if (data.wallRight !== undefined) this.wallRight = data.wallRight;
      this.hasCeiling = !!data.hasCeiling;
      if (data.ceilingY !== undefined) this.ceilingY = data.ceilingY;
      if (data.settings) Object.assign(this.settings, data.settings);

      let maxId = 1;
      for (const bd of data.bodies || []) {
        if (bd.id > maxId) maxId = bd.id;
        this.createBody(bd);
      }
      this.joints = (data.joints || []).map((j) => {
        if (j.id > maxId) maxId = j.id;
        return { ...j };
      });
      this.lasers = (data.lasers || []).map((l) => ({ ...l }));
      this.forceZones = (data.forceZones || []).map((z) => ({ ...z }));
      this.fluidParticles = (data.fluidParticles || []).map((p) => ({ ...p }));
      this.resetIdCounter(maxId + 1);
    }
  }

  PS.PhysicsWorld = PhysicsWorld;
})(window);

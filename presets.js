/**
 * CONTINUUM Physics Lab - 12 Curated Interactive Physics & Engineering Presets
 */
(function (global) {
  'use strict';
  const PS = (global.PS = global.PS || {});

  const PRESETS = [
    {
      id: 'proving_ground',
      name: 'Proving Ground (3D Showcase)',
      category: 'Showcase',
      desc: 'Golden-hour test yard featuring the 3D human ragdoll (deep voice SFX on hit), driveable buggy (A/D + Space), glass/concrete tower, C4 charge, pendulum, and prism.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.trails = false;
        renderer.overlays.stress = false;
        renderer.overlays.emFields = false;
        renderer.overlays.thermal = false;

        // Driveable orange sport buggy on left
        world.spawnVehicle(-9.6, -4.6, 0.96);

        // Articulated human ragdoll standing in center near concrete ramp & steel wrecking pendulum
        world.spawnRagdoll(-2.2, -3.5, 1.08);

        // Small jump ramp ahead of buggy
        world.createBody({
          shape: 'ramp', material: 'concrete', x: -5.2, y: world.floorY + 0.6, w: 3.8, h: 1.2,
          isStatic: true, name: 'Test Ramp',
        });

        // Concrete & borosilicate glass shatter tower on right
        const tx = 4.6;
        for (let r = 0; r < 3; r++) {
          const yC = world.floorY + 1.05 + r * 2.22;
          world.createBody({ shape: 'box', material: 'concrete', x: tx - 1.5, y: yC, w: 0.48, h: 1.9, name: 'Concrete Column' });
          world.createBody({ shape: 'box', material: 'glass', x: tx, y: yC, w: 0.3, h: 1.86, name: 'Glass Pane' });
          world.createBody({ shape: 'box', material: 'concrete', x: tx + 1.5, y: yC, w: 0.48, h: 1.9, name: 'Concrete Column' });
          world.createBody({ shape: 'box', material: 'oak', x: tx, y: yC + 1.08, w: 3.7, h: 0.28, name: 'Oak Beam' });
        }
        // Gold ingot prize on top of tower
        world.createBody({ shape: 'box', material: 'gold', x: tx, y: world.floorY + 7.2, w: 1.1, h: 0.55, name: 'Gold Bullion' });

        // Swinging steel wrecking ball aimed toward the ragdoll/tower
        const anchorBeam = world.createBody({ shape: 'box', material: 'steel', x: 9.8, y: 4.4, w: 3.6, h: 0.4, isStatic: true, name: 'Gantry Beam' });
        const wreckBall = world.createBody({ shape: 'circle', material: 'steel', x: 13.0, y: 1.8, radius: 0.78, name: 'Wrecking Sphere' });
        world.createJoint({ type: 'distance', bodyA: anchorBeam.id, bodyB: wreckBall.id, worldA: { x: 9.8, y: 4.2 }, worldB: { x: 13.0, y: 1.8 }, length: 4.0 });

        // Explosive C4 near base (hit or click explode!)
        world.createBody({ shape: 'box', material: 'explosive', x: 1.4, y: world.floorY + 0.38, w: 0.8, h: 0.48, blastPower: 1.2, name: 'C4 Charge' });

        // Floating glass sphere & oak crate for instant visual PBR pop
        world.createBody({ shape: 'circle', material: 'glass', x: 10.2, y: world.floorY + 0.72, radius: 0.7, name: 'Optical Sphere' });
        world.createBody({ shape: 'circle', material: 'copper', x: 11.8, y: world.floorY + 0.62, radius: 0.6, name: 'Copper Sphere' });

        // Optical prism & laser high up
        world.createBody({ shape: 'prism', material: 'glass', x: -1.6, y: 2.8, w: 2.6, h: 2.3, isStatic: true, ior: 1.56, name: 'Optical Prism' });
        world.addLaser({ x: -12.6, y: 3.0, angle: -0.015, color: 'white', power: 1.1 });

        renderer.resetCamera(world);
      },
    },
    {
      id: 'cradle',
      name: "Newton's Cradle",
      category: 'Mechanics',
      desc: '5 precision steel spheres demonstrating conservation of linear momentum and kinetic energy.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.trails = false;
        renderer.overlays.stress = false;
        renderer.overlays.emFields = false;
        renderer.overlays.thermal = false;

        // Top support beam
        const beam = world.createBody({
          shape: 'box', material: 'steel', x: 0, y: 4.5, w: 9.2, h: 0.45,
          isStatic: true, name: 'Support Frame',
        });
        const count = 5;
        const r = 0.62;
        const gap = r * 2.01;
        const yBall = -0.8;
        const xStart = -((count - 1) * gap) * 0.5;
        for (let i = 0; i < count; i++) {
          const ax = xStart + i * gap;
          const isPulled = i === 0;
          const bx = isPulled ? ax - 3.6 : ax;
          const by = isPulled ? yBall + 1.45 : yBall;
          const ball = world.createBody({
            shape: 'circle', material: 'steel', x: bx, y: by, radius: r,
            restitution: 0.99, staticFriction: 0.02, kineticFriction: 0.01,
            rollingResistance: 0, dragMult: 0.02, name: `Steel Sphere ${i + 1}`,
          });
          world.createJoint({
            type: 'distance', bodyA: beam.id, bodyB: ball.id,
            worldA: { x: ax, y: 4.28 }, worldB: { x: bx, y: by },
            length: Math.hypot(ax - bx, 4.28 - by),
            color: '#cbd5e1',
          });
        }
        // Subtle second showcase stack to the side
        world.createBody({
          shape: 'box', material: 'oak', x: 9.5, y: world.floorY + 0.5, w: 1.0, h: 1.0, name: 'Oak Cube',
        });
        world.createBody({
          shape: 'box', material: 'balsa', x: 9.5, y: world.floorY + 1.5, w: 0.9, h: 0.9, name: 'Balsa Cube',
        });
        world.createBody({
          shape: 'circle', material: 'rubber', x: -9.5, y: 1.2, radius: 0.65, name: 'Rubber Ball',
        });
        renderer.resetCamera(world);
      },
    },
    {
      id: 'bridge',
      name: 'Suspension Bridge',
      category: 'Engineering',
      desc: 'Articulated oak deck bridge with breakable steel cables and a driveable suspension buggy (A/D or Left/Right).',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.stress = true;
        renderer.overlays.trails = false;
        renderer.overlays.emFields = false;

        world.createBody({ shape: 'box', material: 'concrete', x: -11.5, y: -3.2, w: 9, h: 5.6, isStatic: true, name: 'West Abutment' });
        world.createBody({ shape: 'box', material: 'concrete', x: 11.5, y: -3.2, w: 9, h: 5.6, isStatic: true, name: 'East Abutment' });
        world.createBody({ shape: 'box', material: 'steel', x: -6.9, y: 2.2, w: 0.6, h: 5.6, isStatic: true, name: 'West Pylon' });
        world.createBody({ shape: 'box', material: 'steel', x: 6.9, y: 2.2, w: 0.6, h: 5.6, isStatic: true, name: 'East Pylon' });

        const segs = 9;
        const x0 = -6.5;
        const x1 = 6.5;
        const dx = (x1 - x0) / segs;
        let prev = null;
        for (let i = 0; i < segs; i++) {
          const cx = x0 + (i + 0.5) * dx;
          const plank = world.createBody({
            shape: 'box', material: 'oak', x: cx, y: -0.55, w: dx * 0.96, h: 0.34,
            name: `Bridge Deck ${i + 1}`,
          });
          if (i === 0) {
            world.createJoint({ type: 'revolute', bodyA: null, bodyB: plank.id, worldA: { x: x0, y: -0.55 }, damping: 1.5 });
          }
          if (prev) {
            world.createJoint({ type: 'revolute', bodyA: prev.id, bodyB: plank.id, worldA: { x: x0 + i * dx, y: -0.55 }, damping: 1.5 });
          }
          if (i === segs - 1) {
            world.createJoint({ type: 'revolute', bodyA: null, bodyB: plank.id, worldA: { x: x1, y: -0.55 }, damping: 1.5 });
          }
          // Suspension cables to nearest pylon
          const px = cx < 0 ? -6.9 : 6.9;
          world.createJoint({
            type: 'spring', bodyA: null, bodyB: plank.id,
            worldA: { x: px, y: 4.8 }, worldB: { x: cx, y: -0.4 },
            stiffness: 180, damping: 12, breakForce: 1900,
          });
          prev = plank;
        }
        world.waterEnabled = true;
        world.waterLevel = -3.8;
        world.waterType = 'water';
        world.spawnVehicle(-11.0, 0.3, 0.85);
        renderer.resetCamera(world);
      },
    },
    {
      id: 'domino',
      name: 'Rube Goldberg Cascade',
      category: 'Mechanics',
      desc: 'Heavy steel ball rolls down a ramp into a domino cascade, seesaw launcher, and brittle glass panes.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.stress = false;
        renderer.overlays.trails = true;

        // Upper ramp
        world.createBody({
          shape: 'box', material: 'steel', x: -11.2, y: 2.2, w: 6.8, h: 0.35,
          angle: -0.28, isStatic: true, name: 'Launch Ramp',
        });
        world.createBody({
          shape: 'circle', material: 'steel', x: -13.6, y: 3.6, radius: 0.52,
          name: 'Trigger Sphere',
        });

        // Platform for dominos
        world.createBody({
          shape: 'box', material: 'concrete', x: -2.0, y: 0.2, w: 12.6, h: 0.4,
          isStatic: true, name: 'Domino Shelf',
        });
        for (let i = 0; i < 8; i++) {
          world.createBody({
            shape: 'box', material: 'oak', x: -6.2 + i * 1.15, y: 1.5, w: 0.24, h: 2.15,
            name: `Domino ${i + 1}`,
          });
        }
        // Final marble on shelf edge
        world.createBody({
          shape: 'circle', material: 'tungsten', x: 3.7, y: 0.9, radius: 0.44,
          name: 'Heavy Marble',
        });
        // Glass target tower on floor
        for (let r = 0; r < 3; r++) {
          world.createBody({ shape: 'box', material: 'glass', x: 7.4, y: world.floorY + 0.8 + r * 1.62, w: 0.32, h: 1.55, name: 'Glass Pillar' });
          world.createBody({ shape: 'box', material: 'glass', x: 9.2, y: world.floorY + 0.8 + r * 1.62, w: 0.32, h: 1.55, name: 'Glass Pillar' });
          world.createBody({ shape: 'box', material: 'oak', x: 8.3, y: world.floorY + 1.6 + r * 1.62, w: 2.3, h: 0.26, name: 'Cross Beam' });
        }
        renderer.resetCamera(world);
      },
    },
    {
      id: 'optics',
      name: 'Prism Optics Bench',
      category: 'Optics',
      desc: 'White laser splits through a borosilicate glass prism via Cauchy dispersion into RGB beams reflected off mirrors.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.stress = false;
        renderer.overlays.trails = false;
        world.settings.opticsEnabled = true;

        // Prism
        world.createBody({
          shape: 'prism', material: 'glass', x: -2.2, y: 0.6, w: 4.2, h: 3.7,
          isStatic: true, ior: 1.58, name: 'Dispersion Prism',
        });
        // Mirror angled on right to bounce spectral fan
        world.createBody({
          shape: 'box', material: 'mirror', x: 7.2, y: -1.4, w: 6.2, h: 0.28,
          angle: 0.52, isStatic: true, isMirror: true, name: 'Primary Mirror',
        });
        // Upper mirror
        world.createBody({
          shape: 'box', material: 'mirror', x: 3.6, y: 4.4, w: 5.0, h: 0.28,
          angle: -0.2, isStatic: true, isMirror: true, name: 'Overhead Mirror',
        });
        // Lens-like glass circle
        world.createBody({
          shape: 'circle', material: 'glass', x: -8.0, y: 1.0, radius: 1.15,
          isStatic: true, ior: 1.48, name: 'Glass Lens',
        });
        // Wooden flammable target block
        world.createBody({
          shape: 'box', material: 'balsa', x: -4.2, y: world.floorY + 1.0, w: 1.6, h: 2.0,
          name: 'Thermal Target',
        });
        // Laser emitter
        world.addLaser({ x: -13.2, y: 1.15, angle: -0.02, color: 'white', power: 1.2, maxBounces: 12 });
        renderer.resetCamera(world);
      },
    },
    {
      id: 'fluid',
      name: 'Hydrodynamics & Buoyancy',
      category: 'Fluids',
      desc: 'SPH fluid cascade mixing with an Archimedes buoyancy pool. Compare steel, oak, cork, ice, and gold density.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        world.waterEnabled = true;
        world.waterLevel = -1.8;
        world.waterType = 'water';

        // Spillway chute
        world.createBody({
          shape: 'box', material: 'concrete', x: -9.5, y: 2.2, w: 7.5, h: 0.45,
          angle: -0.35, isStatic: true, name: 'Spillway',
        });
        // Floating & sinking comparison blocks
        const mats = ['styrofoam', 'cork', 'oak', 'ice', 'rubber', 'concrete', 'steel', 'gold'];
        mats.forEach((m, i) => {
          world.createBody({
            shape: i % 2 === 0 ? 'box' : 'circle',
            material: m,
            x: -5.5 + i * 2.3,
            y: 1.5 + (i % 3) * 0.8,
            w: 1.1, h: 1.1, radius: 0.56,
            name: `${PS.MATERIALS[m].name}`,
          });
        });
        // Spawn active SPH waterfall cluster on chute
        world.spawnFluidCluster(-10.5, 4.2, 110, 1.4, 'water', 2.2, -1.0);
        renderer.resetCamera(world);
      },
    },
    {
      id: 'chaos',
      name: 'Twin Double Pendulums',
      category: 'Chaos Theory',
      desc: 'Two double pendulums launched 0.01 rad apart demonstrate deterministic chaos and exponential divergence.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.trails = true;
        renderer.overlays.stress = false;

        const makePend = (ox, angleOff, col) => {
          const L1 = 3.2, L2 = 3.0;
          const a1 = 1.9 + angleOff;
          const a2 = 2.1;
          const x1 = ox + Math.sin(a1) * L1;
          const y1 = 4.2 - Math.cos(a1) * L1;
          const x2 = x1 + Math.sin(a2) * L2;
          const y2 = y1 - Math.cos(a2) * L2;

          const b1 = world.createBody({
            shape: 'circle', material: 'steel', x: x1, y: y1, radius: 0.42,
            collisionGroup: -10, dragMult: 0.0, customColor: col, name: 'Upper Bob',
          });
          const b2 = world.createBody({
            shape: 'circle', material: 'steel', x: x2, y: y2, radius: 0.42,
            collisionGroup: -10, dragMult: 0.0, customColor: col, name: 'Lower Bob',
          });
          world.createJoint({
            type: 'distance', bodyA: null, bodyB: b1.id,
            worldA: { x: ox, y: 4.2 }, worldB: { x: x1, y: y1 }, length: L1, color: col,
          });
          world.createJoint({
            type: 'distance', bodyA: b1.id, bodyB: b2.id,
            worldA: { x: x1, y: y1 }, worldB: { x: x2, y: y2 }, length: L2, color: col,
          });
        };

        makePend(-4.5, 0.0, '#38bdf8');
        makePend(4.5, 0.015, '#f43f5e');
        renderer.resetCamera(world);
      },
    },
    {
      id: 'vehicle',
      name: 'All-Terrain Suspension Course',
      category: 'Vehicles',
      desc: 'Driveable suspension buggy (hold A/D or Left/Right, Space to hop) across ramps, bumps, and wooden crates.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.trails = false;
        renderer.overlays.stress = false;

        world.spawnVehicle(-11.0, -3.5, 1.0);
        // Ramps & obstacles
        world.createBody({ shape: 'ramp', material: 'concrete', x: -3.2, y: world.floorY + 0.75, w: 5.5, h: 1.5, isStatic: true, name: 'Jump Ramp' });
        world.createBody({ shape: 'ramp', material: 'concrete', x: 4.0, y: world.floorY + 0.75, w: 5.5, h: 1.5, flip: true, isStatic: true, name: 'Landing Ramp' });
        for (let i = 0; i < 4; i++) {
          world.createBody({ shape: 'circle', material: 'concrete', x: -7 + i * 2.1, y: world.floorY - 0.15, radius: 0.55, isStatic: true, name: 'Speed Bump' });
        }
        // Crate pile at end
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3 - r; c++) {
            world.createBody({
              shape: 'box', material: r === 0 ? 'balsa' : 'oak',
              x: 10.2 + c * 1.12 + r * 0.56, y: world.floorY + 0.56 + r * 1.12,
              w: 1.05, h: 1.05, name: 'Wooden Crate',
            });
          }
        }
        renderer.resetCamera(world);
      },
    },
    {
      id: 'demolition',
      name: 'Skyscraper Demolition',
      category: 'Destruction',
      desc: 'Multi-story concrete, steel, and glass tower wired with timed C4 charges. Watch fracture planes and shockwaves.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.stress = false;

        const floors = 5;
        const baseY = world.floorY;
        for (let f = 0; f < floors; f++) {
          const yCol = baseY + 1.05 + f * 2.38;
          world.createBody({ shape: 'box', material: 'concrete', x: -3.2, y: yCol, w: 0.52, h: 2.05, name: 'Concrete Column' });
          world.createBody({ shape: 'box', material: 'concrete', x: 0, y: yCol, w: 0.52, h: 2.05, name: 'Core Column' });
          world.createBody({ shape: 'box', material: 'concrete', x: 3.2, y: yCol, w: 0.52, h: 2.05, name: 'Concrete Column' });
          world.createBody({ shape: 'box', material: 'glass', x: -1.6, y: yCol, w: 0.25, h: 1.95, name: 'Curtain Glass' });
          world.createBody({ shape: 'box', material: 'glass', x: 1.6, y: yCol, w: 0.25, h: 1.95, name: 'Curtain Glass' });
          world.createBody({ shape: 'box', material: 'concrete', x: -1.6, y: yCol + 1.18, w: 3.7, h: 0.32, name: 'Floor Slab' });
          world.createBody({ shape: 'box', material: 'concrete', x: 1.6, y: yCol + 1.18, w: 3.7, h: 0.32, name: 'Floor Slab' });
        }
        // Timed C4 charges on lower floors
        world.createBody({ shape: 'box', material: 'explosive', x: -2.4, y: baseY + 0.45, w: 0.75, h: 0.45, fuseTimer: 1.4, blastPower: 1.35, name: 'C4 Charge A' });
        world.createBody({ shape: 'box', material: 'explosive', x: 0.6, y: baseY + 2.8, w: 0.75, h: 0.45, fuseTimer: 2.0, blastPower: 1.25, name: 'C4 Charge B' });
        world.createBody({ shape: 'box', material: 'explosive', x: 2.4, y: baseY + 0.45, w: 0.75, h: 0.45, fuseTimer: 2.5, blastPower: 1.35, name: 'C4 Charge C' });
        renderer.resetCamera(world);
      },
    },
    {
      id: 'orbits',
      name: 'N-Body Orbital System',
      category: 'Astrophysics',
      desc: 'Mutual Newtonian N-body gravity in vacuum with central star, inner planets, gas giant, and orbit trails.',
      build(world, renderer) {
        world.clear(false);
        world.hasFloor = false;
        world.hasWalls = false;
        world.hasCeiling = false;
        world.setEnvPreset('vacuum');
        world.settings.nBodyGravity = true;
        world.settings.gravityConstant = 0.45;
        renderer.overlays.trails = true;
        renderer.overlays.velocity = true;
        renderer.overlays.emFields = false;

        // Central star
        const star = world.createBody({
          shape: 'circle', material: 'gold', x: 0, y: 0, radius: 1.35,
          isStatic: true, massOverride: 2200, customColor: '#f5b942', temperature: 5500, name: 'Star',
        });
        star.mass = 2200; // used by n-body attraction

        const addOrbit = (r, rad, mat, col, name) => {
          const v = Math.sqrt((world.settings.gravityConstant * 2200) / r);
          return world.createBody({
            shape: 'circle', material: mat, x: r, y: 0, radius: rad,
            vy: v, density: 1.2, dragMult: 0, customColor: col, name,
          });
        };
        addOrbit(4.0, 0.3, 'copper', '#d18a5c', 'Mercury-like');
        addOrbit(6.8, 0.48, 'aluminum', '#4ea8de', 'Terra-like');
        addOrbit(10.0, 0.72, 'oak', '#e07a5f', 'Gas Giant');
        // Elliptical comet
        world.createBody({
          shape: 'circle', material: 'ice', x: -12.5, y: 4.0, radius: 0.24,
          vx: 1.6, vy: -5.4, customColor: '#9be7ff', name: 'Comet',
        });

        renderer.cam.x = 0;
        renderer.cam.y = 0;
        renderer.cam.scale = 28;
      },
    },
    {
      id: 'softbody',
      name: 'Soft-Body & Ragdoll Lab',
      category: 'Deformables',
      desc: 'Articulated ragdoll, pressure-preserved soft gelatin blobs, tearable cloth banner, and helium balloons.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.trails = false;
        renderer.overlays.stress = false;

        world.spawnCloth(-11.5, 4.2, 5.2, 3.0, 12, 8, '#e06c58', 'corners');
        world.spawnSoftBody(-2.6, 2.2, 1.15, 16, '#46d2a4');
        world.spawnSoftBody(0.4, 4.0, 0.95, 14, '#60a5fa');
        world.spawnRagdoll(4.8, 2.5, 1.05);
        world.spawnBalloon(9.2, 0.2, 0.62, '#e35d6a', true);
        world.spawnBalloon(10.8, 1.1, 0.56, '#fbbf24', true);
        // Spring trampoline at bottom center
        world.createBody({ shape: 'box', material: 'rubber', x: 4.8, y: -3.2, w: 4.6, h: 0.35, restitution: 0.95, name: 'Trampoline Deck' });
        world.createJoint({ type: 'spring', bodyA: null, bodyB: world.bodies[world.bodies.length - 1].id, worldA: { x: 3.0, y: -5.8 }, worldB: { x: 3.0, y: -3.2 }, stiffness: 140, damping: 8 });
        world.createJoint({ type: 'spring', bodyA: null, bodyB: world.bodies[world.bodies.length - 1].id, worldA: { x: 6.6, y: -5.8 }, worldB: { x: 6.6, y: -3.2 }, stiffness: 140, damping: 8 });
        world.addForceZone({ type: 'fan', x: -13.5, y: 2.2, radius: 5.5, strength: 12, angle: 0.05 });
        renderer.resetCamera(world);
      },
    },
    {
      id: 'electromag',
      name: 'Electromagnetic Field Lab',
      category: 'Electromagnetism',
      desc: 'Charged Coulomb particles and magnetic dipoles interacting with live vector field visualization.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('zerog');
        world.hasCeiling = true;
        world.ceilingY = 8.0;
        renderer.overlays.emFields = true;
        renderer.overlays.trails = true;
        renderer.overlays.velocity = false;

        world.createBody({ shape: 'circle', material: 'copper', x: -5.5, y: 1.0, radius: 0.8, isStatic: true, charge: 14, name: 'Anode (+)' });
        world.createBody({ shape: 'circle', material: 'aluminum', x: 5.5, y: 1.0, radius: 0.8, isStatic: true, charge: -14, name: 'Cathode (-)' });
        world.createBody({ shape: 'box', material: 'steel', x: 0, y: -2.6, w: 3.2, h: 0.72, isStatic: true, magneticDipole: 18, name: 'Bar Magnet' });

        for (let i = 0; i < 6; i++) {
          world.createBody({
            shape: 'circle', material: 'steel',
            x: -3.5 + i * 1.4, y: 3.6 + (i % 2) * 1.2, radius: 0.34,
            charge: i % 2 === 0 ? -4 : 4, vx: (Math.random() - 0.5) * 3, vy: -1.2,
            dragMult: 0.1, name: `Test Charge ${i + 1}`,
          });
        }
        renderer.resetCamera(world);
      },
    },
    {
      id: 'trebuchet',
      name: 'Counterweight Trebuchet',
      category: 'Engineering',
      desc: 'Gravity-powered counterweight arm hurling a granite boulder into a concrete & glass fortress.',
      build(world, renderer) {
        world.clear(true);
        world.setEnvPreset('earth');
        renderer.overlays.trails = true;
        renderer.overlays.stress = false;

        // A-frame pivot stand
        const pivot = world.createBody({
          shape: 'triangle', material: 'oak', x: -7.5, y: world.floorY + 2.1, w: 3.4, h: 4.2,
          isStatic: true, name: 'Trebuchet Frame',
        });
        void pivot;
        // Throwing arm (ratio 1:3)
        const arm = world.createBody({
          shape: 'box', material: 'oak', x: -6.3, y: world.floorY + 4.3, w: 7.4, h: 0.34,
          angle: 0.42, name: 'Throwing Beam',
        });
        world.createJoint({
          type: 'revolute', bodyA: null, bodyB: arm.id,
          worldA: { x: -7.5, y: world.floorY + 3.8 }, damping: 0.15,
        });
        // Heavy tungsten counterweight on short left end
        const cw = world.createBody({
          shape: 'box', material: 'tungsten', x: -9.8, y: world.floorY + 2.4, w: 1.45, h: 1.45,
          name: 'Counterweight',
        });
        world.createJoint({
          type: 'revolute', bodyA: arm.id, bodyB: cw.id,
          worldA: { x: -9.6, y: world.floorY + 2.95 }, worldB: { x: -9.8, y: world.floorY + 2.95 },
        });
        // Granite boulder sitting loosely on upper right end
        world.createBody({
          shape: 'circle', material: 'granite', x: -3.2, y: world.floorY + 6.45, radius: 0.56,
          name: 'Granite Boulder',
        });
        // Target castle tower
        const tx = 9.0;
        for (let r = 0; r < 3; r++) {
          world.createBody({ shape: 'box', material: 'concrete', x: tx - 1.5, y: world.floorY + 0.9 + r * 2.15, w: 0.5, h: 1.8, name: 'Wall' });
          world.createBody({ shape: 'box', material: 'concrete', x: tx + 1.5, y: world.floorY + 0.9 + r * 2.15, w: 0.5, h: 1.8, name: 'Wall' });
          world.createBody({ shape: 'box', material: 'glass', x: tx, y: world.floorY + 0.9 + r * 2.15, w: 0.3, h: 1.75, name: 'Window' });
          world.createBody({ shape: 'box', material: 'oak', x: tx, y: world.floorY + 1.98 + r * 2.15, w: 3.8, h: 0.32, name: 'Lintel' });
        }
        renderer.resetCamera(world);
      },
    },
  ];

  PS.PRESETS = PRESETS;
})(window);

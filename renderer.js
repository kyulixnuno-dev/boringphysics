/**
 * CONTINUUM Physics Lab - High-Precision Procedural Canvas 2D Renderer
 * Renders SI metric grid, procedural material patterns, lighting bevels,
 * cast shadows, fluid surface sheen, blackbody thermal glow, optical beams,
 * stress heatmaps, EM field lines, vector overlays, and CAD tools.
 * Zero emojis, zero ASCII art, zero external images.
 */
(function (global) {
  'use strict';
  const PS = (global.PS = global.PS || {});
  const { Vec2, clamp, blackbodyColor, heatmapColor, fmtSI, TWO_PI } = PS;

  class PhysicsRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = 1280;
      this.height = 720;

      // Camera (SI meters)
      this.cam = { x: 0, y: 0.4, scale: 42 }; // 42 px per meter default
      this.followBodyId = null;

      // Visual overlay toggles
      this.overlays = {
        grid: true,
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
        sleepingTint: true,
        rulers: true,
      };
      PS.overlaysRef = this.overlays;

      this.selectedIds = new Set();
      this.hoverBodyId = null;
      this.toolPreview = null; // live drawing preview object
    }

    resize(w, h) {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(100, w);
      this.height = Math.max(100, h);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
    }

    worldToScreen(wx, wy) {
      return {
        x: (wx - this.cam.x) * this.cam.scale + this.width * 0.5,
        y: -(wy - this.cam.y) * this.cam.scale + this.height * 0.5,
      };
    }

    screenToWorld(sx, sy) {
      return {
        x: (sx - this.width * 0.5) / this.cam.scale + this.cam.x,
        y: -(sy - this.height * 0.5) / this.cam.scale + this.cam.y,
      };
    }

    resetCamera(world) {
      this.followBodyId = null;
      this.cam.x = 0;
      this.cam.y = world && world.floorY !== undefined ? world.floorY + 6.2 : 0.4;
      const fitScaleX = (this.width - 140) / 33;
      const fitScaleY = (this.height - 140) / 16;
      this.cam.scale = clamp(Math.min(fitScaleX, fitScaleY), 18, 62);
    }

    render(world) {
      const ctx = this.ctx;
      if (this.followBodyId) {
        const fb = world.getBodyById(this.followBodyId);
        if (fb) {
          this.cam.x += (fb.x - this.cam.x) * 0.12;
          this.cam.y += (fb.y - this.cam.y) * 0.12;
        } else {
          this.followBodyId = null;
        }
      }

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // Camera shake from explosions
      let sxOff = 0, syOff = 0;
      if (world.screenShake > 0.01) {
        sxOff = (Math.random() - 0.5) * world.screenShake * 10;
        syOff = (Math.random() - 0.5) * world.screenShake * 10;
      }

      // Studio dark gradient background
      const bg = ctx.createRadialGradient(
        this.width * 0.5, this.height * 0.35, 60,
        this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.78
      );
      bg.addColorStop(0, '#141a22');
      bg.addColorStop(0.65, '#0d1117');
      bg.addColorStop(1, '#080b10');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.translate(sxOff, syOff);

      // Adaptive SI metric grid
      if (this.overlays.grid) {
        this._drawGrid(ctx);
      }

      // Force zone visualizations (behind bodies)
      this._drawForceZones(ctx, world);

      // EM field lines (behind bodies)
      if (this.overlays.emFields) {
        this._drawEMFields(ctx, world);
      }

      // Arena floor / walls / ceiling
      this._drawBounds(ctx, world);

      // Motion trails
      if (this.overlays.trails) {
        this._drawTrails(ctx, world);
      }

      // Global fluid pool (back tint)
      if (world.waterEnabled) {
        this._drawWaterPool(ctx, world, false);
      }

      // Soft bodies
      this._drawSoftBodies(ctx, world);

      // Tearable Cloth
      this._drawCloths(ctx, world);

      // Cast soft ground shadows
      if (this.overlays.shadows && world.hasFloor) {
        this._drawShadows(ctx, world);
      }

      // Joints behind foreground bodies (rods/ropes/springs)
      this._drawJoints(ctx, world, 'back');

      // Rigid bodies
      for (let i = 0; i < world.bodies.length; i++) {
        this._drawBody(ctx, world, world.bodies[i]);
      }

      // Joints overlay (pins/hinges/motors)
      this._drawJoints(ctx, world, 'front');

      // Fluid SPH particles
      if (world.fluidParticles.length > 0) {
        this._drawFluidParticles(ctx, world);
      }

      // Global fluid pool front shimmer
      if (world.waterEnabled) {
        this._drawWaterPool(ctx, world, true);
      }

      // Lasers & recursive optical rays
      this._drawLasers(ctx, world);

      // FX particles & shockwaves
      this._drawFxParticles(ctx, world);
      this._drawShockwaves(ctx, world);

      // Grab spring indicator
      if (world.grabSpring) {
        this._drawGrabSpring(ctx, world);
      }

      // Telemetry vector overlays
      if (this.overlays.velocity || this.overlays.com || this.overlays.aabb) {
        this._drawBodyOverlays(ctx, world);
      }
      if (this.overlays.contacts) {
        this._drawContacts(ctx, world);
      }

      // CAD measurements
      this._drawMeasurements(ctx, world);

      // Live tool preview (shapes, slice blade, slingshot trajectory, ruler)
      if (this.toolPreview) {
        this._drawToolPreview(ctx, world, this.toolPreview);
      }

      // Subtle viewport scale bar (bottom-left SI reference)
      if (this.overlays.rulers) {
        this._drawScaleBar(ctx, world);
      }

      ctx.restore();
    }

    _drawGrid(ctx) {
      const s = this.cam.scale;
      let major = 1;
      if (s < 14) major = 5;
      else if (s < 28) major = 2;
      else if (s > 110) major = 0.5;
      else if (s > 220) major = 0.25;
      const minor = major / 5;

      const tl = this.screenToWorld(0, 0);
      const br = this.screenToWorld(this.width, this.height);

      // Minor lines
      ctx.strokeStyle = 'rgba(130, 160, 195, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const xMinStart = Math.floor(tl.x / minor) * minor;
      for (let x = xMinStart; x <= br.x; x += minor) {
        const sx = (x - this.cam.x) * s + this.width * 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, this.height);
      }
      const yMinStart = Math.floor(br.y / minor) * minor;
      for (let y = yMinStart; y <= tl.y; y += minor) {
        const sy = -(y - this.cam.y) * s + this.height * 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(this.width, sy);
      }
      ctx.stroke();

      // Major lines
      ctx.strokeStyle = 'rgba(130, 165, 205, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const xMajStart = Math.floor(tl.x / major) * major;
      for (let x = xMajStart; x <= br.x; x += major) {
        const sx = (x - this.cam.x) * s + this.width * 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, this.height);
      }
      const yMajStart = Math.floor(br.y / major) * major;
      for (let y = yMajStart; y <= tl.y; y += major) {
        const sy = -(y - this.cam.y) * s + this.height * 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(this.width, sy);
      }
      ctx.stroke();

      // Origin axes
      const origin = this.worldToScreen(0, 0);
      ctx.strokeStyle = 'rgba(220, 92, 92, 0.28)';
      ctx.beginPath();
      ctx.moveTo(0, origin.y);
      ctx.lineTo(this.width, origin.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(82, 198, 128, 0.28)';
      ctx.beginPath();
      ctx.moveTo(origin.x, 0);
      ctx.lineTo(origin.x, this.height);
      ctx.stroke();

      // Numeric axis labels (subtle SI meter ticks)
      if (this.overlays.rulers) {
        ctx.fillStyle = 'rgba(160, 185, 215, 0.34)';
        ctx.font = '10px "JetBrains Mono", "Consolas", monospace';
        ctx.textAlign = 'center';
        for (let x = xMajStart; x <= br.x; x += major * 2) {
          if (Math.abs(x) < 1e-3) continue;
          const sx = (x - this.cam.x) * s + this.width * 0.5;
          ctx.fillText(`${+x.toFixed(1)}m`, sx, clamp(origin.y + 13, 18, this.height - 46));
        }
      }
    }

    _drawBounds(ctx, world) {
      const s = this.cam.scale;
      if (world.hasFloor) {
        const fl = this.worldToScreen(world.wallLeft, world.floorY);
        const fr = this.worldToScreen(world.wallRight, world.floorY);
        const gx0 = world.hasWalls ? fl.x : 0;
        const gx1 = world.hasWalls ? fr.x : this.width;
        // Concrete slab fill
        const grad = ctx.createLinearGradient(0, fl.y, 0, fl.y + 64);
        grad.addColorStop(0, '#2a313b');
        grad.addColorStop(0.25, '#1d222a');
        grad.addColorStop(1, '#10141a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, fl.y, this.width, Math.max(80, this.height - fl.y));
        // Diagonal engineering hatching along slab edge
        ctx.save();
        ctx.strokeStyle = 'rgba(160, 180, 205, 0.08)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let x = -40; x < this.width + 60; x += 14) {
          ctx.moveTo(x, fl.y);
          ctx.lineTo(x - 14, fl.y + 16);
        }
        ctx.stroke();
        ctx.restore();
        // Top highlight line
        ctx.strokeStyle = '#5c6b7e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gx0, fl.y);
        ctx.lineTo(gx1, fl.y);
        ctx.stroke();
        // Meter ticks along floor
        ctx.fillStyle = 'rgba(180, 198, 220, 0.25)';
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        const stepM = s < 25 ? 4 : 2;
        for (let m = Math.ceil(world.wallLeft / stepM) * stepM; m <= world.wallRight; m += stepM) {
          const p = this.worldToScreen(m, world.floorY);
          ctx.fillRect(p.x - 0.5, fl.y, 1, 5);
        }
      }

      if (world.hasWalls) {
        const wl = this.worldToScreen(world.wallLeft, world.floorY);
        const wr = this.worldToScreen(world.wallRight, world.floorY);
        ctx.fillStyle = '#181e26';
        ctx.fillRect(0, 0, Math.max(0, wl.x), this.height);
        ctx.fillRect(wr.x, 0, Math.max(0, this.width - wr.x), this.height);
        ctx.strokeStyle = '#485566';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wl.x, 0); ctx.lineTo(wl.x, wl.y);
        ctx.moveTo(wr.x, 0); ctx.lineTo(wr.x, wr.y);
        ctx.stroke();
      }

      if (world.hasCeiling) {
        const c = this.worldToScreen(0, world.ceilingY);
        ctx.fillStyle = '#181e26';
        ctx.fillRect(0, 0, this.width, Math.max(0, c.y));
        ctx.strokeStyle = '#485566';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, c.y); ctx.lineTo(this.width, c.y);
        ctx.stroke();
      }
    }

    _drawShadows(ctx, world) {
      const fy = world.floorY;
      for (let i = 0; i < world.bodies.length; i++) {
        const b = world.bodies[i];
        if (b.isStatic || b.y < fy - 0.2) continue;
        const h = Math.max(0, b.y - b.radius * 0.6 - fy);
        if (h > 9) continue;
        const alpha = clamp(0.32 * (1 - h / 9), 0, 0.32);
        const p = this.worldToScreen(b.x, fy + 0.02);
        const rx = Math.max(6, (b.aabb.maxX - b.aabb.minX) * 0.48 * this.cam.scale * (1 + h * 0.06));
        ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rx, Math.max(2, 4.5 - h * 0.3), 0, 0, TWO_PI);
        ctx.fill();
      }
    }

    _drawForceZones(ctx, world) {
      const s = this.cam.scale;
      for (const z of world.forceZones) {
        if (!z.enabled) continue;
        const p = this.worldToScreen(z.x, z.y);
        const r = z.radius * s;
        let col = '70, 175, 255';
        if (z.type === 'vortex') col = '162, 118, 255';
        else if (z.type === 'gravity') col = '245, 165, 58';
        else if (z.type === 'repulsor') col = '245, 86, 112';
        else if (z.type === 'antigrav') col = '68, 224, 172';

        const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, r);
        grad.addColorStop(0, `rgba(${col}, 0.22)`);
        grad.addColorStop(0.7, `rgba(${col}, 0.06)`);
        grad.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TWO_PI);
        ctx.fill();

        ctx.strokeStyle = `rgba(${col}, 0.38)`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TWO_PI);
        ctx.stroke();
        ctx.setLineDash([]);

        // Animated flow arrows / rings
        const phase = (world.time * 1.4) % 1;
        if (z.type === 'vortex') {
          ctx.strokeStyle = `rgba(${col}, 0.55)`;
          for (let k = 0; k < 3; k++) {
            const a0 = world.time * 2.2 + (k * TWO_PI) / 3;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r * (0.3 + k * 0.22), a0, a0 + 1.15);
            ctx.stroke();
          }
        } else if (z.type === 'fan') {
          const dx = Math.cos(z.angle);
          const dy = -Math.sin(z.angle);
          ctx.strokeStyle = `rgba(${col}, 0.65)`;
          ctx.lineWidth = 1.5;
          for (let k = -2; k <= 2; k++) {
            const ox = -dy * k * r * 0.22;
            const oy = dx * k * r * 0.22;
            const t = ((phase + k * 0.2 + 2) % 1) * 1.5 - 0.75;
            const x0 = p.x + ox + dx * t * r * 0.7;
            const y0 = p.y + oy + dy * t * r * 0.7;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + dx * 18, y0 + dy * 18);
            ctx.stroke();
          }
        } else if (z.type === 'gravity' || z.type === 'repulsor') {
          const rr = z.type === 'gravity' ? r * (1 - phase) : r * phase;
          ctx.strokeStyle = `rgba(${col}, ${0.55 * (1 - Math.abs(phase - 0.5) * 1.6)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(4, rr), 0, TWO_PI);
          ctx.stroke();
        }

        // Center node icon
        ctx.fillStyle = `rgba(${col}, 0.9)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = '#e6edf5';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(z.type.toUpperCase(), p.x, p.y - 10);
      }
    }

    _drawEMFields(ctx, world) {
      const sources = world.bodies.filter((b) => b.charge !== 0 || b.magneticDipole !== 0);
      if (sources.length === 0) return;

      const stepPx = 34;
      ctx.lineWidth = 1;
      for (let sx = 18; sx < this.width; sx += stepPx) {
        for (let sy = 18; sy < this.height; sy += stepPx) {
          const w = this.screenToWorld(sx, sy);
          let fx = 0, fy = 0;
          for (const b of sources) {
            const dx = w.x - b.x;
            const dy = w.y - b.y;
            const d2 = dx * dx + dy * dy + 0.15;
            const d = Math.sqrt(d2);
            const strength = b.charge + b.magneticDipole * 1.2;
            fx += (dx / d) * (strength / d2);
            fy += (dy / d) * (strength / d2);
          }
          const mag = Math.hypot(fx, fy);
          if (mag < 0.025) continue;
          const len = clamp(mag * 18, 4, 15);
          const nx = fx / mag;
          const ny = -fy / mag;
          const alpha = clamp(mag * 0.45, 0.08, 0.55);
          ctx.strokeStyle = `rgba(96, 188, 255, ${alpha})`;
          ctx.beginPath();
          ctx.moveTo(sx - nx * len * 0.4, sy - ny * len * 0.4);
          ctx.lineTo(sx + nx * len * 0.6, sy + ny * len * 0.6);
          ctx.stroke();
        }
      }
    }

    _drawTrails(ctx, world) {
      for (const b of world.bodies) {
        if (b.trail.length < 2) continue;
        const col = b.customColor || (PS.MATERIALS[b.material] ? PS.MATERIALS[b.material].edgeColor : '#79c0ff');
        ctx.save();
        ctx.lineWidth = 1.6;
        for (let i = 1; i < b.trail.length; i++) {
          const p0 = this.worldToScreen(b.trail[i - 1].x, b.trail[i - 1].y);
          const p1 = this.worldToScreen(b.trail[i].x, b.trail[i].y);
          ctx.globalAlpha = (i / b.trail.length) * 0.55;
          ctx.strokeStyle = col;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    _drawWaterPool(ctx, world, frontPass) {
      const f = PS.FLUID_TYPES[world.waterType] || PS.FLUID_TYPES.water;
      const wl = world.waterLevel;
      const left = world.hasWalls ? world.wallLeft : this.screenToWorld(0, 0).x;
      const right = world.hasWalls ? world.wallRight : this.screenToWorld(this.width, 0).x;
      const pL = this.worldToScreen(left, wl);
      const pR = this.worldToScreen(right, wl);
      const botY = this.worldToScreen(0, world.floorY).y;
      if (botY <= pL.y) return;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pL.x, botY);
      const segs = 40;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const wx = left + (right - left) * t;
        const wave = Math.sin(wx * 1.4 + world.time * 2.6) * 0.045 + Math.cos(wx * 2.7 - world.time * 1.9) * 0.025;
        const p = this.worldToScreen(wx, wl + wave);
        ctx.lineTo(p.x, p.y);
      }
      ctx.lineTo(pR.x, botY);
      ctx.closePath();

      if (!frontPass) {
        ctx.fillStyle = f.poolFill;
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = f.poolFill;
        ctx.fill();
        ctx.globalAlpha = 1;
        // Surface crest line
        ctx.strokeStyle = f.poolTop;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const wx = left + (right - left) * t;
          const wave = Math.sin(wx * 1.4 + world.time * 2.6) * 0.045 + Math.cos(wx * 2.7 - world.time * 1.9) * 0.025;
          const p = this.worldToScreen(wx, wl + wave);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawBody(ctx, world, b) {
      const mat = PS.MATERIALS[b.material] || PS.MATERIALS.steel;
      const p = this.worldToScreen(b.x, b.y);
      const s = this.cam.scale;
      const isSelected = this.selectedIds.has(b.id);
      const isHovered = this.hoverBodyId === b.id;

      // Skip offscreen
      if (
        p.x + b.radius * s < -40 || p.x - b.radius * s > this.width + 40 ||
        p.y + b.radius * s < -40 || p.y - b.radius * s > this.height + 40
      ) return;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-b.angle);

      // Build shape path
      const drawPath = () => {
        ctx.beginPath();
        if (b.shape === 'circle') {
          ctx.arc(0, 0, b.radius * s, 0, TWO_PI);
        } else if (b.gearProfile) {
          const prof = b.gearProfile;
          for (let i = 0; i < prof.length; i++) {
            const x = prof[i].x * s;
            const y = -prof[i].y * s;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
        } else {
          const lv = b.localVerts;
          for (let i = 0; i < lv.length; i++) {
            const x = lv[i].x * s;
            const y = -lv[i].y * s;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
        }
      };

      // Base fill (thermal heatmap overrides or procedural texture or custom color)
      drawPath();
      if (this.overlays.thermal) {
        const tn = clamp((b.temperature - 220) / 800, 0, 1);
        ctx.fillStyle = heatmapColor(tn);
        ctx.fill();
      } else if (b.customColor) {
        ctx.fillStyle = b.customColor;
        ctx.fill();
      } else if (this.overlays.textures) {
        const pat = PS.buildMaterialPattern(ctx, b.material);
        ctx.fillStyle = pat || mat.color;
        ctx.fill();
      } else {
        ctx.fillStyle = mat.color;
        ctx.fill();
      }

      // Blackbody thermal glow when body is very hot (> 560K)
      if (!this.overlays.thermal && b.temperature > 560) {
        const [r, g, bl] = blackbodyColor(b.temperature * 2.2);
        const alpha = clamp((b.temperature - 560) / 700, 0, 0.72);
        ctx.fillStyle = `rgba(${r},${g},${bl},${alpha})`;
        ctx.fill();
      }

      // Lighting bevel / glossy specular for realism
      if (this.overlays.bevels) {
        ctx.save();
        ctx.clip();
        if (b.shape === 'circle') {
          const r = b.radius * s;
          const grad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.08, 0, 0, r * 1.1);
          grad.addColorStop(0, 'rgba(255,255,255,0.28)');
          grad.addColorStop(0.55, 'rgba(255,255,255,0)');
          grad.addColorStop(1, 'rgba(0,0,0,0.34)');
          ctx.fillStyle = grad;
          ctx.fillRect(-r, -r, r * 2, r * 2);
        } else {
          const r = b.radius * s;
          const grad = ctx.createLinearGradient(-r * 0.6, -r * 0.9, r * 0.6, r * 0.9);
          grad.addColorStop(0, 'rgba(255,255,255,0.19)');
          grad.addColorStop(0.45, 'rgba(255,255,255,0)');
          grad.addColorStop(1, 'rgba(0,0,0,0.28)');
          ctx.fillStyle = grad;
          ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
        }
        // Subtle inner rim for glass/mirror
        if (mat.transparent) {
          drawPath();
          ctx.strokeStyle = 'rgba(220,248,255,0.42)';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Sleeping subtle desaturation tint
      if (this.overlays.sleepingTint && b.sleeping && !b.isStatic) {
        drawPath();
        ctx.fillStyle = 'rgba(10, 14, 22, 0.22)';
        ctx.fill();
      }

      // Rotation spoke / wheel hub / gear cutout / crack damage
      if (b.shape === 'circle') {
        const r = b.radius * s;
        if (b.isWheel) {
          // Tire rim & spokes
          ctx.fillStyle = '#5a6676';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.56, 0, TWO_PI);
          ctx.fill();
          ctx.strokeStyle = '#20262e';
          ctx.lineWidth = Math.max(1.5, r * 0.08);
          for (let k = 0; k < 5; k++) {
            const a = (k * TWO_PI) / 5;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
            ctx.stroke();
          }
          ctx.fillStyle = '#9aa8b8';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.16, 0, TWO_PI);
          ctx.fill();
        } else if (b.subType === 'balloon') {
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.beginPath();
          ctx.ellipse(-r * 0.3, -r * 0.32, r * 0.22, r * 0.36, -0.45, 0, TWO_PI);
          ctx.fill();
        } else {
          // Precision orientation line
          ctx.strokeStyle = 'rgba(255,255,255,0.34)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(r * 0.9, 0);
          ctx.stroke();
        }
      } else if (b.gearProfile) {
        const r = b.radius * s * 0.28;
        ctx.fillStyle = '#151b23';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = mat.edgeColor;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Magnetic dipole indicator (N red / S blue halves)
      if (b.magneticDipole !== 0) {
        const r = b.radius * s * 0.36;
        ctx.fillStyle = '#e04f4f';
        ctx.beginPath();
        ctx.rect(-r, -r * 0.45, r, r * 0.9);
        ctx.fill();
        ctx.fillStyle = '#4f90e0';
        ctx.beginPath();
        ctx.rect(0, -r * 0.45, r, r * 0.9);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.max(8, Math.round(r * 0.65))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('N', -r * 0.5, 0);
        ctx.fillText('S', r * 0.5, 0);
      }

      // Electrostatic charge marker (+ / -)
      if (b.charge !== 0) {
        ctx.fillStyle = b.charge > 0 ? '#ff6b6b' : '#58a6ff';
        ctx.font = 'bold 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.charge > 0 ? '+' : '-', 0, 0);
      }

      // Explosive pulsing fuse beacon
      if (b.isExplosive && b.fuseTimer >= 0) {
        const blink = Math.sin(world.time * 42) > 0;
        ctx.fillStyle = blink ? '#ffdd57' : '#ff3838';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, TWO_PI);
        ctx.fill();
      }

      // Thruster nozzle icon
      if (b.thruster !== 0) {
        const ang = -b.thrusterAngle;
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(-b.radius * s * 0.9, -4);
        ctx.lineTo(-b.radius * s * 1.2, -7);
        ctx.lineTo(-b.radius * s * 1.2, 7);
        ctx.lineTo(-b.radius * s * 0.9, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Fracture crack damage overlay
      if (b.damage > 0.15) {
        ctx.strokeStyle = 'rgba(15, 22, 30, 0.72)';
        ctx.lineWidth = 1.2;
        const r = b.radius * s * 0.65;
        ctx.beginPath();
        ctx.moveTo(-r * 0.4, -r * 0.3);
        ctx.lineTo(0, 0);
        ctx.lineTo(r * 0.5, -r * 0.2);
        if (b.damage > 0.45) {
          ctx.moveTo(0, 0);
          ctx.lineTo(r * 0.15, r * 0.55);
          ctx.moveTo(0, 0);
          ctx.lineTo(-r * 0.45, r * 0.35);
        }
        ctx.stroke();
      }

      // Conveyor direction chevrons
      if (b.conveyorSpeed !== 0 && b.shape === 'poly') {
        ctx.strokeStyle = 'rgba(255, 210, 96, 0.68)';
        ctx.lineWidth = 1.5;
        const dir = Math.sign(b.conveyorSpeed);
        const shift = ((world.time * b.conveyorSpeed * 18) % 24);
        const hw = (b.aabb.maxX - b.aabb.minX) * 0.35 * s;
        for (let x = -hw; x <= hw; x += 24) {
          const cx = x + shift;
          if (Math.abs(cx) > hw) continue;
          ctx.beginPath();
          ctx.moveTo(cx - dir * 5, -5);
          ctx.lineTo(cx + dir * 4, 0);
          ctx.lineTo(cx - dir * 5, 5);
          ctx.stroke();
        }
      }

      // Crisp border / selection highlight
      drawPath();
      if (isSelected) {
        ctx.strokeStyle = '#58a6ff';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      } else if (isHovered) {
        ctx.strokeStyle = 'rgba(130, 195, 255, 0.85)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.strokeStyle = b.isStatic ? '#506070' : mat.edgeColor;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      ctx.restore();
    }

    _drawJoints(ctx, world, pass) {
      for (let i = 0; i < world.joints.length; i++) {
        const j = world.joints[i];
        if (!j.visible) continue;
        const ba = j.bodyA ? world.getBodyById(j.bodyA) : null;
        const bb = j.bodyB ? world.getBodyById(j.bodyB) : null;
        const wa = ba ? world.localToWorld(ba, j.localA) : j.localA;
        const wb = bb ? world.localToWorld(bb, j.localB) : j.localB;
        const pa = this.worldToScreen(wa.x, wa.y);
        const pb = this.worldToScreen(wb.x, wb.y);

        const strokeCol = this.overlays.stress
          ? heatmapColor(j.stress)
          : j.color || (j.type === 'elastic' ? '#f59e0b' : j.type === 'rope' ? '#cbb08d' : '#9aa8b8');

        if (pass === 'back') {
          if (j.type === 'spring' || j.type === 'wheel' || j.type === 'elastic') {
            this._drawSpringCoil(ctx, pa, pb, j.type === 'wheel' ? 6 : 8, j.type === 'wheel' ? 5 : 7, strokeCol, j.type === 'wheel' ? 2 : 1.7);
          } else if (j.type === 'distance' || j.type === 'rope' || j.type === 'slider') {
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = j.type === 'distance' ? 3 : 1.7;
            if (j.type === 'rope') ctx.setLineDash([4, 2]);
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
            ctx.setLineDash([]);
          } else if (j.type === 'pulley' && j.pulleyAnchorA && j.pulleyAnchorB) {
            const aa = this.worldToScreen(j.pulleyAnchorA.x, j.pulleyAnchorA.y);
            const ab = this.worldToScreen(j.pulleyAnchorB.x, j.pulleyAnchorB.y);
            ctx.strokeStyle = '#d4bc94';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(aa.x, aa.y);
            ctx.lineTo(ab.x, ab.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
            ctx.fillStyle = '#5c6b7e';
            ctx.beginPath(); ctx.arc(aa.x, aa.y, 7, 0, TWO_PI); ctx.fill();
            ctx.beginPath(); ctx.arc(ab.x, ab.y, 7, 0, TWO_PI); ctx.fill();
          }
        } else {
          if (j.type === 'revolute' || j.type === 'weld' || j.type === 'wheel') {
            const r = j.type === 'revolute' ? 4.5 : 3.5;
            ctx.fillStyle = j.motorEnabled ? '#f59e0b' : j.type === 'weld' ? '#58a6ff' : '#cbd5e1';
            ctx.strokeStyle = '#0d1117';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(pa.x, pa.y, r, 0, TWO_PI);
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    }

    _drawSpringCoil(ctx, a, b, coils, amp, color, width) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 4) return;
      const nx = -dy / len;
      const ny = dx / len;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      const start = 0.14;
      const end = 0.86;
      ctx.lineTo(a.x + dx * start, a.y + dy * start);
      for (let i = 0; i < coils; i++) {
        const t = start + ((i + 0.5) / coils) * (end - start);
        const side = i % 2 === 0 ? 1 : -1;
        ctx.lineTo(a.x + dx * t + nx * amp * side, a.y + dy * t + ny * amp * side);
      }
      ctx.lineTo(a.x + dx * end, a.y + dy * end);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    _drawSoftBodies(ctx, world) {
      for (const sb of world.softBodies) {
        const pts = sb.points;
        if (pts.length < 3) continue;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const p0 = this.worldToScreen(pts[i].x, pts[i].y);
          const p1 = this.worldToScreen(pts[(i + 1) % pts.length].x, pts[(i + 1) % pts.length].y);
          const mx = (p0.x + p1.x) * 0.5;
          const my = (p0.y + p1.y) * 0.5;
          if (i === 0) {
            const pPrev = this.worldToScreen(pts[pts.length - 1].x, pts[pts.length - 1].y);
            ctx.moveTo((pPrev.x + p0.x) * 0.5, (pPrev.y + p0.y) * 0.5);
          }
          ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
        }
        ctx.closePath();
        ctx.fillStyle = sb.color + '88';
        ctx.fill();
        ctx.strokeStyle = sb.color;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawCloths(ctx, world) {
      for (const cl of world.cloths) {
        ctx.save();
        ctx.strokeStyle = cl.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (const lk of cl.links) {
          if (lk.broken) continue;
          const pa = this.worldToScreen(cl.points[lk.a].x, cl.points[lk.a].y);
          const pb = this.worldToScreen(cl.points[lk.b].x, cl.points[lk.b].y);
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
        }
        ctx.stroke();
        // Pin markers
        ctx.fillStyle = '#e6edf5';
        for (const pt of cl.points) {
          if (!pt.pinned) continue;
          const sp = this.worldToScreen(pt.x, pt.y);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 3.2, 0, TWO_PI);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _drawFluidParticles(ctx, world) {
      const s = this.cam.scale;
      const rPx = Math.max(4, s * 0.22);
      ctx.save();
      for (let i = 0; i < world.fluidParticles.length; i++) {
        const p = world.fluidParticles[i];
        const ft = PS.FLUID_TYPES[p.type] || PS.FLUID_TYPES.water;
        const sp = this.worldToScreen(p.x, p.y);
        ctx.fillStyle = ft.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rPx, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawLasers(ctx, world) {
      // Beams
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const seg of world.laserSegments) {
        const p1 = this.worldToScreen(seg.x1, seg.y1);
        const p2 = this.worldToScreen(seg.x2, seg.y2);
        const col = seg.color === 'white' ? '#f4f9ff' : seg.color === 'red' ? '#ff4444' : seg.color === 'green' ? '#38f06a' : seg.color === 'blue' ? '#38c6ff' : seg.color;
        ctx.strokeStyle = col;
        ctx.globalAlpha = clamp(0.28 * seg.power, 0.08, 0.35);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        ctx.globalAlpha = clamp(0.95 * seg.power, 0.2, 1);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      ctx.restore();

      // Emitter housings
      for (const l of world.lasers) {
        const sp = this.worldToScreen(l.x, l.y);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(-l.angle);
        ctx.fillStyle = '#2c3644';
        ctx.strokeStyle = '#9aa8b8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-14, -7, 22, 14, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = l.enabled ? '#4ade80' : '#ef4444';
        ctx.beginPath();
        ctx.arc(8, 0, 3.2, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawFxParticles(ctx, world) {
      const s = this.cam.scale;
      ctx.save();
      for (let i = 0; i < world.fxParticles.length; i++) {
        const p = world.fxParticles[i];
        const alpha = clamp(p.life / p.maxLife, 0, 1);
        const sp = this.worldToScreen(p.x, p.y);
        const r = Math.max(1.5, p.size * s);
        if (p.kind === 'fire') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(255, ${Math.round(90 + 140 * alpha)}, 25, ${alpha * 0.8})`;
        } else if (p.kind === 'smoke') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = `rgba(75, 82, 92, ${alpha * 0.45})`;
        } else if (p.kind === 'ember' || p.kind === 'spark') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = p.color || `rgba(255, 220, 120, ${alpha})`;
        } else if (p.kind === 'bubble') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = p.color || `rgba(180, 230, 255, ${alpha * 0.7})`;
        } else {
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = p.color || `rgba(180, 185, 195, ${alpha})`;
        }
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r * (p.kind === 'smoke' ? 2.0 - alpha : 1), 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawShockwaves(ctx, world) {
      const s = this.cam.scale;
      for (const sw of world.shockwaves) {
        const sp = this.worldToScreen(sw.x, sw.y);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 230, 175, ${sw.alpha * 0.75})`;
        ctx.lineWidth = 3.5 * sw.alpha + 1;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sw.r * s, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawGrabSpring(ctx, world) {
      const b = world.getBodyById(world.grabSpring.bodyId);
      if (!b) return;
      const anchor = world.localToWorld(b, world.grabSpring.localAnchor);
      const pa = this.worldToScreen(anchor.x, anchor.y);
      const pt = this.worldToScreen(world.grabSpring.target.x, world.grabSpring.target.y);
      this._drawSpringCoil(ctx, pa, pt, 7, 5, '#58a6ff', 1.8);
      ctx.fillStyle = '#58a6ff';
      ctx.beginPath(); ctx.arc(pa.x, pa.y, 4, 0, TWO_PI); ctx.fill();
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 4, 0, TWO_PI); ctx.fill();
    }

    _drawBodyOverlays(ctx, world) {
      const s = this.cam.scale;
      for (const b of world.bodies) {
        if (b.isStatic) continue;
        const p = this.worldToScreen(b.x, b.y);
        if (this.overlays.aabb) {
          const tl = this.worldToScreen(b.aabb.minX, b.aabb.maxY);
          const br = this.worldToScreen(b.aabb.maxX, b.aabb.minY);
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
          ctx.lineWidth = 1;
          ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
        }
        if (this.overlays.com) {
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x - 5, p.y); ctx.lineTo(p.x + 5, p.y);
          ctx.moveTo(p.x, p.y - 5); ctx.lineTo(p.x, p.y + 5);
          ctx.stroke();
        }
        if (this.overlays.velocity) {
          const spd = Math.hypot(b.vx, b.vy);
          if (spd > 0.15) {
            const vx = b.vx * 0.25 * s;
            const vy = -b.vy * 0.25 * s;
            this._drawArrow(ctx, p.x, p.y, p.x + vx, p.y + vy, '#38bdf8', 1.8);
          }
        }
      }
    }

    _drawContacts(ctx, world) {
      for (const m of world.contacts) {
        for (const cp of m.points) {
          const sp = this.worldToScreen(cp.x, cp.y);
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath(); ctx.arc(sp.x, sp.y, 3.2, 0, TWO_PI); ctx.fill();
          this._drawArrow(ctx, sp.x, sp.y, sp.x + m.nx * 18, sp.y - m.ny * 18, '#fb7185', 1.2);
        }
      }
    }

    _drawArrow(ctx, x1, y1, x2, y2, color, width) {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 7 * Math.cos(ang - 0.45), y2 - 7 * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - 7 * Math.cos(ang + 0.45), y2 - 7 * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawMeasurements(ctx, world) {
      for (const m of world.measurements) {
        const a = this.worldToScreen(m.x1, m.y1);
        const b = this.worldToScreen(m.x2, m.y2);
        const dist = Math.hypot(m.x2 - m.x1, m.y2 - m.y1);
        const angDeg = ((Math.atan2(m.y2 - m.y1, m.x2 - m.x1) * 180) / Math.PI).toFixed(1);
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(a.x, a.y, 3.5, 0, TWO_PI); ctx.fill();
        ctx.beginPath(); ctx.arc(b.x, b.y, 3.5, 0, TWO_PI); ctx.fill();
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5 - 10;
        const txt = `${dist.toFixed(2)} m  (${angDeg} deg)`;
        ctx.font = '11px "JetBrains Mono", monospace';
        const tw = ctx.measureText(txt).width + 10;
        ctx.fillStyle = 'rgba(13, 17, 23, 0.88)';
        ctx.fillRect(mx - tw / 2, my - 9, tw, 17);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        ctx.strokeRect(mx - tw / 2, my - 9, tw, 17);
        ctx.fillStyle = '#e6f4ff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, mx, my);
        ctx.restore();
      }
    }

    _drawToolPreview(ctx, world, pv) {
      ctx.save();
      const s = this.cam.scale;
      if (pv.type === 'box') {
        const a = this.worldToScreen(pv.x1, pv.y1);
        const b = this.worldToScreen(pv.x2, pv.y2);
        ctx.fillStyle = 'rgba(88, 166, 255, 0.16)';
        ctx.strokeStyle = '#58a6ff';
        ctx.lineWidth = 1.6;
        ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      } else if (pv.type === 'circle') {
        const a = this.worldToScreen(pv.x1, pv.y1);
        const r = Math.hypot(pv.x2 - pv.x1, pv.y2 - pv.y1) * s;
        ctx.fillStyle = 'rgba(88, 166, 255, 0.16)';
        ctx.strokeStyle = '#58a6ff';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(a.x, a.y, Math.max(4, r), 0, TWO_PI); ctx.fill(); ctx.stroke();
      } else if (pv.type === 'slice') {
        const a = this.worldToScreen(pv.x1, pv.y1);
        const b = this.worldToScreen(pv.x2, pv.y2);
        ctx.strokeStyle = '#ff5a5f';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      } else if (pv.type === 'slingshot') {
        const a = this.worldToScreen(pv.x1, pv.y1);
        const b = this.worldToScreen(pv.x2, pv.y2);
        const vx = (pv.x1 - pv.x2) * 3.8;
        const vy = (pv.y1 - pv.y2) * 3.8;
        this._drawArrow(ctx, a.x, a.y, a.x + (a.x - b.x) * 0.85, a.y + (a.y - b.y) * 0.85, '#f59e0b', 2);
        // Predicted parabolic trajectory arc
        if (this.overlays.trajectory) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.72)';
          for (let i = 1; i <= 18; i++) {
            const t = i * 0.08;
            const px = pv.x1 + vx * t + 0.5 * world.gravity.x * t * t;
            const py = pv.y1 + vy * t + 0.5 * world.gravity.y * t * t;
            const sp = this.worldToScreen(px, py);
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, Math.max(1.8, 3.6 - i * 0.1), 0, TWO_PI);
            ctx.fill();
          }
        }
      } else if (pv.type === 'line') {
        const a = this.worldToScreen(pv.x1, pv.y1);
        const b = this.worldToScreen(pv.x2, pv.y2);
        ctx.strokeStyle = pv.color || '#38bdf8';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      } else if (pv.type === 'freehand' && pv.points && pv.points.length > 1) {
        ctx.strokeStyle = '#58a6ff';
        ctx.fillStyle = 'rgba(88, 166, 255, 0.15)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        pv.points.forEach((pt, idx) => {
          const sp = this.worldToScreen(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawScaleBar(ctx) {
      const targetPx = 100;
      const rawM = targetPx / this.cam.scale;
      const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
      let best = steps[0];
      for (const st of steps) {
        if (Math.abs(st - rawM) < Math.abs(best - rawM)) best = st;
      }
      const barPx = best * this.cam.scale;
      const x = 76;
      const y = this.height - 52;
      ctx.save();
      ctx.strokeStyle = 'rgba(200, 218, 240, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x, y);
      ctx.lineTo(x + barPx, y);
      ctx.lineTo(x + barPx, y - 5);
      ctx.stroke();
      ctx.fillStyle = 'rgba(200, 218, 240, 0.72)';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(fmtSI(best, 'm', best < 1 ? 1 : 0), x + barPx * 0.5, y - 8);
      ctx.restore();
    }
  }

  PS.PhysicsRenderer = PhysicsRenderer;
})(window);

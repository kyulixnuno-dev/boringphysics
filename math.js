/**
 * CONTINUUM Physics Lab - Core Math, Geometry, and Polygon Utilities
 * All calculations use SI units (meters, kilograms, seconds, radians).
 */
(function (global) {
  'use strict';

  const PS = (global.PS = global.PS || {});

  const EPS = 1e-8;
  const TWO_PI = Math.PI * 2;

  const Vec2 = {
    create: (x = 0, y = 0) => ({ x, y }),
    clone: (a) => ({ x: a.x, y: a.y }),
    add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
    sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
    scale: (a, s) => ({ x: a.x * s, y: a.y * s }),
    dot: (a, b) => a.x * b.x + a.y * b.y,
    cross: (a, b) => a.x * b.y - a.y * b.x,
    crossSV: (s, v) => ({ x: -s * v.y, y: s * v.x }),
    crossVS: (v, s) => ({ x: s * v.y, y: -s * v.x }),
    lenSq: (a) => a.x * a.x + a.y * a.y,
    len: (a) => Math.hypot(a.x, a.y),
    distSq: (a, b) => {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      return dx * dx + dy * dy;
    },
    dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
    norm: (a) => {
      const l = Math.hypot(a.x, a.y);
      return l > EPS ? { x: a.x / l, y: a.y / l } : { x: 0, y: 0 };
    },
    perp: (a) => ({ x: -a.y, y: a.x }),
    perpCW: (a) => ({ x: a.y, y: -a.x }),
    rotate: (a, angle) => {
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
    },
    rotCS: (a, c, s) => ({ x: a.x * c - a.y * s, y: a.x * s + a.y * c }),
    lerp: (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }),
    neg: (a) => ({ x: -a.x, y: -a.y }),
    min: (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }),
    max: (a, b) => ({ x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) }),
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    proj: (a, b) => {
      const d = b.x * b.x + b.y * b.y;
      if (d < EPS) return { x: 0, y: 0 };
      const k = (a.x * b.x + a.y * b.y) / d;
      return { x: b.x * k, y: b.y * k };
    },
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // Deterministic seeded PRNG (Mulberry32)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Signed polygon area (CCW positive in standard y-up; in y-down screen coords CW is positive)
  function polygonSignedArea(verts) {
    let sum = 0;
    const n = verts.length;
    for (let i = 0; i < n; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      sum += a.x * b.y - b.x * a.y;
    }
    return 0.5 * sum;
  }

  function polygonArea(verts) {
    return Math.abs(polygonSignedArea(verts));
  }

  function ensureCCW(verts) {
    const out = verts.map((v) => ({ x: v.x, y: v.y }));
    if (polygonSignedArea(out) < 0) {
      out.reverse();
    }
    return out;
  }

  function polygonCentroid(verts) {
    const n = verts.length;
    if (n === 0) return { x: 0, y: 0 };
    if (n === 1) return { x: verts[0].x, y: verts[0].y };
    if (n === 2) return { x: (verts[0].x + verts[1].x) * 0.5, y: (verts[0].y + verts[1].y) * 0.5 };
    let cx = 0;
    let cy = 0;
    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      const cross = a.x * b.y - b.x * a.y;
      cx += (a.x + b.x) * cross;
      cy += (a.y + b.y) * cross;
      area2 += cross;
    }
    if (Math.abs(area2) < EPS) {
      let sx = 0;
      let sy = 0;
      for (let i = 0; i < n; i++) {
        sx += verts[i].x;
        sy += verts[i].y;
      }
      return { x: sx / n, y: sy / n };
    }
    const inv = 1 / (3 * area2);
    return { x: cx * inv, y: cy * inv };
  }

  // Exact polygon moment of inertia around its centroid given density (or mass)
  function polygonInertiaAboutOrigin(verts, mass) {
    const n = verts.length;
    if (n < 3) return Math.max(0.01, mass * 0.1);
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      const cross = Math.abs(a.x * b.y - b.x * a.y);
      const term =
        a.x * a.x +
        a.x * b.x +
        b.x * b.x +
        a.y * a.y +
        a.y * b.y +
        b.y * b.y;
      num += cross * term;
      den += cross;
    }
    if (den < EPS) return Math.max(0.01, mass * 0.1);
    return (mass / 6) * (num / den);
  }

  function centerPolygon(verts) {
    const ccw = ensureCCW(verts);
    const c = polygonCentroid(ccw);
    const local = ccw.map((v) => ({ x: v.x - c.x, y: v.y - c.y }));
    return { local, centroid: c };
  }

  function computeNormals(verts) {
    const n = verts.length;
    const normals = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % n];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      // Outward normal for CCW polygon in y-up world: (ey, -ex)
      const l = Math.hypot(ex, ey);
      normals[i] = l > EPS ? { x: ey / l, y: -ex / l } : { x: 0, y: 1 };
    }
    return normals;
  }

  // Convex hull via Andrew's monotone chain (returns CCW vertices)
  function convexHull(points) {
    if (points.length <= 2) return points.map((p) => ({ x: p.x, y: p.y }));
    const pts = points
      .map((p) => ({ x: p.x, y: p.y }))
      .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

    const unique = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      if (Vec2.distSq(pts[i], unique[unique.length - 1]) > 1e-6) {
        unique.push(pts[i]);
      }
    }
    if (unique.length < 3) return unique;

    const lower = [];
    for (let i = 0; i < unique.length; i++) {
      const p = unique[i];
      while (lower.length >= 2) {
        const a = lower[lower.length - 2];
        const b = lower[lower.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) <= 0) {
          lower.pop();
        } else break;
      }
      lower.push(p);
    }

    const upper = [];
    for (let i = unique.length - 1; i >= 0; i--) {
      const p = unique[i];
      while (upper.length >= 2) {
        const a = upper[upper.length - 2];
        const b = upper[upper.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) <= 0) {
          upper.pop();
        } else break;
      }
      upper.push(p);
    }

    lower.pop();
    upper.pop();
    return ensureCCW(lower.concat(upper));
  }

  // Simplify polyline using Ramer-Douglas-Peucker
  function simplifyPolyline(pts, epsilon) {
    if (pts.length <= 2) return pts.slice();
    let maxDist = 0;
    let index = 0;
    const first = pts[0];
    const last = pts[pts.length - 1];
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const len = Math.hypot(dx, dy);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const d =
        len > EPS
          ? Math.abs(dy * p.x - dx * p.y + last.x * first.y - last.y * first.x) / len
          : Vec2.dist(p, first);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (maxDist > epsilon) {
      const left = simplifyPolyline(pts.slice(0, index + 1), epsilon);
      const right = simplifyPolyline(pts.slice(index), epsilon);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  // Clip convex polygon against a half-plane: dot(n, p - p0) >= 0 (keeps positive side)
  function clipPolygonHalfPlane(verts, p0, n) {
    const out = [];
    const len = verts.length;
    if (len === 0) return out;
    let prev = verts[len - 1];
    let prevD = (prev.x - p0.x) * n.x + (prev.y - p0.y) * n.y;
    for (let i = 0; i < len; i++) {
      const curr = verts[i];
      const currD = (curr.x - p0.x) * n.x + (curr.y - p0.y) * n.y;
      if (currD >= 0) {
        if (prevD < 0) {
          const t = prevD / (prevD - currD);
          out.push({ x: prev.x + (curr.x - prev.x) * t, y: prev.y + (curr.y - prev.y) * t });
        }
        out.push({ x: curr.x, y: curr.y });
      } else if (prevD >= 0) {
        const t = prevD / (prevD - currD);
        out.push({ x: prev.x + (curr.x - prev.x) * t, y: prev.y + (curr.y - prev.y) * t });
      }
      prev = curr;
      prevD = currD;
    }
    return out;
  }

  // Split a convex polygon along infinite line passing through a -> b
  function splitPolygonByLine(verts, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy);
    if (l < EPS) return null;
    const nPos = { x: -dy / l, y: dx / l };
    const nNeg = { x: dy / l, y: -dx / l };
    const left = clipPolygonHalfPlane(verts, a, nPos);
    const right = clipPolygonHalfPlane(verts, a, nNeg);
    if (left.length < 3 || right.length < 3) return null;
    const aL = polygonArea(left);
    const aR = polygonArea(right);
    if (aL < 0.004 || aR < 0.004) return null;
    return [ensureCCW(left), ensureCCW(right)];
  }

  function pointInPolygon(p, verts) {
    let inside = false;
    for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
      const a = verts[i];
      const b = verts[j];
      const intersect =
        a.y > p.y !== b.y > p.y &&
        p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y + 1e-12) + a.x;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function closestPointOnSegment(p, a, b) {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < EPS) return { x: a.x, y: a.y, t: 0 };
    const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq, 0, 1);
    return { x: a.x + abx * t, y: a.y + aby * t, t };
  }

  function segmentSegmentIntersection(a1, a2, b1, b2) {
    const dax = a2.x - a1.x;
    const day = a2.y - a1.y;
    const dbx = b2.x - b1.x;
    const dby = b2.y - b1.y;
    const denom = dax * dby - day * dbx;
    if (Math.abs(denom) < EPS) return null;
    const dx = b1.x - a1.x;
    const dy = b1.y - a1.y;
    const t = (dx * dby - dy * dbx) / denom;
    const u = (dx * day - dy * dax) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      return { x: a1.x + dax * t, y: a1.y + day * t, t, u };
    }
    return null;
  }

  function raySegmentIntersection(ro, rd, a, b) {
    const v1x = ro.x - a.x;
    const v1y = ro.y - a.y;
    const v2x = b.x - a.x;
    const v2y = b.y - a.y;
    const v3x = -rd.y;
    const v3y = rd.x;
    const dot = v2x * v3x + v2y * v3y;
    if (Math.abs(dot) < EPS) return null;
    const t1 = (v2x * v1y - v2y * v1x) / dot;
    const t2 = (v1x * v3x + v1y * v3y) / dot;
    if (t1 >= 1e-4 && t2 >= 0 && t2 <= 1) {
      const len = Math.hypot(v2x, v2y);
      let nx = v2y / len;
      let ny = -v2x / len;
      if (nx * rd.x + ny * rd.y > 0) {
        nx = -nx;
        ny = -ny;
      }
      return { t: t1, x: ro.x + rd.x * t1, y: ro.y + rd.y * t1, nx, ny };
    }
    return null;
  }

  function rayCircleIntersection(ro, rd, cx, cy, r) {
    const ox = ro.x - cx;
    const oy = ro.y - cy;
    const b = ox * rd.x + oy * rd.y;
    const c = ox * ox + oy * oy - r * r;
    const disc = b * b - c;
    if (disc < 0) return null;
    const sq = Math.sqrt(disc);
    let t = -b - sq;
    let entering = true;
    if (t < 1e-4) {
      t = -b + sq;
      entering = false;
    }
    if (t < 1e-4) return null;
    const x = ro.x + rd.x * t;
    const y = ro.y + rd.y * t;
    let nx = (x - cx) / r;
    let ny = (y - cy) / r;
    if (nx * rd.x + ny * rd.y > 0) {
      nx = -nx;
      ny = -ny;
    }
    return { t, x, y, nx, ny, entering };
  }

  // Shape builders (return local CCW vertices centered at origin)
  function makeBoxVerts(w, h) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    return [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ];
  }

  function makeRegularPolyVerts(sides, radius, rot = 0) {
    const verts = [];
    for (let i = 0; i < sides; i++) {
      const a = rot + (TWO_PI * i) / sides;
      verts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
    }
    return ensureCCW(verts);
  }

  function makeTriangleVerts(w, h) {
    const raw = [
      { x: -w * 0.5, y: -h * 0.4 },
      { x: w * 0.5, y: -h * 0.4 },
      { x: 0, y: h * 0.6 },
    ];
    return centerPolygon(raw).local;
  }

  function makeRampVerts(w, h, flip = false) {
    const raw = flip
      ? [
          { x: -w * 0.5, y: -h * 0.5 },
          { x: w * 0.5, y: -h * 0.5 },
          { x: -w * 0.5, y: h * 0.5 },
        ]
      : [
          { x: -w * 0.5, y: -h * 0.5 },
          { x: w * 0.5, y: -h * 0.5 },
          { x: w * 0.5, y: h * 0.5 },
        ];
    return centerPolygon(raw).local;
  }

  function makeGearVerts(teeth, outerR, innerR) {
    // Represented as convex hull approximation for collision plus detailed render profile
    const profile = [];
    const step = TWO_PI / teeth;
    for (let i = 0; i < teeth; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 0.18;
      const a2 = a0 + step * 0.42;
      const a3 = a0 + step * 0.60;
      profile.push({ x: Math.cos(a0) * innerR, y: Math.sin(a0) * innerR });
      profile.push({ x: Math.cos(a1) * outerR, y: Math.sin(a1) * outerR });
      profile.push({ x: Math.cos(a2) * outerR, y: Math.sin(a2) * outerR });
      profile.push({ x: Math.cos(a3) * innerR, y: Math.sin(a3) * innerR });
    }
    return { profile, hull: makeRegularPolyVerts(Math.min(16, Math.max(8, teeth)), outerR * 0.94) };
  }

  // Approximate blackbody radiation color (1000K..10000K) for thermal glow
  function blackbodyColor(tempK) {
    const t = clamp(tempK, 500, 10000) / 100;
    let r, g, b;
    if (t <= 66) {
      r = 255;
      g = 99.4708025861 * Math.log(t) - 161.1195681661;
      b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    } else {
      r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
      g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
      b = 255;
    }
    return [
      clamp(Math.round(r), 0, 255),
      clamp(Math.round(g), 0, 255),
      clamp(Math.round(b), 0, 255),
    ];
  }

  // Stress/heatmap color ramp (0 = cool blue, 0.5 = green/yellow, 1 = crimson red)
  function heatmapColor(t) {
    const u = clamp(t, 0, 1);
    if (u < 0.25) {
      const k = u / 0.25;
      return `rgb(${Math.round(lerp(28, 34, k))}, ${Math.round(lerp(110, 211, k))}, ${Math.round(lerp(235, 238, k))})`;
    }
    if (u < 0.5) {
      const k = (u - 0.25) / 0.25;
      return `rgb(${Math.round(lerp(34, 74, k))}, ${Math.round(lerp(211, 222, k))}, ${Math.round(lerp(238, 128, k))})`;
    }
    if (u < 0.75) {
      const k = (u - 0.5) / 0.25;
      return `rgb(${Math.round(lerp(74, 250, k))}, ${Math.round(lerp(222, 204, k))}, ${Math.round(lerp(128, 21, k))})`;
    }
    const k = (u - 0.75) / 0.25;
    return `rgb(${Math.round(lerp(250, 239, k))}, ${Math.round(lerp(204, 68, k))}, ${Math.round(lerp(21, 68, k))})`;
  }

  // SI formatting helpers
  function fmtSI(val, unit, digits = 2) {
    if (!Number.isFinite(val)) return `0 ${unit}`;
    const abs = Math.abs(val);
    if (abs === 0) return `0.${'0'.repeat(digits)} ${unit}`;
    if (abs >= 1e9) return `${(val / 1e9).toFixed(digits)} G${unit}`;
    if (abs >= 1e6) return `${(val / 1e6).toFixed(digits)} M${unit}`;
    if (abs >= 1e3) return `${(val / 1e3).toFixed(digits)} k${unit}`;
    if (abs < 1e-2 && abs > 0) return `${(val * 1e3).toFixed(digits)} m${unit}`;
    return `${val.toFixed(digits)} ${unit}`;
  }

  PS.EPS = EPS;
  PS.TWO_PI = TWO_PI;
  PS.Vec2 = Vec2;
  PS.clamp = clamp;
  PS.lerp = lerp;
  PS.smoothstep = smoothstep;
  PS.mulberry32 = mulberry32;
  PS.polygonSignedArea = polygonSignedArea;
  PS.polygonArea = polygonArea;
  PS.ensureCCW = ensureCCW;
  PS.polygonCentroid = polygonCentroid;
  PS.polygonInertiaAboutOrigin = polygonInertiaAboutOrigin;
  PS.centerPolygon = centerPolygon;
  PS.computeNormals = computeNormals;
  PS.convexHull = convexHull;
  PS.simplifyPolyline = simplifyPolyline;
  PS.clipPolygonHalfPlane = clipPolygonHalfPlane;
  PS.splitPolygonByLine = splitPolygonByLine;
  PS.pointInPolygon = pointInPolygon;
  PS.closestPointOnSegment = closestPointOnSegment;
  PS.segmentSegmentIntersection = segmentSegmentIntersection;
  PS.raySegmentIntersection = raySegmentIntersection;
  PS.rayCircleIntersection = rayCircleIntersection;
  PS.makeBoxVerts = makeBoxVerts;
  PS.makeRegularPolyVerts = makeRegularPolyVerts;
  PS.makeTriangleVerts = makeTriangleVerts;
  PS.makeRampVerts = makeRampVerts;
  PS.makeGearVerts = makeGearVerts;
  PS.blackbodyColor = blackbodyColor;
  PS.heatmapColor = heatmapColor;
  PS.fmtSI = fmtSI;
})(window);

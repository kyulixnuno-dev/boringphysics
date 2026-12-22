/**
 * CONTINUUM Physics Lab - Physically Calibrated Material Library
 * Includes 16 real-world materials with SI densities, friction, restitution,
 * fracture toughness, thermal properties, optical IOR, magnetic response,
 * and procedural Canvas 2D textures (zero external images).
 */
(function (global) {
  'use strict';
  const PS = (global.PS = global.PS || {});

  const MATERIALS = {
    steel: {
      id: 'steel',
      name: 'Carbon Steel',
      category: 'Metal',
      density: 7.85,          // scaled kg/m^2 (real 7850 kg/m^3 at ~1mm..1m slab ratio)
      realDensity: 7850,
      staticFriction: 0.74,
      kineticFriction: 0.57,
      restitution: 0.38,
      rollingResistance: 0.004,
      toughness: 180,         // high fracture threshold (MPa-proxy)
      fracturable: false,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 1811,         // K
      thermalCond: 50,
      specificHeat: 0.49,
      ferromagnetic: true,
      conductive: true,
      ior: 0,
      reflective: 0.82,
      transparent: false,
      acoustic: 'metal',
      color: '#7e8a98',
      edgeColor: '#b7c3d0',
      darkColor: '#48525e',
      pattern: 'brushed',
    },
    aluminum: {
      id: 'aluminum',
      name: 'Aluminum 6061',
      category: 'Metal',
      density: 2.7,
      realDensity: 2700,
      staticFriction: 0.61,
      kineticFriction: 0.47,
      restitution: 0.46,
      rollingResistance: 0.005,
      toughness: 120,
      fracturable: false,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 933,
      thermalCond: 167,
      specificHeat: 0.9,
      ferromagnetic: false,
      conductive: true,
      ior: 0,
      reflective: 0.88,
      transparent: false,
      acoustic: 'metal',
      color: '#aeb9c4',
      edgeColor: '#dde5ed',
      darkColor: '#737f8c',
      pattern: 'brushed',
    },
    copper: {
      id: 'copper',
      name: 'Copper',
      category: 'Metal',
      density: 8.96,
      realDensity: 8960,
      staticFriction: 0.55,
      kineticFriction: 0.42,
      restitution: 0.34,
      rollingResistance: 0.005,
      toughness: 130,
      fracturable: false,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 1358,
      thermalCond: 401,
      specificHeat: 0.385,
      ferromagnetic: false,
      conductive: true,
      ior: 0,
      reflective: 0.85,
      transparent: false,
      acoustic: 'copper',
      color: '#b8734b',
      edgeColor: '#e4a47b',
      darkColor: '#744026',
      pattern: 'brushed',
    },
    gold: {
      id: 'gold',
      name: 'Gold (24k)',
      category: 'Metal',
      density: 19.32,
      realDensity: 19320,
      staticFriction: 0.5,
      kineticFriction: 0.36,
      restitution: 0.18,
      rollingResistance: 0.007,
      toughness: 95,
      fracturable: false,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 1337,
      thermalCond: 318,
      specificHeat: 0.129,
      ferromagnetic: false,
      conductive: true,
      ior: 0,
      reflective: 0.92,
      transparent: false,
      acoustic: 'metal',
      color: '#d4a63a',
      edgeColor: '#f7d674',
      darkColor: '#8d6616',
      pattern: 'brushed',
    },
    tungsten: {
      id: 'tungsten',
      name: 'Tungsten',
      category: 'Metal',
      density: 19.25,
      realDensity: 19250,
      staticFriction: 0.48,
      kineticFriction: 0.38,
      restitution: 0.28,
      rollingResistance: 0.003,
      toughness: 260,
      fracturable: false,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 3695,
      thermalCond: 173,
      specificHeat: 0.134,
      ferromagnetic: false,
      conductive: true,
      ior: 0,
      reflective: 0.72,
      transparent: false,
      acoustic: 'metal',
      color: '#4e545c',
      edgeColor: '#7e8692',
      darkColor: '#2c3036',
      pattern: 'crosshatch',
    },
    oak: {
      id: 'oak',
      name: 'Oak Wood',
      category: 'Organic',
      density: 0.75,
      realDensity: 750,
      staticFriction: 0.62,
      kineticFriction: 0.48,
      restitution: 0.32,
      rollingResistance: 0.015,
      toughness: 24,
      fracturable: true,
      flammable: true,
      ignitionTemp: 573,
      meltTemp: 9999,
      thermalCond: 0.17,
      specificHeat: 1.7,
      ferromagnetic: false,
      conductive: false,
      ior: 0,
      reflective: 0,
      transparent: false,
      acoustic: 'wood',
      color: '#9c6e44',
      edgeColor: '#c99a6b',
      darkColor: '#634125',
      pattern: 'wood',
    },
    balsa: {
      id: 'balsa',
      name: 'Balsa Wood',
      category: 'Organic',
      density: 0.22,
      realDensity: 160,
      staticFriction: 0.65,
      kineticFriction: 0.52,
      restitution: 0.28,
      rollingResistance: 0.022,
      toughness: 8,
      fracturable: true,
      flammable: true,
      ignitionTemp: 523,
      meltTemp: 9999,
      thermalCond: 0.055,
      specificHeat: 1.5,
      ferromagnetic: false,
      conductive: false,
      ior: 0,
      reflective: 0,
      transparent: false,
      acoustic: 'wood',
      color: '#cfa97a',
      edgeColor: '#ebd0aa',
      darkColor: '#99754d',
      pattern: 'wood',
    },
    cork: {
      id: 'cork',
      name: 'Cork',
      category: 'Organic',
      density: 0.24,
      realDensity: 240,
      staticFriction: 0.85,
      kineticFriction: 0.72,
      restitution: 0.42,
      rollingResistance: 0.028,
      toughness: 14,
      fracturable: false,
      flammable: true,
      ignitionTemp: 590,
      meltTemp: 9999,
      thermalCond: 0.04,
      specificHeat: 1.9,
      ferromagnetic: false,
      conductive: false,
      ior: 0,
      reflective: 0,
      transparent: false,
      acoustic: 'rubber',
      color: '#b58d63',
      edgeColor: '#d9b58d',
      darkColor: '#7a593a',
      pattern: 'speckle',
    },
    rubber: {
      id: 'rubber',
      name: 'Vulcanized Rubber',
      category: 'Polymer',
      density: 1.15,
      realDensity: 1150,
      staticFriction: 1.05,
      kineticFriction: 0.88,
      restitution: 0.84,
      rollingResistance: 0.02,
      toughness: 95,
      fracturable: false,
      flammable: true,
      ignitionTemp: 620,
      meltTemp: 9999,
      thermalCond: 0.16,
      specificHeat: 2.0,
      ferromagnetic: false,
      conductive: false,
      ior: 0,
      reflective: 0,
      transparent: false,
      acoustic: 'rubber',
      color: '#343942',
      edgeColor: '#5c6472',
      darkColor: '#1d2026',
      pattern: 'tread',
    },
    concrete: {
      id: 'concrete',
      name: 'Concrete',
      category: 'Mineral',
      density: 2.4,
      realDensity: 2400,
      staticFriction: 0.82,
      kineticFriction: 0.68,
      restitution: 0.12,
      rollingResistance: 0.018,
      toughness: 30,
      fracturable: true,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 1700,
      thermalCond: 1.7,
      specificHeat: 0.88,
      ferromagnetic: false,
      conductive: false,
      ior: 0,
      reflective: 0,
      transparent: false,
      acoustic: 'stone',
      color: '#7c8085',
      edgeColor: '#a6abb2',
      darkColor: '#51555a',
      pattern: 'concrete',
    },
    granite: {
      id: 'granite',
      name: 'Granite',
      category: 'Mineral',
      density: 2.75,
      realDensity: 2750,
      staticFriction: 0.72,
      kineticFriction: 0.58,
      restitution: 0.18,
      rollingResistance: 0.012,
      toughness: 52,
      fracturable: true,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 1500,
      thermalCond: 2.8,
      specificHeat: 0.79,
      ferromagnetic: false,
      conductive: false,
      ior: 0,
      reflective: 0,
      transparent: false,
      acoustic: 'stone',
      color: '#636870',
      edgeColor: '#8f96a0',
      darkColor: '#3c4046',
      pattern: 'granite',
    },
    glass: {
      id: 'glass',
      name: 'Borosilicate Glass',
      category: 'Optical',
      density: 2.5,
      realDensity: 2500,
      staticFriction: 0.42,
      kineticFriction: 0.34,
      restitution: 0.52,
      rollingResistance: 0.005,
      toughness: 11,
      fracturable: true,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 1100,
      thermalCond: 1.1,
      specificHeat: 0.84,
      ferromagnetic: false,
      conductive: false,
      ior: 1.52,
      dispersion: 0.055,
      reflective: 0.14,
      transparent: true,
      alpha: 0.36,
      acoustic: 'glass',
      color: '#9bd8f0',
      edgeColor: '#d9f4ff',
      darkColor: '#4e8ca8',
      pattern: 'glass',
    },
    ice: {
      id: 'ice',
      name: 'Glacial Ice',
      category: 'Cryo',
      density: 0.917,
      realDensity: 917,
      staticFriction: 0.06,
      kineticFriction: 0.025,
      restitution: 0.22,
      rollingResistance: 0.002,
      toughness: 9,
      fracturable: true,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 273.15,
      thermalCond: 2.18,
      specificHeat: 2.09,
      ferromagnetic: false,
      conductive: false,
      ior: 1.31,
      dispersion: 0.032,
      reflective: 0.12,
      transparent: true,
      alpha: 0.62,
      acoustic: 'glass',
      color: '#bfe8fb',
      edgeColor: '#eaf9ff',
      darkColor: '#6ea9c4',
      pattern: 'ice',
    },
    mirror: {
      id: 'mirror',
      name: 'Silvered Mirror',
      category: 'Optical',
      density: 2.6,
      realDensity: 2600,
      staticFriction: 0.35,
      kineticFriction: 0.25,
      restitution: 0.48,
      rollingResistance: 0.004,
      toughness: 14,
      fracturable: true,
      flammable: false,
      ignitionTemp: 9999,
      meltTemp: 1100,
      thermalCond: 1.2,
      specificHeat: 0.84,
      ferromagnetic: false,
      conductive: true,
      ior: 0,
      reflective: 0.98,
      transparent: false,
      acoustic: 'glass',
      color: '#c9d9e8',
      edgeColor: '#f2f9ff',
      darkColor: '#718599',
      pattern: 'mirror',
    },
    styrofoam: {
      id: 'styrofoam',
      name: 'EPS Foam',
      category: 'Polymer',
      density: 0.08,
      realDensity: 40,
      staticFriction: 0.72,
      kineticFriction: 0.62,
      restitution: 0.55,
      rollingResistance: 0.035,
      toughness: 6,
      fracturable: true,
      flammable: true,
      ignitionTemp: 490,
      meltTemp: 373,
      thermalCond: 0.033,
      specificHeat: 1.3,
      ferromagnetic: false,
      conductive: false,
      ior: 0,
      reflective: 0,
      transparent: false,
      acoustic: 'wood',
      color: '#dadfe5',
      edgeColor: '#f4f7fa',
      darkColor: '#9aa3ad',
      pattern: 'speckle',
    },
    explosive: {
      id: 'explosive',
      name: 'C4 / Blast Charge',
      category: 'Energetic',
      density: 1.6,
      realDensity: 1600,
      staticFriction: 0.7,
      kineticFriction: 0.56,
      restitution: 0.16,
      rollingResistance: 0.02,
      toughness: 14,
      fracturable: false,
      flammable: true,
      explosive: true,
      ignitionTemp: 460,
      meltTemp: 9999,
      thermalCond: 0.25,
      specificHeat: 1.2,
      ferromagnetic: false,
      conductive: false,
      ior: 0,
      reflective: 0,
      transparent: false,
      acoustic: 'stone',
      color: '#c74238',
      edgeColor: '#f28075',
      darkColor: '#7a221b',
      pattern: 'hazard',
    },
  };

  const MATERIAL_LIST = Object.values(MATERIALS);

  // Fluid presets for SPH particle simulation & Archimedes buoyancy
  const FLUID_TYPES = {
    water: {
      id: 'water',
      name: 'Fresh Water',
      density: 1.0,
      realDensity: 1000,
      viscosity: 0.12,
      surfaceTension: 0.28,
      restDensity: 1.8,
      stiffness: 18,
      tempK: 293.15,
      corrosive: 0,
      color: 'rgba(42, 148, 224, 0.78)',
      foamColor: 'rgba(190, 232, 255, 0.85)',
      poolFill: 'rgba(28, 122, 198, 0.34)',
      poolTop: 'rgba(128, 212, 255, 0.72)',
      ior: 1.333,
    },
    oil: {
      id: 'oil',
      name: 'Motor Oil',
      density: 0.86,
      realDensity: 860,
      viscosity: 0.65,
      surfaceTension: 0.18,
      restDensity: 1.75,
      stiffness: 16,
      tempK: 295,
      corrosive: 0,
      color: 'rgba(138, 96, 36, 0.85)',
      foamColor: 'rgba(202, 152, 68, 0.7)',
      poolFill: 'rgba(104, 70, 22, 0.42)',
      poolTop: 'rgba(196, 146, 58, 0.68)',
      ior: 1.47,
    },
    mercury: {
      id: 'mercury',
      name: 'Liquid Mercury',
      density: 13.53,
      realDensity: 13534,
      viscosity: 0.08,
      surfaceTension: 0.72,
      restDensity: 2.1,
      stiffness: 26,
      tempK: 293.15,
      corrosive: 0,
      color: 'rgba(176, 186, 198, 0.94)',
      foamColor: 'rgba(235, 242, 248, 0.96)',
      poolFill: 'rgba(148, 160, 174, 0.56)',
      poolTop: 'rgba(230, 238, 246, 0.92)',
      ior: 1.0,
    },
    lava: {
      id: 'lava',
      name: 'Molten Magma',
      density: 2.8,
      realDensity: 2800,
      viscosity: 0.92,
      surfaceTension: 0.45,
      restDensity: 1.9,
      stiffness: 20,
      tempK: 1350,
      corrosive: 0.15,
      color: 'rgba(240, 86, 22, 0.92)',
      foamColor: 'rgba(255, 214, 92, 0.95)',
      poolFill: 'rgba(218, 66, 12, 0.46)',
      poolTop: 'rgba(255, 192, 74, 0.88)',
      ior: 1.0,
    },
    acid: {
      id: 'acid',
      name: 'Sulfuric Acid',
      density: 1.84,
      realDensity: 1840,
      viscosity: 0.25,
      surfaceTension: 0.24,
      restDensity: 1.85,
      stiffness: 19,
      tempK: 298,
      corrosive: 1.0,
      color: 'rgba(116, 218, 62, 0.82)',
      foamColor: 'rgba(202, 255, 138, 0.88)',
      poolFill: 'rgba(92, 186, 44, 0.32)',
      poolTop: 'rgba(176, 248, 106, 0.78)',
      ior: 1.42,
    },
    cryo: {
      id: 'cryo',
      name: 'Liquid Nitrogen',
      density: 0.81,
      realDensity: 807,
      viscosity: 0.04,
      surfaceTension: 0.1,
      restDensity: 1.7,
      stiffness: 15,
      tempK: 77,
      corrosive: 0,
      color: 'rgba(156, 224, 255, 0.68)',
      foamColor: 'rgba(232, 248, 255, 0.9)',
      poolFill: 'rgba(130, 206, 246, 0.26)',
      poolTop: 'rgba(214, 244, 255, 0.76)',
      ior: 1.2,
    },
  };

  // Planetary / environmental gravity presets (SI m/s^2, kg/m^3 air density, K ambient temp)
  const ENV_PRESETS = {
    earth: { id: 'earth', name: 'Earth (Sea Level)', gx: 0, gy: -9.81, airDensity: 1.225, ambientTemp: 293.15 },
    moon: { id: 'moon', name: 'Moon (Vacuum)', gx: 0, gy: -1.62, airDensity: 0.0, ambientTemp: 120 },
    mars: { id: 'mars', name: 'Mars (Thin CO2)', gx: 0, gy: -3.72, airDensity: 0.02, ambientTemp: 210 },
    jupiter: { id: 'jupiter', name: 'Jupiter (High-G)', gx: 0, gy: -24.79, airDensity: 2.4, ambientTemp: 165 },
    venus: { id: 'venus', name: 'Venus (Dense Atm.)', gx: 0, gy: -8.87, airDensity: 65.0, ambientTemp: 737 },
    zerog: { id: 'zerog', name: 'Microgravity (ISS)', gx: 0, gy: 0, airDensity: 0.2, ambientTemp: 294 },
    vacuum: { id: 'vacuum', name: 'Zero-G Vacuum', gx: 0, gy: 0, airDensity: 0, ambientTemp: 3 },
  };

  // Procedural canvas pattern cache (zero external images or AI assets)
  const patternCache = {};

  function buildMaterialPattern(ctx, matId) {
    if (patternCache[matId]) return patternCache[matId];
    const m = MATERIALS[matId];
    if (!m) return null;

    const size = 64;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const c = off.getContext('2d');
    const rand = PS.mulberry32(matId.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 17));

    c.fillStyle = m.color;
    c.fillRect(0, 0, size, size);

    if (m.pattern === 'brushed') {
      for (let y = 0; y < size; y++) {
        const v = (rand() - 0.5) * 0.14;
        c.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
        c.fillRect(0, y, size, 1);
      }
      const grad = c.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, 'rgba(255,255,255,0.08)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0.05)');
      grad.addColorStop(1, 'rgba(255,255,255,0.08)');
      c.fillStyle = grad;
      c.fillRect(0, 0, size, size);
    } else if (m.pattern === 'wood') {
      for (let y = 0; y < size; y += 2) {
        c.strokeStyle = y % 6 === 0 ? 'rgba(42,22,8,0.28)' : 'rgba(255,220,170,0.09)';
        c.lineWidth = y % 8 === 0 ? 1.5 : 0.8;
        c.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const wave = Math.sin((x / size) * Math.PI * 2 + y * 0.15) * 1.8;
          if (x === 0) c.moveTo(x, y + wave);
          else c.lineTo(x, y + wave);
        }
        c.stroke();
      }
    } else if (m.pattern === 'concrete' || m.pattern === 'granite' || m.pattern === 'speckle') {
      const count = m.pattern === 'granite' ? 280 : 190;
      for (let i = 0; i < count; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 0.6 + rand() * (m.pattern === 'granite' ? 1.8 : 1.3);
        const light = rand() > 0.45;
        c.fillStyle = light
          ? `rgba(255,255,255,${0.06 + rand() * 0.14})`
          : `rgba(0,0,0,${0.08 + rand() * 0.18})`;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
    } else if (m.pattern === 'tread') {
      c.strokeStyle = 'rgba(0,0,0,0.26)';
      c.lineWidth = 2;
      for (let i = -size; i < size * 2; i += 10) {
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i + size * 0.5, size);
        c.stroke();
      }
      c.strokeStyle = 'rgba(255,255,255,0.05)';
      c.lineWidth = 1;
      for (let i = -size + 2; i < size * 2; i += 10) {
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i + size * 0.5, size);
        c.stroke();
      }
    } else if (m.pattern === 'crosshatch') {
      c.strokeStyle = 'rgba(0,0,0,0.22)';
      c.lineWidth = 1;
      for (let i = -size; i < size * 2; i += 8) {
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i + size, size);
        c.moveTo(i + size, 0);
        c.lineTo(i, size);
        c.stroke();
      }
    } else if (m.pattern === 'hazard') {
      c.fillStyle = '#c74238';
      c.fillRect(0, 0, size, size);
      c.fillStyle = '#241b1b';
      for (let i = -size; i < size * 2; i += 16) {
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i + 8, 0);
        c.lineTo(i - 8, size);
        c.lineTo(i - 16, size);
        c.closePath();
        c.fill();
      }
    } else if (m.pattern === 'glass' || m.pattern === 'ice') {
      c.clearRect(0, 0, size, size);
      c.fillStyle = m.pattern === 'glass' ? 'rgba(155,216,240,0.34)' : 'rgba(191,232,251,0.58)';
      c.fillRect(0, 0, size, size);
      c.strokeStyle = 'rgba(255,255,255,0.22)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, 18);
      c.lineTo(18, 0);
      c.moveTo(0, 50);
      c.lineTo(50, 0);
      c.moveTo(32, 64);
      c.lineTo(64, 32);
      c.stroke();
      if (m.pattern === 'ice') {
        c.strokeStyle = 'rgba(255,255,255,0.35)';
        c.lineWidth = 0.8;
        for (let i = 0; i < 6; i++) {
          const x = rand() * size;
          const y = rand() * size;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + (rand() - 0.5) * 24, y + (rand() - 0.5) * 24);
          c.stroke();
        }
      }
    } else if (m.pattern === 'mirror') {
      const grad = c.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, '#9db1c4');
      grad.addColorStop(0.32, '#eef7ff');
      grad.addColorStop(0.55, '#8ea4b8');
      grad.addColorStop(0.82, '#e4f0fb');
      grad.addColorStop(1, '#798da1');
      c.fillStyle = grad;
      c.fillRect(0, 0, size, size);
    }

    const pat = ctx.createPattern(off, 'repeat');
    patternCache[matId] = pat;
    return pat;
  }

  PS.MATERIALS = MATERIALS;
  PS.MATERIAL_LIST = MATERIAL_LIST;
  PS.FLUID_TYPES = FLUID_TYPES;
  PS.ENV_PRESETS = ENV_PRESETS;
  PS.buildMaterialPattern = buildMaterialPattern;
})(window);

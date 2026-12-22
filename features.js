/**
 * CONTINUUM Physics Lab - Verified 128-Feature Registry
 * Every entry maps to a genuinely implemented module, tool, overlay, or preset.
 */
(function (global) {
  'use strict';
  const PS = (global.PS = global.PS || {});

  const FEATURE_CATALOG = [
    // 1. Rigid Body Core (14)
    { cat: 'Rigid Body Core', name: 'Exact SI Units (m, kg, s, N, J, K)', desc: 'All dynamics, energy, momentum, and telemetry computed in SI units.' },
    { cat: 'Rigid Body Core', name: 'Exact Polygon Moment of Inertia', desc: 'Computes exact rotational inertia tensor around center of mass.' },
    { cat: 'Rigid Body Core', name: 'Centroid Auto-Balancing', desc: 'Arbitrary convex polygons automatically center on their signed-area centroid.' },
    { cat: 'Rigid Body Core', name: 'Sub-stepped Fixed Timestep Accumulator', desc: 'Configurable 1x to 8x substeps for rock-solid stiff constraints.' },
    { cat: 'Rigid Body Core', name: 'Sequential Impulse Velocity Solver', desc: 'Iterative Gauss-Seidel impulse solver (configurable iteration count).' },
    { cat: 'Rigid Body Core', name: 'Warm-Starting Contact Cache', desc: 'Reuses previous substep normal and tangent impulses for stack stability.' },
    { cat: 'Rigid Body Core', name: 'Position Projection with Slop', desc: 'Resolves penetration without injecting artificial bounce energy.' },
    { cat: 'Rigid Body Core', name: 'Static vs Kinetic Coulomb Friction', desc: 'Separate static grip and kinetic sliding with friction cone clamping.' },
    { cat: 'Rigid Body Core', name: 'Restitution Velocity Threshold', desc: 'Eliminates micro-jitter on resting contacts while preserving real bounces.' },
    { cat: 'Rigid Body Core', name: 'Rolling Resistance Torque', desc: 'Physically dampens wheels and spheres based on material rolling friction.' },
    { cat: 'Rigid Body Core', name: 'Sleep & Wake System', desc: 'Low-energy resting islands sleep automatically and wake on impact.' },
    { cat: 'Rigid Body Core', name: 'Collision Groups & Layer Masks', desc: 'Prevents ragdoll limbs and vehicle wheels from self-colliding.' },
    { cat: 'Rigid Body Core', name: 'Fixed-Rotation Kinematic Toggle', desc: 'Lock body rotation or toggle static/dynamic state at any time.' },
    { cat: 'Rigid Body Core', name: 'Global Linear & Angular Velocity Clamps', desc: 'Protects solver stability under extreme explosive impulses.' },

    // 2. Collision Detection (9)
    { cat: 'Collision Detection', name: 'Spatial Hash Grid Broadphase', desc: 'O(N) spatial cell hashing for fast pairing of dense scenes.' },
    { cat: 'Collision Detection', name: 'AABB Bounding Box Culling', desc: 'Fast axis-aligned overlap pruning before narrowphase tests.' },
    { cat: 'Collision Detection', name: 'Separating Axis Theorem (SAT)', desc: 'Exact polygon-polygon minimum penetration axis resolution.' },
    { cat: 'Collision Detection', name: 'Reference & Incident Edge Clipping', desc: '2-point Sutherland-Hodgman manifolds for flat box stacking.' },
    { cat: 'Collision Detection', name: 'Circle-Circle Narrowphase', desc: 'Exact distance-normal analytical collision manifold.' },
    { cat: 'Collision Detection', name: 'Circle-Polygon Closest Feature', desc: 'Handles vertex, edge, and interior penetration cleanly.' },
    { cat: 'Collision Detection', name: 'Arena Floor, Walls & Ceiling Collisions', desc: 'Toggleable rigid boundaries with real friction and bounce.' },
    { cat: 'Collision Detection', name: 'Andrew Monotone Chain Convex Hull', desc: 'Converts freehand drawn sketches into valid convex rigid bodies.' },
    { cat: 'Collision Detection', name: 'Ramer-Douglas-Peucker Simplification', desc: 'Cleans noisy hand-drawn polylines before physics compilation.' },

    // 3. Materials Library (16)
    { cat: 'Material Library', name: 'Carbon Steel (7850 kg/m3)', desc: 'Ferromagnetic, conductive, spark-producing structural metal.' },
    { cat: 'Material Library', name: 'Aluminum 6061 (2700 kg/m3)', desc: 'Lightweight conductive alloy with medium restitution.' },
    { cat: 'Material Library', name: 'Copper (8960 kg/m3)', desc: 'High thermal conductivity with distinct resonant audio.' },
    { cat: 'Material Library', name: 'Gold 24k (19320 kg/m3)', desc: 'Ultra-dense noble metal resistant to acid corrosion.' },
    { cat: 'Material Library', name: 'Tungsten (19250 kg/m3)', desc: 'Extreme density and toughness; ideal for counterweights.' },
    { cat: 'Material Library', name: 'Oak Wood (750 kg/m3)', desc: 'Buoyant, flammable, fracturable structural timber.' },
    { cat: 'Material Library', name: 'Balsa Wood (160 kg/m3)', desc: 'Ultra-light buoyant wood that burns to ash.' },
    { cat: 'Material Library', name: 'Cork (240 kg/m3)', desc: 'High-friction organic floatation material.' },
    { cat: 'Material Library', name: 'Vulcanized Rubber (1150 kg/m3)', desc: 'High grip and high restitution elastomer.' },
    { cat: 'Material Library', name: 'Concrete (2400 kg/m3)', desc: 'Brittle low-bounce mineral construction slab.' },
    { cat: 'Material Library', name: 'Granite (2750 kg/m3)', desc: 'Dense igneous stone with high fracture toughness.' },
    { cat: 'Material Library', name: 'Borosilicate Glass (IOR 1.52)', desc: 'Transparent, dispersive, brittle optical medium.' },
    { cat: 'Material Library', name: 'Glacial Ice (IOR 1.31)', desc: 'Ultra-low friction brittle solid that melts into water.' },
    { cat: 'Material Library', name: 'Silvered Mirror (98% reflect)', desc: 'High-reflectivity specular optical bounce surface.' },
    { cat: 'Material Library', name: 'EPS Foam (40 kg/m3)', desc: 'Extreme buoyancy, very flammable, crushable.' },
    { cat: 'Material Library', name: 'C4 / Blast Charge', desc: 'Energetic explosive triggered by heat, impact, or fuse timer.' },

    // 4. Joints & Constraints (11)
    { cat: 'Joints & Constraints', name: 'Distance Rod (Rigid Link)', desc: 'Maintains exact anchor spacing with optional break threshold.' },
    { cat: 'Joints & Constraints', name: 'Damped Hooke Spring', desc: 'Real F = -kx - cv coiled spring with live stress readout.' },
    { cat: 'Joints & Constraints', name: 'Revolute Pin / Hinge Joint', desc: '2-DOF point constraint with optional angular damping.' },
    { cat: 'Joints & Constraints', name: 'Motorized Hinge Drive', desc: 'Target angular velocity with clamped maximum motor torque.' },
    { cat: 'Joints & Constraints', name: 'Revolute Angle Limits', desc: 'Min/max hinge rotation stops for realistic joints & ragdolls.' },
    { cat: 'Joints & Constraints', name: 'Weld / Fixed Glue Joint', desc: 'Locks relative position and orientation between bodies.' },
    { cat: 'Joints & Constraints', name: 'Slack-Only Rope Constraint', desc: 'Resists tension while collapsing freely when slack.' },
    { cat: 'Joints & Constraints', name: 'Tension-Only Elastic Band', desc: 'Applies Hooke pullback only when stretched past rest length.' },
    { cat: 'Joints & Constraints', name: 'Prismatic Slider Rail', desc: 'Constrains motion along a linear axis with translation stops.' },
    { cat: 'Joints & Constraints', name: 'Vehicle Suspension Wheel Joint', desc: 'Spring-damper shock strut paired with motorized axle torque.' },
    { cat: 'Joints & Constraints', name: 'Gear Ratio & Pulley Coupling', desc: 'Couples angular velocity or dual-anchor cable lengths.' },

    // 5. Destruction & Fracture (6)
    { cat: 'Destruction & Fracture', name: 'Dynamic Impact Stress Fracture', desc: 'Brittle glass, ice, wood, and stone shatter into convex shards.' },
    { cat: 'Destruction & Fracture', name: 'Progressive Crack Damage Model', desc: 'Sub-critical impacts accumulate visible cracks before shattering.' },
    { cat: 'Destruction & Fracture', name: 'Momentum-Preserving Shard Splitting', desc: 'Shards inherit v + omega x r velocity from parent body.' },
    { cat: 'Destruction & Fracture', name: 'Physical Blade Slice Tool', desc: 'Cuts rigid polygons, ropes, and cloth along any drag line.' },
    { cat: 'Destruction & Fracture', name: 'Inverse-Square Blast Shockwaves', desc: 'Explosions emit expanding pressure rings, impulse, and heat.' },
    { cat: 'Destruction & Fracture', name: 'Explosive Chain Reactions', desc: 'Blast waves and thermal spikes cook off nearby C4 charges.' },

    // 6. Fluids & Buoyancy (10)
    { cat: 'Fluids & Buoyancy', name: 'Exact Archimedes Polygon Buoyancy', desc: 'Horizontal water-plane clipping computes true righting torque.' },
    { cat: 'Fluids & Buoyancy', name: 'Hydrodynamic Drag & Spin Damping', desc: 'Submerged fraction scales linear and angular fluid resistance.' },
    { cat: 'Fluids & Buoyancy', name: 'SPH-Lite Fluid Particle Solver', desc: 'Spatial-hash density, pressure repulsion, viscosity, cohesion.' },
    { cat: 'Fluids & Buoyancy', name: 'Two-Way Fluid-Rigid Coupling', desc: 'Fluid droplets push dynamic bodies and deflect off walls.' },
    { cat: 'Fluids & Buoyancy', name: 'Fresh Water (1000 kg/m3)', desc: 'Balanced buoyancy pool with animated surface wave crests.' },
    { cat: 'Fluids & Buoyancy', name: 'Motor Oil (860 kg/m3)', desc: 'High-viscosity lower-density hydrophobic fluid.' },
    { cat: 'Fluids & Buoyancy', name: 'Liquid Mercury (13534 kg/m3)', desc: 'Ultra-dense liquid metal that floats carbon steel.' },
    { cat: 'Fluids & Buoyancy', name: 'Molten Magma (1350 K)', desc: 'Viscous glowing lava that ignites wood and melts ice.' },
    { cat: 'Fluids & Buoyancy', name: 'Sulfuric Acid (Corrosive)', desc: 'Dissolves vulnerable solids while generating fizzing bubbles.' },
    { cat: 'Fluids & Buoyancy', name: 'Liquid Nitrogen (77 K)', desc: 'Cryogenic ultra-low-viscosity chilling pool.' },

    // 7. Soft Bodies & Articulated Entities (7)
    { cat: 'Soft Bodies & Entities', name: 'XPBD Pressure Soft Bodies', desc: 'Deformable spring-ring gelatin blobs preserving internal area.' },
    { cat: 'Soft Bodies & Entities', name: 'XPBD Tearable Cloth Meshes', desc: 'Pin-anchored curtains reacting to wind and tearing under strain.' },
    { cat: 'Soft Bodies & Entities', name: 'Articulated 10-Part Ragdoll', desc: 'Human figure with anatomically constrained joint limits.' },
    { cat: 'Soft Bodies & Entities', name: 'Driveable Suspension Buggy', desc: 'Keyboard-controlled vehicle (A/D or Arrow keys, Space hop).' },
    { cat: 'Soft Bodies & Entities', name: 'Articulated Chain / Rope Spawner', desc: 'Multi-link catenary chains pinned between any two points.' },
    { cat: 'Soft Bodies & Entities', name: 'Helium Balloons with Tethers', desc: 'Atmosphere-dependent upward lift anchored to floor ropes.' },
    { cat: 'Soft Bodies & Entities', name: 'Gear / Cog Wheel Builder', desc: 'Toothed mechanical gear geometry with convex collision hull.' },

    // 8. Aerodynamics & Environments (10)
    { cat: 'Aero & Environments', name: 'Quadratic Air Drag (1/2 rho Cd A v^2)', desc: 'Realistic speed-dependent atmospheric resistance.' },
    { cat: 'Aero & Environments', name: 'Magnus Effect Spin Lift', desc: 'Spinning balls curve realistically via omega x v lateral force.' },
    { cat: 'Aero & Environments', name: 'Airfoil Lift vs Angle of Attack', desc: 'Wing-enabled bodies generate aerodynamic lift forces.' },
    { cat: 'Aero & Environments', name: 'Dynamic Wind & Gust Oscillator', desc: 'Adjustable wind speed, direction, and sinusoidal gusts.' },
    { cat: 'Aero & Environments', name: 'Radial Fan / Blower Force Zones', desc: 'Localized directional airflow pushing solids, fluids, and cloth.' },
    { cat: 'Aero & Environments', name: 'Vortex / Tornado Swirl Zones', desc: 'Tangential swirl with centripetal pull.' },
    { cat: 'Aero & Environments', name: 'Anti-Gravity & Gravity Well Zones', desc: 'Localized inverse-square attractors, repulsors, and zero-g.' },
    { cat: 'Aero & Environments', name: '7 Planetary Gravity Presets', desc: 'Earth, Moon, Mars, Jupiter, Venus, ISS Micro-G, Deep Vacuum.' },
    { cat: 'Aero & Environments', name: 'Conveyor Belt Surface Speed', desc: 'Static belts drive contacting bodies tangentially via friction.' },
    { cat: 'Aero & Environments', name: 'Rocket Thruster Propulsion', desc: 'Attachable vectored thrust force with live flame exhaust.' },

    // 9. Thermodynamics & Optics (9)
    { cat: 'Thermo & Optics', name: 'Fourier Contact Heat Conduction', desc: 'Heat flows across touching bodies scaled by thermal conductivity.' },
    { cat: 'Thermo & Optics', name: 'Ambient Convection & Cooling', desc: 'Bodies relax toward ambient planetary temperature.' },
    { cat: 'Thermo & Optics', name: 'Blackbody Thermal Glow Ramp', desc: 'Heated objects glow red, orange, yellow, and white hot.' },
    { cat: 'Thermo & Optics', name: 'Flammability & Fire Spreading', desc: 'Burning wood emits fire and smoke and ignites neighbors.' },
    { cat: 'Thermo & Optics', name: 'Glacial Ice Phase Melting', desc: 'Ice above 273.15 K melts directly into water particles.' },
    { cat: 'Thermo & Optics', name: 'Recursive Laser Ray Tracer', desc: 'Real-time multi-bounce laser paths through scene geometry.' },
    { cat: 'Thermo & Optics', name: 'Snell Law Refraction & TIR', desc: 'Accurate bending and total internal reflection in glass/ice.' },
    { cat: 'Thermo & Optics', name: 'Cauchy Chromatic Dispersion', desc: 'White lasers split into 5-band RGB spectrum inside prisms.' },
    { cat: 'Thermo & Optics', name: 'Focused Laser Thermal Heating', desc: 'Laser beams heat and ignite flammable opaque targets.' },

    // 10. Electromagnetism & Gravity (6)
    { cat: 'EM & Astrophysics', name: 'Mutual N-Body Newtonian Gravity', desc: 'Pairwise inverse-square attraction for orbital mechanics.' },
    { cat: 'EM & Astrophysics', name: 'Coulomb Electrostatic Charges', desc: 'Positive and negative charges attract and repel smoothly.' },
    { cat: 'EM & Astrophysics', name: 'Magnetic Dipole Bars & Torque', desc: 'North/South poles generate force and rotational alignment.' },
    { cat: 'EM & Astrophysics', name: 'Ferromagnetic Material Attraction', desc: 'Magnets dynamically pull carbon steel and iron debris.' },
    { cat: 'EM & Astrophysics', name: 'Live EM Vector Field Overlay', desc: 'Renders real-time net field direction and intensity grid.' },
    { cat: 'EM & Astrophysics', name: 'Orbital Velocity Trails', desc: 'Records motion paths to visualize Keplerian ellipses & chaos.' },

    // 11. Procedural Audio & Rendering (12)
    { cat: 'Audio & Rendering', name: 'Procedural Web Audio Foley Engine', desc: 'Zero audio files; synthesizes impacts via oscillators & noise.' },
    { cat: 'Audio & Rendering', name: 'Material-Specific Acoustic Timbres', desc: 'Distinct metal ring, glass chime, wood thud, stone boom, rubber.' },
    { cat: 'Audio & Rendering', name: 'Explosion & Shatter Audio FX', desc: 'Sub-bass boom, filtered shockwave roar, and glass cascade.' },
    { cat: 'Audio & Rendering', name: 'Water Splash & Slice Acoustics', desc: 'Velocity-scaled bandpass noise bursts on water & blade cuts.' },
    { cat: 'Audio & Rendering', name: 'Procedural Canvas Material Textures', desc: 'Brushed metal, wood grain, granite, tread, hazard, glass.' },
    { cat: 'Audio & Rendering', name: 'Adaptive SI Metric Grid & Scale Bar', desc: 'Auto-scaling grid ticks in meters plus dynamic reference bar.' },
    { cat: 'Audio & Rendering', name: 'Directional Lighting & Bevel Shading', desc: 'Procedural specular gradients and soft floor cast shadows.' },
    { cat: 'Audio & Rendering', name: 'Joint Stress Heatmap Overlay', desc: 'Blue-to-crimson visualization of real-time constraint loads.' },
    { cat: 'Audio & Rendering', name: 'Thermal Temperature Heatmap Overlay', desc: 'Full-scene false-color Kelvin temperature view.' },
    { cat: 'Audio & Rendering', name: 'Velocity, Contact & CoM Vectors', desc: 'Toggleable arrows for v, contact normals, AABBs, and centroids.' },
    { cat: 'Audio & Rendering', name: 'Parabolic Trajectory Prediction Arc', desc: 'Shows live ballistic path when aiming the slingshot launcher.' },
    { cat: 'Audio & Rendering', name: 'CAD Distance & Angle Tape Measure', desc: 'Place persistent SI meter & degree measurement lines.' },

    // 12. Presets, Telemetry & Workflow (18)
    { cat: 'Workflow & Telemetry', name: '12 Curated Interactive Presets', desc: 'Cradle, Bridge, Rube Goldberg, Prism, Fluid, Chaos, Buggy, etc.' },
    { cat: 'Workflow & Telemetry', name: 'Live Energy Conservation Chart', desc: 'Real-time plot of Kinetic, Potential, and Total Mechanical Energy.' },
    { cat: 'Workflow & Telemetry', name: 'Momentum & Angular Momentum Readout', desc: 'Live px, py, and L_z totals in SI units.' },
    { cat: 'Workflow & Telemetry', name: 'Peak Speed, Impact & Temp Counters', desc: 'Tracks extreme physical events across the session.' },
    { cat: 'Workflow & Telemetry', name: 'Solver Timing & Body/Contact HUD', desc: 'Displays FPS, solve ms, active vs sleeping bodies.' },
    { cat: 'Workflow & Telemetry', name: 'Full Object Inspector Panel', desc: 'Inspect and edit mass, friction, bounce, temp, charge, magnet.' },
    { cat: 'Workflow & Telemetry', name: 'Time Scale Control (0.05x to 3x)', desc: 'Ultra slow-motion capture or fast-forward simulation.' },
    { cat: 'Workflow & Telemetry', name: 'Pause & Single-Frame Stepper', desc: 'Freeze time and advance precisely frame by frame.' },
    { cat: 'Workflow & Telemetry', name: 'Undo / Redo Snapshot History', desc: 'Multi-step scene state stack via Ctrl+Z / Ctrl+Y.' },
    { cat: 'Workflow & Telemetry', name: 'JSON Scene Export & Import', desc: 'Download or load complete serialized simulations.' },
    { cat: 'Workflow & Telemetry', name: 'LocalStorage Quick Save / Restore', desc: 'One-click browser persistence for current workspace.' },
    { cat: 'Workflow & Telemetry', name: 'Camera Pan, Zoom & Body Follow', desc: 'Smooth wheel zoom, middle/right pan, and target tracking.' },
    { cat: 'Workflow & Telemetry', name: 'Hooke Spring Physics Grabber', desc: 'Grab and fling dynamic bodies with live spring force coil.' },
    { cat: 'Workflow & Telemetry', name: 'Slingshot Impulse Launcher', desc: 'Click-pull-release projectile cannon with trajectory arc.' },
    { cat: 'Workflow & Telemetry', name: 'Body Duplicate, Shatter & Detonate', desc: 'Instant one-click actions on any selected rigid body.' },
    { cat: 'Workflow & Telemetry', name: 'Freehand Convex Polygon Sketcher', desc: 'Draw arbitrary custom shapes compiled straight to physics.' },
    { cat: 'Workflow & Telemetry', name: 'Thermal Torch & Cryo Freeze Brushes', desc: 'Directly heat, ignite, or flash-freeze bodies on hover.' },
    { cat: 'Workflow & Telemetry', name: 'Searchable Feature Registry', desc: 'Interactive verification directory built right into the HUD.' },

    // 13. 3D PBR Rendering & Funny Deep-Voice Audio (12)
    { cat: '3D PBR & Audio', name: 'Three.js Real-Time 3D PBR Engine', desc: 'Full WebGL physically based 3D viewport with OrbitControls.' },
    { cat: '3D PBR & Audio', name: 'ACES Filmic Tone Mapping', desc: 'Cinematic high-dynamic-range exposure and shadow rolloff.' },
    { cat: '3D PBR & Audio', name: 'Rayleigh Atmospheric Sky Dome Shader', desc: 'Procedural golden-hour horizon scattering, sun disk, and clouds.' },
    { cat: '3D PBR & Audio', name: 'Procedural PBR Albedo/Bump/Roughness Maps', desc: '512x512 in-memory textures for metal, wood, asphalt, and rubber.' },
    { cat: '3D PBR & Audio', name: 'Refractive 3D Physical Glass & Ice', desc: 'Real transmission, IOR, thickness, and clearcoat reflections.' },
    { cat: '3D PBR & Audio', name: 'Fresnel Animated 3D Water Shader', desc: 'Rippling surface normals with sky reflections and sun specular.' },
    { cat: '3D PBR & Audio', name: 'Proving Ground Yard & City Skyline', desc: 'Weathered asphalt, puddles, floodlights, barriers, and skyline.' },
    { cat: '3D PBR & Audio', name: 'Dynamic Explosion Flash Point Lights', desc: 'Blast rings briefly illuminate nearby 3D buildings and bodies.' },
    { cat: '3D PBR & Audio', name: 'Sculpted 3D Human & Vehicle Models', desc: 'Detailed articulated ragdoll anatomy and clearcoat sport buggy.' },
    { cat: '3D PBR & Audio', name: 'Deep-Voice Formant Human Hurt SFX', desc: 'Procedural deep male AH!/OOF!/AAAAH!/WHOA! vocal synthesizer.' },
    { cat: '3D PBR & Audio', name: 'Comedic Metallic Bonk & Spring Boing', desc: 'Resonant bonk clang on head hits and boing on big rubber bounces.' },
    { cat: '3D PBR & Audio', name: 'Teal boringphysics Splash & 3D/2D Toggle', desc: 'Montserrat Bold splash screen plus instant 3D PBR / 2D CAD switch.' },
  ];

  PS.FEATURE_CATALOG = FEATURE_CATALOG;
})(window);

import { performance } from 'node:perf_hooks';
import { createWorld3D, addBody3D, stepWorld3D } from '../public/src/experimental/physics/rigidbody3d.js';
import { createBroadphase3D, upsertBroadphaseEntry, generatePairs3D, bruteForcePairs3D } from '../public/src/experimental/physics/broadphase3d.js';

function makeWorld(bodyCount, { chaos = true } = {}) {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8 });
  const side = Math.ceil(Math.cbrt(bodyCount));
  let id = 0;
  for (let x = 0; x < side; x++) {
    for (let y = 0; y < side; y++) {
      for (let z = 0; z < side; z++) {
        if (id >= bodyCount) break;
        const isBox = (id % 2) === 0;
        addBody3D(world, {
          id: `b${id++}`,
          type: 'dynamic',
          shape: isBox ? { kind: 'box', halfX: 0.25, halfY: 0.25, halfZ: 0.25 } : { kind: 'sphere', radius: 0.25 },
          position: { x: (x - side / 2) * 0.8, y: 1 + y * (chaos ? 0.8 : 0.52), z: (z - side / 2) * 0.8 },
          velocity: chaos ? { x: ((id % 5) - 2) * 0.3, y: 0, z: ((id % 7) - 3) * 0.2 } : { x: 0, y: 0, z: 0 },
          mass: 1,
          restitution: 0.05,
          friction: 0.6,
        });
      }
    }
  }
  return world;
}

function stats(samples) {
  samples.sort((a, b) => a - b);
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  return { mean: +mean.toFixed(3), p50: +samples[Math.floor(samples.length * 0.5)].toFixed(3), p95: +samples[Math.floor(samples.length * 0.95)].toFixed(3), max: +samples[samples.length - 1].toFixed(3) };
}

function runBench(bodyCount, ticks = 200, opts = {}) {
  const world = makeWorld(bodyCount, opts);
  const warmup = opts.warmup ?? 60;
  for (let i = 0; i < warmup; i++) stepWorld3D(world, 1 / 60);
  const samples = [];
  for (let i = 0; i < ticks; i++) {
    const t0 = performance.now();
    stepWorld3D(world, 1 / 60);
    samples.push(performance.now() - t0);
  }
  return { bodyCount, ticks, ...stats(samples) };
}

function benchBroadphase(n) {
  // deterministic pseudo positions
  let s = 1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const entries = [];
  for (let i = 0; i < n; i++) {
    const x = (rnd() - 0.5) * 20, y = rnd() * 10, z = (rnd() - 0.5) * 20;
    entries.push({ id: i, bounds: { minX:x-0.3,minY:y-0.3,minZ:z-0.3,maxX:x+0.3,maxY:y+0.3,maxZ:z+0.3 }, isStatic:false, isSleeping:false, layer:1 });
  }
  const bp = createBroadphase3D({ cellSize: 1 });
  for (const e of entries) upsertBroadphaseEntry(bp, e);
  const t0 = performance.now();
  let pairCount = 0;
  for (let i = 0; i < 200; i++) pairCount = generatePairs3D(bp).length;
  const t1 = performance.now();
  let bruteCount = 0;
  for (let i = 0; i < 200; i++) bruteCount = bruteForcePairs3D(entries).length;
  const t2 = performance.now();
  return { n, pairCount, bruteCount, broadphaseMs: +((t1-t0)/200).toFixed(4), bruteMs: +((t2-t1)/200).toFixed(4), speedup: +(((t2-t1)/(t1-t0||1))).toFixed(2) };
}

console.log('=== active chaos ===');
for (const n of [50, 150, 300]) console.log(JSON.stringify({ mode:'active', ...runBench(n, 150, { chaos: true, warmup: 30 }) }));
console.log('=== sleeping/resting stack ===');
for (const n of [50, 150]) {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.9 });
  // Realistic resting layout: single-layer props on ground (settles and sleeps).
  const cols = Math.ceil(Math.sqrt(n));
  let id = 0;
  for (let x = 0; x < cols && id < n; x++) {
    for (let z = 0; z < cols && id < n; z++) {
      addBody3D(world, { id: `b${id++}`, type:'dynamic', shape:{kind:'box',halfX:0.25,halfY:0.2,halfZ:0.25}, position:{x:x*0.8, y:0.2, z:z*0.8}, mass:1, friction:0.9, restitution:0.0 });
    }
  }
  for (let i = 0; i < 600; i++) stepWorld3D(world, 1/60);
  let sleeping=0, dynamic=0;
  for (const b of world.bodies.values()) { if (b.type==='dynamic') { dynamic++; if (b.isSleeping) sleeping++; } }
  const samples=[]; const phases={broadphase:0,narrowphase:0,solver:0,events:0,total:0};
  for(let i=0;i<150;i++){ const t0=performance.now(); const r=stepWorld3D(world,1/60,{ now: () => performance.now() }); samples.push(performance.now()-t0); if(r.profile){ for(const k of Object.keys(phases)) phases[k]+=r.profile[k]; } }
  for(const k of Object.keys(phases)) phases[k]=+(phases[k]/150).toFixed(4);
  console.log(JSON.stringify({ mode:'sleeping-stack', bodyCount:n, sleeping, dynamic, sleepingRatio: dynamic?+(sleeping/dynamic).toFixed(3):null, ...stats(samples), avgPhaseMs: phases }));
}
console.log('=== broadphase vs brute force ===');
for (const n of [50, 150, 300]) console.log(JSON.stringify(benchBroadphase(n)));

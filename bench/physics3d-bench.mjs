import { performance } from 'node:perf_hooks';
import { createWorld3D, addBody3D, stepWorld3D } from '../public/src/experimental/physics/rigidbody3d.js';

function makeWorld(bodyCount) {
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
          position: { x: (x - side / 2) * 0.8, y: 1 + y * 0.8, z: (z - side / 2) * 0.8 },
          mass: 1,
          restitution: 0.1,
          friction: 0.6,
        });
      }
    }
  }
  return world;
}

function runBench(bodyCount, ticks = 300) {
  const world = makeWorld(bodyCount);
  // warmup
  for (let i = 0; i < 30; i++) stepWorld3D(world, 1 / 60);
  const samples = [];
  for (let i = 0; i < ticks; i++) {
    const t0 = performance.now();
    stepWorld3D(world, 1 / 60);
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const p50 = samples[Math.floor(samples.length * 0.5)];
  const p95 = samples[Math.floor(samples.length * 0.95)];
  const max = samples[samples.length - 1];
  return { bodyCount, ticks, mean, p50, p95, max };
}

for (const n of [50, 150, 300]) {
  const r = runBench(n, 200);
  console.log(JSON.stringify({ bodyCount: r.bodyCount, mean_ms: +r.mean.toFixed(3), p50_ms: +r.p50.toFixed(3), p95_ms: +r.p95.toFixed(3), max_ms: +r.max.toFixed(3) }));
}

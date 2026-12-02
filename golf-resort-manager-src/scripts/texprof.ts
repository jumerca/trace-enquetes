// Mesure du coût de reconstruction des textures du sol (outil de développement) : npx vite-node scripts/texprof.ts
import { newGame } from '../src/sim/state';
import { buildTerrainTexture } from '../src/render/terrainTex';
import { buildMasks } from '../src/render/masks';
const s = newGame({ envId: 'campagne', seed: 7, name: 'P', mode: 'career' });
for (const size of [1024]) { const t0 = performance.now(); buildTerrainTexture(s, size); console.log('texture', size, (performance.now() - t0).toFixed(0), 'ms'); }
const t1 = performance.now(); buildMasks(s); console.log('masques', (performance.now() - t1).toFixed(0), 'ms');

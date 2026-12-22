import { CameraRig } from '../src/render/camera';

// La caméra ne doit jamais bouger toute seule : une vidéo de joueur a montré l'image sauter d'une dizaine de mètres,
// une image sur trois, sur un domaine en hauteur (altitude attirée à la fois vers 0 et vers le sol).
const el = { addEventListener() {}, removeEventListener() {}, clientHeight: 800, contains: () => false };
const make = (ground: (x: number, z: number) => number) => {
  (globalThis as { window?: unknown }).window ??= { addEventListener() {}, removeEventListener() {} };
  const r = new CameraRig(el as unknown as HTMLElement);
  r.groundAt = ground;
  return r;
};
/** cadence irrégulière d'un téléphone : 17 à 100 ms par image */
const dts = [0.017, 0.033, 0.033, 0.041, 0.017, 0.066, 0.033, 0.1, 0.025];

describe('caméra', () => {
  for (const alt of [0, 15, 30, 45, 60, 90, 140]) it(`immobile sur un sol à ${alt} m`, () => {
    const r = make(() => alt);
    r.goal.target.set(700, 0, 700); r.target.copy(r.goal.target); r.goal.dist = r.dist = 300;
    r.update(0.016);
    for (let i = 0; i < 400; i++) r.update(dts[i % dts.length]);
    const x = r.cam.position.clone();
    let max = 0;
    for (let i = 0; i < 400; i++) { r.update(dts[(i * 5) % dts.length]); max = Math.max(max, r.cam.position.distanceTo(x)); }
    expect(max).toBeLessThan(0.05);
    expect(Math.abs(r.target.y - alt)).toBeLessThan(0.6);
  });

  it('suit le relief sans à-coup pendant un déplacement', () => {
    const ground = (x: number) => 50 + 35 * Math.sin(x / 60);
    const r = make(ground);
    r.goal.target.set(300, 0, 700); r.target.copy(r.goal.target); r.goal.dist = r.dist = 300;
    r.update(0.016);
    let prev = r.target.y, max = 0;
    for (let i = 0; i < 300; i++) { r.goal.target.x += 3; r.update(0.033); if (i > 5) max = Math.max(max, Math.abs(r.target.y - prev)); prev = r.target.y; }
    expect(max).toBeLessThan(2.2); // pente maximale 0,58 × 3 m par image
  });
});

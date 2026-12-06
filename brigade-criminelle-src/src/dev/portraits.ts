import { drawCharacter, drawPortrait, type Look } from '../render/art';
const cv = document.getElementById('c') as HTMLCanvasElement;
cv.width = 1200; cv.height = 520;
const ctx = cv.getContext('2d')!;
ctx.fillStyle = '#e9dfc9'; ctx.fillRect(0, 0, cv.width, cv.height);
const looks: Look[] = ['civil', 'uniforme', 'costume', 'blouse', 'medecin', 'civil', 'presse', 'civil'];
for (let i = 0; i < 8; i++) {
  const a = { skin: i % 6, hair: (i * 2) % 7, hairStyle: i, outfit: i * 3, build: i % 3, glasses: i % 3 === 1, beard: i === 2 || i === 6 };
  ctx.save(); ctx.translate(10 + i * 148, 10); drawPortrait(ctx, { a, sexe: i % 2 ? 'F' : 'M', look: looks[i], era: 1975 + i * 7 }, 140); ctx.restore();
  const off = document.createElement('canvas'); off.width = 48 * 3; off.height = 72 * 3;
  const c2 = off.getContext('2d')!; c2.scale(3, 3); drawCharacter(c2, { a, sexe: i % 2 ? 'F' : 'M', look: looks[i], era: 1975 + i * 7 }, i % 3 === 0 ? 'walk' : 'idle', 1, false, true);
  ctx.drawImage(off, 10 + i * 148, 170, 144, 216);
}

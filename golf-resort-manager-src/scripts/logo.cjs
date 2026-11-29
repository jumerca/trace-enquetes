// Génère le logo Golf Resort Manager (emblème + typographie vectorisée) en SVG autonomes (aucune police requise).
const opentype = require('opentype.js');
const fs = require('fs');
const path = require('path');
const F = (w) => opentype.loadSync(require.resolve(`@fontsource/outfit/files/outfit-latin-${w}-normal.woff`));
const bold = F(700), light = F(300), med = F(500);
const out = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(out, { recursive: true });

function text(font, str, x, y, size, track, anchor = 'start') {
  // largeur avec interlettrage
  let w = 0; const glyphs = font.stringToGlyphs(str);
  glyphs.forEach((g, i) => { w += (g.advanceWidth / font.unitsPerEm) * size + (i < glyphs.length - 1 ? track : 0); });
  let cx = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
  let d = '';
  glyphs.forEach((g) => { d += g.getPath(cx, y, size).toPathData(2); cx += (g.advanceWidth / font.unitsPerEm) * size + track; });
  return { d, w };
}

// Emblème : 200×200, centré (100,100)
function emblem(id) {
  const dimples = [];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39996, r = 3.2 * Math.sqrt(i + 0.5);
    dimples.push(`<circle cx="${(62 + Math.cos(a) * r).toFixed(2)}" cy="${(70 + Math.sin(a) * r).toFixed(2)}" r="1.05"/>`);
  }
  return `
  <defs>
    <linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173D4A"/><stop offset="1" stop-color="#123D2D"/></linearGradient>
    <linearGradient id="${id}fw" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#16A36D"/><stop offset="1" stop-color="#83BC53"/></linearGradient>
    <linearGradient id="${id}gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E9CF8E"/><stop offset=".5" stop-color="#D4AF65"/><stop offset="1" stop-color="#A9843E"/></linearGradient>
    <radialGradient id="${id}ball" cx=".38" cy=".35" r=".7"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D5DDD6"/></radialGradient>
    <clipPath id="${id}c"><circle cx="100" cy="100" r="88"/></clipPath>
  </defs>
  <circle cx="100" cy="100" r="96" fill="url(#${id}gold)"/>
  <circle cx="100" cy="100" r="91" fill="#0E2F23"/>
  <g clip-path="url(#${id}c)">
    <rect x="0" y="0" width="200" height="200" fill="url(#${id}sky)"/>
    <circle cx="62" cy="70" r="17" fill="url(#${id}ball)"/>
    <g fill="#9FB3A6" opacity=".55">${dimples.join('')}</g>
    <path d="M0 122 C 40 98, 78 104, 112 96 S 170 78, 200 84 L200 200 L0 200Z" fill="#2E6B3F"/>
    <path d="M0 150 C 30 128, 70 120, 104 124 C 140 128, 150 108, 200 104 L200 200 L0 200Z" fill="url(#${id}fw)"/>
    <path d="M-4 164 C 34 140, 74 134, 106 138 C 138 142, 156 124, 204 118" fill="none" stroke="#F5F7F2" stroke-width="2.2" stroke-linecap="round" opacity=".85"/>
    <path d="M-4 176 C 36 154, 78 150, 108 153 C 140 156, 160 140, 204 134" fill="none" stroke="#F5F7F2" stroke-width="1.2" stroke-linecap="round" opacity=".45"/>
    <path d="M0 188 C 50 172, 120 178, 200 160 L200 200 L0 200Z" fill="#35C9C1" opacity=".9"/>
    <path d="M10 194 C 60 182, 130 186, 200 172" fill="none" stroke="#F5F7F2" stroke-width="1" opacity=".5"/>
    <ellipse cx="136" cy="116" rx="20" ry="5.2" fill="#B9E07F"/>
    <rect x="134.6" y="52" width="2.6" height="64" rx="1.2" fill="#F5F7F2"/>
    <path d="M137 53 C 150 50, 158 57, 172 54 C 166 61, 166 66, 170 72 C 157 75, 150 68, 137 71Z" fill="url(#${id}gold)"/>
    <ellipse cx="136" cy="116.5" rx="2.6" ry="1" fill="#0E2F23"/>
  </g>
  <circle cx="100" cy="100" r="88" fill="none" stroke="#F5F7F2" stroke-opacity=".18" stroke-width="1"/>`;
}

function lockup(dark) {
  const main = dark ? '#F5F7F2' : '#123D2D';
  const sub = dark ? '#9DB8AA' : '#173D4A';
  const t1 = text(bold, 'GOLF RESORT', 230, 92, 68, 5);
  const t2 = text(light, 'MANAGER', 233, 150, 46, 22.5);
  const t3 = text(med, 'A JLG CREATIVE GAME', 233, 188, 15, 5.2);
  const W = Math.ceil(230 + Math.max(t1.w, t2.w) + 12);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 200" width="${W}" height="200">${emblem('l' + (dark ? 'd' : 'c'))}
  <path d="${t1.d}" fill="${main}"/><path d="${t2.d}" fill="#D4AF65"/>
  <rect x="233" y="164" width="44" height="2" fill="#D4AF65"/>
  <path d="${t3.d}" fill="${sub}"/></svg>`;
}

function stacked(dark) {
  const main = dark ? '#F5F7F2' : '#123D2D';
  const sub = dark ? '#9DB8AA' : '#173D4A';
  const W = 640;
  const t1 = text(bold, 'GOLF RESORT', W / 2, 312, 76, 6, 'middle');
  const t2 = text(light, 'MANAGER', W / 2, 372, 46, 26, 'middle');
  const t3 = text(med, 'A JLG CREATIVE GAME', W / 2, 420, 16, 6, 'middle');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 440" width="${W}" height="440"><g transform="translate(${W / 2 - 110} 0) scale(1.1)">${emblem('s' + (dark ? 'd' : 'c'))}</g>
  <path d="${t1.d}" fill="${main}"/><path d="${t2.d}" fill="#D4AF65"/>
  <rect x="${W / 2 - 24}" y="390" width="48" height="2" fill="#D4AF65"/>
  <path d="${t3.d}" fill="${sub}"/></svg>`;
}

fs.writeFileSync(path.join(out, 'emblem.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">${emblem('e')}</svg>`);
fs.writeFileSync(path.join(out, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 192 192">${emblem('f')}</svg>`);
fs.writeFileSync(path.join(out, 'logo-dark.svg'), stacked(true));
fs.writeFileSync(path.join(out, 'logo-light.svg'), stacked(false));
fs.writeFileSync(path.join(out, 'logo-h-dark.svg'), lockup(true));
fs.writeFileSync(path.join(out, 'logo-h-light.svg'), lockup(false));
// icône d'application : fond plein (iOS/Android n'aiment pas la transparence)
const icon = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="#123D2D"/><g transform="translate(${pad} ${pad}) scale(${(512 - 2 * pad) / 200})">${emblem('i' + pad)}</g></svg>`;
fs.writeFileSync(path.join(out, 'icon.svg'), icon(28));
fs.writeFileSync(path.join(out, 'icon-maskable.svg'), icon(84));
console.log('logos générés');

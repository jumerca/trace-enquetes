// Rasterise les SVG en PNG (icônes PWA, favicon, apple-touch) avec le Chromium préinstallé.
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const dir = path.join(__dirname, '..', 'public', 'icons');
const jobs = [['icon.svg', 'icon-512.png', 512], ['icon.svg', 'icon-192.png', 192], ['icon-maskable.svg', 'icon-maskable-512.png', 512],
  ['icon.svg', 'apple-touch-icon.png', 180], ['favicon.svg', 'favicon-32.png', 32], ['logo-dark.svg', 'preview-logo-dark.png', 640], ['logo-light.svg', 'preview-logo-light.png', 640], ['logo-h-dark.svg', 'preview-logo-h.png', 900]];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const [src, dst, size] of jobs) {
    const svg = fs.readFileSync(path.join(dir, src), 'utf8');
    const light = dst.includes('light');
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<html><body style="margin:0;background:${light ? '#F5F7F2' : dst.includes('preview') ? '#0c2a1f' : 'transparent'}"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" style="width:${size}px;display:block"></body></html>`);
    const el = await p.$('img');
    await el.screenshot({ path: path.join(dir, dst), omitBackground: !dst.includes('preview') });
  }
  await b.close(); console.log('icônes PNG générées');
})();

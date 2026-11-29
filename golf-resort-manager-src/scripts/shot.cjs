// Capture d'écran de la page de développement : node scripts/shot.cjs "<query>" out.png [w h]
const { chromium } = require('playwright');
(async () => {
  const [q, out, w, h] = [process.argv[2] || '', process.argv[3] || 'shot.png', +(process.argv[4] || 1280), +(process.argv[5] || 800)];
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await p.goto('http://localhost:5199/dev.html?' + q, { timeout: 120000 });
  await p.waitForFunction(() => window.ready === true, null, { timeout: 180000 }).catch(() => errs.push('timeout ready'));
  await p.waitForTimeout(500);
  await p.screenshot({ path: out });
  console.log(errs.slice(0, 12).join('\n'));
  await b.close();
})();

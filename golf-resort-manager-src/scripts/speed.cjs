// Mesure de la vitesse de simulation affichée (heures de jeu par minute réelle) à ×8.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.goto(process.env.URL || 'http://localhost:5199/');
  await p.getByText('Nouvelle partie').click(); await p.getByText('Créer le domaine').click();
  await p.locator('.tuto').waitFor({ timeout: 90000 }); await p.getByRole('button', { name: 'Passer', exact: true }).click();
  await p.locator('button[title^="×8"]').click();
  const read = async () => p.evaluate(() => { const k = [...document.querySelectorAll('.kpi')][0]; return k.innerText; });
  const t0 = Date.now(); const a = await read(); await p.waitForTimeout(15000); const z = await read();
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
  console.log('avant', a.replace(/\n/g, ' '), '| après 15 s', z.replace(/\n/g, ' '), '| images/s', fps, '|', Date.now() - t0, 'ms');
  await b.close();
})();

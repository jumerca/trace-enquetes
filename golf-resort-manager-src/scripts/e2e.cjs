// Parcours de bout en bout dans Chromium : titre → nouvelle partie → jeu → panneaux → sauvegarde → rechargement.
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:5199/';
const OUT = process.env.OUT || '.';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const mobile = process.env.MOBILE === '1';
  const ctx = mobile ? await b.newContext({ ...devices['Pixel 7'] }) : await b.newContext({ viewport: { width: 1366, height: 820 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  const step = async (name, f) => { const t = Date.now(); try { await f(); console.log('OK  ', name, Date.now() - t, 'ms'); } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); } };
  await step('titre', async () => { await p.goto(URL, { timeout: 60000 }); await p.getByText('Nouvelle partie').waitFor({ timeout: 30000 }); await p.waitForTimeout(4000); await p.screenshot({ path: OUT + '/e2e-title.png' }); });
  await step('nouvelle partie', async () => { await p.getByText('Nouvelle partie').click(); await p.getByText('Créer le domaine').click(); await p.locator('.topbar').waitFor({ timeout: 90000 }); await p.locator('.tuto').waitFor({ timeout: 15000 }); for (let k = 0; k < 7; k++) { await p.locator('.tuto .btn:not(.ghost)').click(); if (k === 3) await p.screenshot({ path: OUT + '/e2e-tuto.png' }); } await p.waitForTimeout(3000); await p.screenshot({ path: OUT + '/e2e-game.png' }); });
  for (const name of ['Domaine', 'Construction', 'Parcours', 'Golfeurs', 'Compétitions', 'Personnel', 'Finances', 'Statistiques', 'Calendrier', 'Marketing', 'Paramètres']) {
    await step('panneau ' + name, async () => { await p.locator('.nav button', { hasText: name }).click(); await p.locator('.panel .ph h2', { hasText: name }).waitFor({ timeout: 5000 }); if (name === 'Parcours' || name === 'Finances') await p.screenshot({ path: OUT + `/e2e-${name}.png` }); await p.locator('.panel .back').first().click(); });
  }
  await step('analyse du parcours', async () => { await p.locator('.nav button', { hasText: 'Parcours' }).click(); await p.getByRole('button', { name: 'Analyse' }).click(); await p.getByText("Lancer l'analyse").click(); await p.getByText('Slope').first().waitFor({ timeout: 30000 }); await p.screenshot({ path: OUT + '/e2e-analyse.png' }); await p.locator('.panel .back').first().click(); });
  await step('jour suivant', async () => { const d0 = await p.locator('.kpi .l').first().textContent(); await p.locator('button[title^="Passer au lendemain"]').click(); await p.waitForTimeout(500); await p.waitForFunction((d) => !document.body.innerText.includes('Simulation de la journée') && document.querySelector('.kpi .l').textContent !== d, d0, { timeout: 120000 }); await p.waitForTimeout(3000); await p.screenshot({ path: OUT + '/e2e-day2.png' }); });
  await step('semaine en arrière-plan (fluidité)', async () => { await p.locator('button[title^="Passer une semaine"]').click(); await p.getByText('Simulation de 7 jours').waitFor({ timeout: 10000 }); const t = Date.now(); let frames = await p.evaluate(() => new Promise((r) => { let n = 0; const f = () => { n++; if (n < 400) requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(() => r(n), 2000); })); console.log('     images rendues pendant 2 s de simulation :', frames); await p.waitForFunction(() => !document.body.innerText.includes('Simulation de 7 jours'), null, { timeout: 300000 }); console.log('     semaine simulée en', Date.now() - t, 'ms'); });
  await step('sauvegarde', async () => { await p.locator('.nav button', { hasText: 'Paramètres' }).click(); await p.getByRole('button', { name: 'Sauvegarder', exact: true }).click(); await p.getByText('Partie sauvegardée.').waitFor({ timeout: 20000 }); });
  await step('rechargement + continuer', async () => { await p.reload(); await p.getByText('Continuer').waitFor({ timeout: 30000 }); await p.getByText('Continuer').click(); await p.locator('.topbar').waitFor({ timeout: 60000 }); await p.waitForTimeout(3000); });
  console.log('ERREURS CONSOLE:', errs.length); errs.slice(0, 15).forEach((e) => console.log('  ', e.slice(0, 300)));
  await b.close();
})();

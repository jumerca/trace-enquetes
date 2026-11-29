// Vérifie le manifeste, le service worker et le fonctionnement hors connexion de l'adresse publiée.
const { chromium } = require('playwright');
(async () => {
  const URL = process.env.URL;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1000, height: 700 } });
  const p = await ctx.newPage();
  await p.goto(URL);
  const man = await p.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); const r = await fetch(l.href); return r.json(); });
  console.log('manifeste :', man.name, '| icônes', man.icons.map((i) => i.sizes + (i.purpose ? '/' + i.purpose : '')).join(', '), '| display', man.display);
  await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 60000 }).catch(() => {});
  if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) { await p.reload(); await p.waitForTimeout(3000); }
  const cached = await p.evaluate(async () => { const ks = await caches.keys(); let n = 0; for (const k of ks) n += (await (await caches.open(k)).keys()).length; return { ks, n, ctrl: !!navigator.serviceWorker.controller }; });
  console.log('service worker actif :', cached.ctrl, '| fichiers en cache :', cached.n);
  await ctx.setOffline(true);
  await p.reload();
  const ok = await p.getByText('Nouvelle partie').waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
  console.log('hors connexion, écran titre :', ok);
  if (ok) { await p.getByText('Nouvelle partie').click(); await p.getByText('Créer le domaine').click(); const g = await p.locator('.topbar').waitFor({ timeout: 90000 }).then(() => true).catch(() => false); console.log('hors connexion, nouvelle partie jouable :', g); }
  await b.close();
})();

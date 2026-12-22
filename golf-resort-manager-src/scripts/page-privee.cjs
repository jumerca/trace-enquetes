// Prépare la version « page privée » du jeu à partir de dist/ : node scripts/page-privee.cjs <dossier>
// (l'hébergeur ajoute lui-même doctype, head et body ; pas de service worker ni de manifeste)
const fs = require('fs'), path = require('path');
const out = process.argv[2], html = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');
const pick = (re) => (html.match(re) || [''])[0];
const style = pick(/<style>[\s\S]*?<\/style>/).replace('html,body{', 'html{padding:0!important}html,body{');
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).trim();
const tags = (html.match(/<link rel="stylesheet"[^>]*>|<script type="module"[^>]*><\/script>/g) || []).map((t) => t.replace(' crossorigin', '')).join('\n');
fs.writeFileSync(path.join(out, 'golf-resort-manager.html'), `<title>Golf Resort Manager</title>
<meta name="claude:search" content="Jeu de gestion d'un domaine de golf en 3D, style dessin animé. On dessine des trous, construit des bâtiments (club-house, pro shop, brasserie, practice), embauche du personnel et accueille des golfeurs. Jeu de type tycoon, en français, jouable au doigt ou à la souris ; la partie est enregistrée dans le navigateur.">
<meta name="claude:viewport-fit-sides" content="cover">
${style}
${tags}
${body}
`);

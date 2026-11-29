import { createRoot } from 'react-dom/client';
import '@fontsource/outfit/300.css';
import '@fontsource/outfit/500.css';
import '@fontsource/outfit/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './ui/styles.css';
import { App } from './ui/App';
import { initUpdates } from './update';

createRoot(document.getElementById('root')!).render(<App />);
initUpdates();
// retire l'écran de chargement HTML dès que l'application est montée
requestAnimationFrame(() => { const b = document.getElementById('boot'); if (b) { b.style.opacity = '0'; setTimeout(() => b.remove(), 600); } });
// badge de l'hébergeur (iframe en bas d'écran) : l'interface se décale pour ne pas être masquée
const badge = () => document.body.classList.toggle('has-badge', !!document.getElementById('nl-badge-frame'));
new MutationObserver(badge).observe(document.body, { childList: true });
badge();

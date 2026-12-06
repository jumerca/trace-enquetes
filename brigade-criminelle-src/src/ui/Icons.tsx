// Jeu d'icônes vectorielles du jeu (trait 1,8 px, accent coloré), cohérent sur tous les écrans
// et indépendant des émojis du système.
import type { ReactNode } from 'react';

const A = 'var(--icon-accent, #d89a3a)';

const P: Record<string, ReactNode> = {
  station: <><path d="M3 21h18M5 21V9l7-4 7 4v12" /><path d="M9 21v-5h6v5" /><path d="M8 11h2M14 11h2" /><path d="M12 5V2l3 1-3 1" stroke={A} /></>,
  city: <><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" /><circle cx="12" cy="10" r="2.2" fill={A} stroke="none" /></>,
  cases: <><path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><path d="M7 13h6" stroke={A} /></>,
  staffList: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-4 4-6 7-6s6 2 7 6" /><path d="M10 15l2 2 2-2" stroke={A} /></>,
  units: <><circle cx="8" cy="9" r="2.8" /><circle cx="16" cy="9" r="2.8" /><path d="M3 19c.7-3 2.7-4.5 5-4.5s4.3 1.5 5 4.5M11 19c.7-3 2.7-4.5 5-4.5s4.3 1.5 5 4.5" /><path d="M12 4v2" stroke={A} /></>,
  planning: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><rect x="7" y="13" width="4" height="4" fill={A} stroke="none" /></>,
  lab: <><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" /><path d="M7.5 15h9" stroke={A} /></>,
  board: <><rect x="3" y="4" width="18" height="15" rx="1.5" /><circle cx="8" cy="9" r="1.4" fill={A} stroke="none" /><circle cx="16" cy="13" r="1.4" fill={A} stroke="none" /><path d="M8 9l8 4M7 15l3-2" stroke={A} /></>,
  justice: <><path d="M12 3v18M7 21h10M4 7h16" /><path d="M6 7l-3 6a3 3 0 0 0 6 0zM18 7l-3 6a3 3 0 0 0 6 0z" /><circle cx="12" cy="4" r="1" fill={A} stroke="none" /></>,
  recruit: <><circle cx="10" cy="8" r="3.5" /><path d="M3 20c1-4 4-6 7-6 1.5 0 3 .4 4 1.2" /><path d="M18 14v6M15 17h6" stroke={A} /></>,
  training: <><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c2 2 10 2 12 0v-5" /><path d="M22 9v5" stroke={A} /></>,
  equipment: <><path d="M3 16v-3l2-5h14l2 5v3z" /><circle cx="7.5" cy="17" r="1.8" /><circle cx="16.5" cy="17" r="1.8" /><rect x="10" y="5" width="4" height="2" rx=".5" fill={A} stroke="none" /></>,
  build: <><path d="M4 21V5l10-2v4" /><path d="M4 5h16M14 5v6" /><path d="M12 11h4v3h-4z" fill={A} stroke="none" /><path d="M2 21h20" /></>,
  budget: <><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5a4 4 0 1 0 0 7M7 11h6M7 13.5h6" stroke={A} /></>,
  stats: <><path d="M3 21h18" /><rect x="5" y="12" width="3" height="7" /><rect x="10.5" y="7" width="3" height="12" fill={A} stroke="none" /><rect x="16" y="4" width="3" height="15" /></>,
  partners: <><path d="M2 12l4-4 4 2 3-2 4 1 5 3" /><path d="M6 12l4 4c1 1 2 1 3 0l5-5" /><path d="M10 14l2 2M12 12l2 2" stroke={A} /></>,
  career: <><circle cx="12" cy="15" r="5" /><path d="M8.5 11L6 3h4l2 4 2-4h4l-2.5 8" /><path d="M12 12.5l.9 1.8 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill={A} stroke="none" /></>,
  network: <><circle cx="12" cy="5" r="2.2" /><circle cx="5" cy="18" r="2.2" /><circle cx="19" cy="18" r="2.2" /><path d="M11 7l-5 9M13 7l5 9M7 18h10" /><circle cx="12" cy="13" r="1.6" fill={A} stroke="none" /></>,
  archives: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v11h14V9" /><path d="M10 13h4" stroke={A} /></>,
  media: <><path d="M4 5h13v14H6a2 2 0 0 1-2-2z" /><path d="M17 8h3v9a2 2 0 0 1-2 2" /><path d="M7 8h7M7 11h7M7 14h4" /><rect x="11" y="13" width="3" height="3" fill={A} stroke="none" /></>,
  guide: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7" /><circle cx="12" cy="17" r="1.1" fill={A} stroke="none" /></>,
  settings: <><circle cx="12" cy="12" r="3" stroke={A} /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5.5 5.5" stroke={A} strokeWidth="2.6" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 20a2 2 0 0 0 4 0" stroke={A} /></>,
  play: <><path d="M8 5l11 7-11 7z" fill="currentColor" /></>,
  pause: <><rect x="6" y="5" width="4" height="14" fill="currentColor" stroke="none" /><rect x="14" y="5" width="4" height="14" fill="currentColor" stroke="none" /></>,
  // météo
  clair: <><circle cx="12" cy="12" r="4" fill="#f2c040" stroke="#e0a020" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" stroke="#f2c040" /></>,
  lune: <><path d="M15 3a8 8 0 1 0 6 12A7 7 0 0 1 15 3z" fill="#f2e6b0" stroke="#d8c27a" /></>,
  nuageux: <><circle cx="9" cy="9" r="3" fill="#f2c040" stroke="none" /><path d="M7 19h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1.5A3.3 3.3 0 0 0 7 19z" fill="#e8ecf2" /></>,
  pluie: <><path d="M7 15h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1.5A3.3 3.3 0 0 0 7 15z" fill="#c8d0dc" /><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" stroke="#6aa0ff" /></>,
  orage: <><path d="M7 14h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1.5A3.3 3.3 0 0 0 7 14z" fill="#9aa4b4" /><path d="M12 14l-2 4h3l-2 4" stroke="#f2c040" /></>,
  neige: <><path d="M7 14h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1.5A3.3 3.3 0 0 0 7 14z" fill="#e8ecf2" /><path d="M8 18v3M6.5 19.5h3M15 18v3M13.5 19.5h3" stroke="#cfe4ff" /></>,
  brouillard: <><path d="M4 9h16M3 13h18M5 17h14" stroke="#c8d0dc" /></>,
};

export function Icon({ name, size = 22, className }: { name: string; size?: number; className?: string }) {
  const body = P[name];
  if (!body) return null;
  return (
    <svg className={`icon ${className ?? ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{body}</svg>
  );
}

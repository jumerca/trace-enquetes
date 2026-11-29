// Jeu d'icônes vectorielles cohérent (trait 1,8 px, angles arrondis).
const P: Record<string, string> = {
  domain: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  build: 'M3 21h18M6 21V9l6-4 6 4v12M10 21v-5h4v5M2 9l10-6 10 6',
  course: 'M6 21V3m0 0l11 4-11 4M3 21c3-2 6-2 9 0s6 2 9 0',
  golfers: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21v-1a6 6 0 0112 0v1M17 11a3 3 0 100-6M22 21v-1a5 5 0 00-4-4.9',
  trophy: 'M8 21h8M12 17v4M7 4h10v4a5 5 0 01-10 0V4zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4',
  staff: 'M4 7h16v13H4zM9 7V4h6v3M12 12a2 2 0 100-4 2 2 0 000 4zM8 17a4 4 0 018 0',
  finance: 'M17 5a7 7 0 100 14M4 10h10M4 14h10',
  stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
  marketing: 'M3 10v4l13 5V5L3 10zM16 9a3 3 0 010 6M6 14l1 6h3l-1-5',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.8-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.6 1.6 0 00-1-1.5 1.6 1.6 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.8 1.6 1.6 0 00-1.5-1H3a2 2 0 010-4h.1a1.6 1.6 0 001.5-1 1.6 1.6 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3H9a1.6 1.6 0 001-1.5V3a2 2 0 014 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V9a1.6 1.6 0 001.5 1H21a2 2 0 010 4h-.1a1.6 1.6 0 00-1.5 1z',
  pause: 'M8 5v14M16 5v14', play: 'M7 4l13 8-13 8z', ff: 'M3 5l9 7-9 7zM12 5l9 7-9 7z', skip: 'M4 5l10 7-10 7zM18 5v14',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  wind: 'M3 8h11a3 3 0 10-3-3M3 12h16a3 3 0 11-3 3M3 16h8',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M17 3a4 4 0 010 8M22 21a6 6 0 00-4-5.6',
  smile: 'M12 22a10 10 0 100-20 10 10 0 000 20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  cash: 'M2 6h20v12H2zM12 15a3 3 0 100-6 3 3 0 000 6zM6 12h.01M18 12h.01',
  back: 'M15 18l-6-6 6-6', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5L20 7',
  rotl: 'M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8M3 3v5h5', rotr: 'M21 12a9 9 0 11-9-9 9.7 9.7 0 016.7 2.8L21 8M21 3v5h-5',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', target: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 18a6 6 0 100-12 6 6 0 000 12zM12 14a2 2 0 100-4 2 2 0 000 4z',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  save: 'M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2zM17 21v-8H7v8M7 3v5h8',
  download: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3', upload: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6', info: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 16v-4M12 8h.01',
  land: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z', camera: 'M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2zM12 17a4 4 0 100-8 4 4 0 000 8z',
  tv: 'M2 7h20v13H2zM17 2l-5 5-5-5', tilt: 'M4 18l8-12 8 12M8 18h8', brush: 'M18 3l3 3-9 9-3-3zM9 12l-4 4a2.8 2.8 0 004 4l4-4',
  terrain: 'M2 20l7-11 4 6 3-4 6 9z', tree: 'M12 22v-6M7 16h10l-5-13z', water: 'M12 2s7 7.6 7 12.5A7 7 0 015 14.5C5 9.6 12 2 12 2z', analyze: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3M8 11h6M11 8v6',
  pin: 'M12 22s7-7.4 7-12a7 7 0 10-14 0c0 4.6 7 12 7 12zM12 12a2 2 0 100-4 2 2 0 000 4z', hotel: 'M3 21V5h11v16M14 9h7v12M7 9h3M7 13h3M7 17h3M17 13h1M17 17h1',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9', sound: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14',
};

export function Icon({ n, s = 20, c }: { n: string; s?: number; c?: string }) {
  const d = P[n] ?? P.info;
  const fill = n === 'play' || n === 'ff' || n === 'skip' || n === 'star';
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke={c ?? 'currentColor'} strokeWidth={fill ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

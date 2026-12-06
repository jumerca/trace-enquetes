// Décor animé de l'écran titre : ville de nuit sous la pluie, fenêtres qui s'allument,
// gyrophares qui balaient la rue, brume. Entièrement vectoriel (SVG + CSS), sans ressource externe.
import { useMemo } from 'react';

function rnd(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

interface Bld { x: number; w: number; h: number; roof: 'plat' | 'pente' | 'clocher' | 'mansarde'; wins: { x: number; y: number; on: boolean; d: number }[] }

function skyline(seed: number, base: number, hMin: number, hMax: number, wMin: number, wMax: number): Bld[] {
  const r = rnd(seed);
  const out: Bld[] = [];
  let x = -20;
  while (x < 1640) {
    const w = wMin + r() * (wMax - wMin), h = hMin + r() * (hMax - hMin);
    const roof = r() < 0.08 ? 'clocher' : r() < 0.35 ? 'mansarde' : r() < 0.6 ? 'pente' : 'plat';
    const wins: Bld['wins'] = [];
    for (let wy = base - h + 14; wy < base - 12; wy += 16) for (let wx = x + 8; wx < x + w - 10; wx += 13) if (r() < 0.75) wins.push({ x: wx, y: wy, on: r() < 0.24, d: r() * 9 });
    out.push({ x, w, h, roof, wins });
    x += w + r() * 6;
  }
  return out;
}

function Layer({ blds, base, fill, lit, winCol }: { blds: Bld[]; base: number; fill: string; lit: boolean; winCol: string }) {
  return (
    <g>
      {blds.map((b, i) => {
        const top = base - b.h;
        const roof = b.roof === 'pente' ? `M${b.x} ${top} L${b.x + b.w / 2} ${top - b.w * 0.28} L${b.x + b.w} ${top} Z`
          : b.roof === 'mansarde' ? `M${b.x} ${top} L${b.x + 6} ${top - 14} L${b.x + b.w - 6} ${top - 14} L${b.x + b.w} ${top} Z`
          : b.roof === 'clocher' ? `M${b.x + b.w / 2 - 9} ${top} L${b.x + b.w / 2 - 9} ${top - 40} L${b.x + b.w / 2} ${top - 70} L${b.x + b.w / 2 + 9} ${top - 40} L${b.x + b.w / 2 + 9} ${top} Z` : '';
        return (
          <g key={i}>
            <rect x={b.x} y={top} width={b.w} height={b.h + 2} fill={fill} />
            {roof && <path d={roof} fill={fill} />}
            {lit && b.wins.map((w, k) => <rect key={k} className={w.on ? 'tw on' : 'tw'} style={{ animationDelay: `${w.d}s` }} x={w.x} y={w.y} width="6" height="8" fill={winCol} />)}
          </g>
        );
      })}
    </g>
  );
}

export function TitleBackdrop() {
  const far = useMemo(() => skyline(7, 620, 120, 260, 40, 90), []);
  const mid = useMemo(() => skyline(19, 700, 90, 210, 50, 110), []);
  const near = useMemo(() => skyline(31, 790, 70, 160, 70, 140), []);
  const stars = useMemo(() => { const r = rnd(3); return Array.from({ length: 90 }, () => ({ x: r() * 1600, y: r() * 380, s: r() < 0.15 ? 1.6 : 0.9, d: r() * 5 })); }, []);
  return (
    <div className="title-bg" aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="tb-sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#060a18" /><stop offset=".55" stopColor="#16244a" /><stop offset="1" stopColor="#3a4a72" /></linearGradient>
          <radialGradient id="tb-moon" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff8e0" stopOpacity=".9" /><stop offset=".25" stopColor="#f2e6c0" stopOpacity=".35" /><stop offset="1" stopColor="#f2e6c0" stopOpacity="0" /></radialGradient>
          <radialGradient id="tb-blue" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#4a8aff" stopOpacity=".9" /><stop offset="1" stopColor="#4a8aff" stopOpacity="0" /></radialGradient>
          <radialGradient id="tb-red" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ff4a4a" stopOpacity=".85" /><stop offset="1" stopColor="#ff4a4a" stopOpacity="0" /></radialGradient>
          <radialGradient id="tb-lamp" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ffd890" stopOpacity=".7" /><stop offset="1" stopColor="#ffd890" stopOpacity="0" /></radialGradient>
          <linearGradient id="tb-fog" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8a9ac0" stopOpacity="0" /><stop offset="1" stopColor="#8a9ac0" stopOpacity=".35" /></linearGradient>
        </defs>
        <rect width="1600" height="900" fill="url(#tb-sky)" />
        {stars.map((s, i) => <circle key={i} className="star" style={{ animationDelay: `${s.d}s` }} cx={s.x} cy={s.y} r={s.s} fill="#fff" />)}
        <circle cx="1270" cy="150" r="130" fill="url(#tb-moon)" />
        <circle cx="1270" cy="150" r="34" fill="#f6eed6" />
        <circle cx="1258" cy="140" r="6" fill="#e2d6b4" /><circle cx="1282" cy="160" r="4" fill="#e2d6b4" />
        <g className="clouds"><ellipse cx="300" cy="200" rx="260" ry="26" fill="#2a3658" opacity=".6" /><ellipse cx="1000" cy="260" rx="320" ry="22" fill="#2a3658" opacity=".5" /><ellipse cx="1500" cy="120" rx="200" ry="18" fill="#2a3658" opacity=".5" /></g>
        <g opacity=".7"><Layer blds={far} base={640} fill="#1a2440" lit winCol="#c8a868" /></g>
        <rect y="600" width="1600" height="140" fill="url(#tb-fog)" />
        <Layer blds={mid} base={720} fill="#121a30" lit winCol="#f2c86a" />
        <Layer blds={near} base={800} fill="#0b111f" lit winCol="#f6d27a" />
        {/* rue, trottoir, réverbères */}
        <rect y="800" width="1600" height="100" fill="#0a0e18" />
        <rect y="800" width="1600" height="6" fill="#1c2436" />
        {[160, 560, 960, 1360].map((x) => (
          <g key={x}><ellipse cx={x} cy="812" rx="120" ry="26" fill="url(#tb-lamp)" /><rect x={x - 2} y="690" width="4" height="112" fill="#05070c" /><path d={`M${x} 692 Q${x + 18} 682 ${x + 30} 694`} stroke="#05070c" strokeWidth="4" fill="none" /><circle cx={x + 30} cy="698" r="5" fill="#ffe2a0" /><circle cx={x + 30} cy="700" r="40" fill="url(#tb-lamp)" /></g>
        ))}
        {/* voiture de police et gyrophares */}
        <g transform="translate(700 760)">
          <ellipse className="gyro-b" cx="90" cy="-8" rx="260" ry="120" fill="url(#tb-blue)" />
          <ellipse className="gyro-r" cx="90" cy="-8" rx="260" ry="120" fill="url(#tb-red)" />
          <path d="M0 40 L12 14 L60 8 L80 -14 L150 -14 L172 8 L196 14 L200 40 Z" fill="#05070c" />
          <rect x="104" y="-22" width="22" height="8" rx="2" fill="#2a4aa8" className="gyro-lamp" />
          <circle cx="44" cy="42" r="14" fill="#05070c" /><circle cx="158" cy="42" r="14" fill="#05070c" />
          <path d="M84 -10 L104 -10 L104 6 L74 6 Z M110 -10 L146 -10 L164 6 L110 6 Z" fill="#26324a" />
        </g>
        {/* reflets sur la chaussée mouillée */}
        <g opacity=".35">{[160, 560, 960, 1360].map((x) => <rect key={x} x={x + 22} y="812" width="16" height="70" fill="#ffd890" opacity=".35" />)}</g>
      </svg>
      <div className="rain" />
      <div className="rain r2" />
      <div className="vignette" />
    </div>
  );
}

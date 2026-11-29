// Graphiques SVG légers : courbe (une série, survol avec réticule) et barres groupées recettes / charges.
import { useState } from 'react';

const W = 420, H = 150, PAD = { l: 44, r: 10, t: 10, b: 22 };

export function LineChart({ data, color = '#16A36D', fmt = (v: number) => String(Math.round(v)), label }: { data: { x: string; y: number }[]; color?: string; fmt?: (v: number) => string; label: string }) {
  const [hov, setHov] = useState<number | null>(null);
  if (data.length < 2) return <div className="muted small">Pas encore assez de données ({label}).</div>;
  const ys = data.map((d) => d.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  if (Math.min(...ys) >= 0 && lo < 0) lo = 0;
  const X = (i: number) => PAD.l + (i / (data.length - 1)) * (W - PAD.l - PAD.r);
  const Y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(d.y).toFixed(1)}`).join('');
  const ticks = [lo, (lo + hi) / 2, hi];
  return (
    <svg className="svgchart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}
      onPointerMove={(e) => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * W; setHov(Math.max(0, Math.min(data.length - 1, Math.round(((x - PAD.l) / (W - PAD.l - PAD.r)) * (data.length - 1))))); }}
      onPointerLeave={() => setHov(null)}>
      {ticks.map((t, i) => <g key={i}><line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} stroke="#E6EBE3" /><text x={PAD.l - 6} y={Y(t) + 3} textAnchor="end">{fmt(t)}</text></g>)}
      <text x={PAD.l} y={H - 6}>{data[0].x}</text><text x={W - PAD.r} y={H - 6} textAnchor="end">{data[data.length - 1].x}</text>
      <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      {hov !== null && <g>
        <line x1={X(hov)} x2={X(hov)} y1={PAD.t} y2={H - PAD.b} stroke="#61706A" strokeDasharray="3 3" />
        <circle cx={X(hov)} cy={Y(data[hov].y)} r={4.5} fill={color} stroke="#fff" strokeWidth={2} />
        <rect x={Math.min(W - 128, X(hov) + 6)} y={PAD.t} width={120} height={32} rx={6} fill="#17232B" opacity={0.92} />
        <text x={Math.min(W - 122, X(hov) + 12)} y={PAD.t + 13} style={{ fill: '#cfd8d3' }}>{data[hov].x}</text>
        <text x={Math.min(W - 122, X(hov) + 12)} y={PAD.t + 26} style={{ fill: '#fff', fontWeight: 700 }}>{fmt(data[hov].y)}</text>
      </g>}
    </svg>
  );
}

export const REV_C = '#16A36D', EXP_C = '#C77D2E';

export function RevExpBars({ data, fmt }: { data: { x: string; rev: number; exp: number }[]; fmt: (v: number) => string }) {
  const [hov, setHov] = useState<number | null>(null);
  if (!data.length) return <div className="muted small">Pas encore de mois clôturé.</div>;
  const hi = Math.max(1, ...data.map((d) => Math.max(d.rev, d.exp))) * 1.1;
  const bw = (W - PAD.l - PAD.r) / data.length;
  const Y = (v: number) => PAD.t + (1 - v / hi) * (H - PAD.t - PAD.b);
  return (
    <div>
      <svg className="svgchart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Recettes et charges par mois" onPointerLeave={() => setHov(null)}>
        {[0, hi / 2, hi].map((t, i) => <g key={i}><line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} stroke="#E6EBE3" /><text x={PAD.l - 6} y={Y(t) + 3} textAnchor="end">{fmt(t)}</text></g>)}
        {data.map((d, i) => {
          const x = PAD.l + i * bw, w = Math.max(3, bw / 2 - 3);
          return (
            <g key={i} onPointerEnter={() => setHov(i)}>
              <rect x={x} y={PAD.t} width={bw} height={H - PAD.t - PAD.b} fill="transparent" />
              <path d={barPath(x + 2, Y(d.rev), w, H - PAD.b - Y(d.rev))} fill={REV_C} />
              <path d={barPath(x + 2 + w + 2, Y(d.exp), w, H - PAD.b - Y(d.exp))} fill={EXP_C} />
              <text x={x + bw / 2} y={H - 6} textAnchor="middle">{d.x}</text>
            </g>
          );
        })}
        {hov !== null && <g pointerEvents="none">
          <rect x={Math.min(W - 150, PAD.l + hov * bw + bw)} y={PAD.t} width={144} height={46} rx={6} fill="#17232B" opacity={0.92} />
          <text x={Math.min(W - 144, PAD.l + hov * bw + bw + 6)} y={PAD.t + 14} style={{ fill: '#cfd8d3' }}>{data[hov].x}</text>
          <text x={Math.min(W - 144, PAD.l + hov * bw + bw + 6)} y={PAD.t + 27} style={{ fill: '#fff' }}>Recettes {fmt(data[hov].rev)}</text>
          <text x={Math.min(W - 144, PAD.l + hov * bw + bw + 6)} y={PAD.t + 40} style={{ fill: '#fff' }}>Charges {fmt(data[hov].exp)}</text>
        </g>}
      </svg>
      <div className="legend"><span><i style={{ background: REV_C }} />Recettes</span><span><i style={{ background: EXP_C }} />Charges</span></div>
    </div>
  );
}

/** barre aux extrémités arrondies côté données, ancrée sur la ligne de base */
function barPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

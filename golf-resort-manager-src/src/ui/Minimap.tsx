// Mini-carte interactive : vue d'ensemble du domaine, personnages, véhicules, champ de la caméra ; toucher pour s'y rendre.
import { useEffect, useRef } from 'react';
import type { Ctx } from './GameScreen';
import { WORLD } from '../sim/world';

export function Minimap({ ctx }: { ctx: Ctx }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const base = useRef<{ img: ImageData | null; rev: number; day: number }>({ img: null, rev: -1, day: -1 });
  useEffect(() => {
    const c = cv.current, e = ctx.eng; if (!c || !e) return;
    const S = 176 * 2;
    c.width = S; c.height = S;
    const g = c.getContext('2d')!;
    const rev = ctx.s.world.rev.surf + ctx.s.world.rev.owned * 1000 + ctx.s.world.rev.trees * 7;
    if (!base.current.img || base.current.rev !== rev || base.current.day !== ctx.s.time.day) {
      const { data, size } = e.minimapData();
      const img = g.createImageData(S, S);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const si = Math.floor((i / S) * size), sj = Math.floor((j / S) * size), o = (sj * size + si) * 4, p = (j * S + i) * 4;
        img.data[p] = data[o]; img.data[p + 1] = data[o + 1]; img.data[p + 2] = data[o + 2]; img.data[p + 3] = 255;
      }
      // arbres en points sombres
      const w = ctx.s.world;
      for (let j = 0; j < 384; j += 2) for (let i = 0; i < 384; i += 2) if (w.trees[j * 384 + i]) { const p = (Math.floor((j / 384) * S) * S + Math.floor((i / 384) * S)) * 4; img.data[p] *= 0.55; img.data[p + 1] *= 0.6; img.data[p + 2] *= 0.55; }
      base.current = { img, rev, day: ctx.s.time.day };
    }
    g.putImageData(base.current.img!, 0, 0);
    const k = S / WORLD;
    for (const b of ctx.s.buildings) { if (b.walkable) continue; g.fillStyle = '#F5F7F2'; const [w, d] = b.rot % 2 ? [b.d, b.w] : [b.w, b.d]; g.fillRect((b.x - w / 2) * k, (b.z - d / 2) * k, Math.max(3, w * k), Math.max(3, d * k)); }
    for (const a of ctx.s.agents) { if (a.anim === 'hidden') continue; g.fillStyle = a.kind === 'staff' ? '#D4AF65' : a.kind === 'spectator' ? '#35C9C1' : '#FFFFFF'; g.fillRect(a.x * k - 1.5, a.z * k - 1.5, 3, 3); }
    for (const v of ctx.s.vehicles) { g.fillStyle = v.kind === 'car' ? '#173D4A' : '#E25B4F'; g.fillRect(v.x * k - 2, v.z * k - 2, 4, 4); }
    // champ de vision : coins de l'écran projetés au sol
    const r = e.rig;
    const t = r.target;
    const span = r.dist * 0.6;
    g.save(); g.translate(t.x * k, t.z * k); g.rotate(-r.yaw);
    g.strokeStyle = '#D4AF65'; g.lineWidth = 2.5; g.strokeRect(-span * k, -span * 0.65 * k, span * 2 * k, span * 1.3 * k);
    g.restore();
  });
  const go = (ev: React.PointerEvent) => {
    const e = ctx.eng; if (!e) return;
    const rc = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const x = ((ev.clientX - rc.left) / rc.width) * WORLD, z = ((ev.clientY - rc.top) / rc.height) * WORLD;
    e.follow = null; e.rig.mode = 'free';
    e.rig.focus(x, z);
  };
  return <div className="minimap" onPointerDown={go} onPointerMove={(ev) => { if (ev.buttons) go(ev); }} aria-label="Mini-carte"><canvas ref={cv} /></div>;
}

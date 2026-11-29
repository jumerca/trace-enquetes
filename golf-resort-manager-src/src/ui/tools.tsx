// Outils de la carte : pose de bâtiment, achat de terrain, peinture des surfaces, terraformage, arbres, trous.
import type { GameState } from '../sim/state';
import type { Engine } from '../render/engine';
import type { Ctx } from './GameScreen';
import { BUILDINGS, BuildingType } from '../data/buildings';
import { Surf, SURF } from '../sim/surfaces';
import { canPlace, placeBuilding, buyParcelAt, paintBrush, sculptBrush, treeBrush, setHolePoint, Handle, PAINTABLE, SURF_COST, parcelPrice } from '../sim/editor';
import { TREE_KINDS, TREE_NAMES, TreeSpecies, envById } from '../data/environments';
import { fmtEur } from '../sim/economy';
import { Icon } from './icons';

export type Tool =
  | { kind: 'place'; type: BuildingType; rot: number }
  | { kind: 'land' }
  | { kind: 'paint'; surf: Surf; r: number }
  | { kind: 'sculpt'; mode: 'raise' | 'lower' | 'flatten' | 'smooth'; r: number }
  | { kind: 'trees'; mode: 'plant' | 'remove'; sp: TreeSpecies; r: number }
  | { kind: 'hole'; holeId: number; handle?: Handle };

export const SURF_SWATCH: Partial<Record<Surf, string>> = {
  [Surf.Fairway]: '#68BA4A', [Surf.Green]: '#5CCC5C', [Surf.Fringe]: '#60C050', [Surf.Tee]: '#64C252', [Surf.Bunker]: '#E8D9A8', [Surf.Rough]: '#4F8A35', [Surf.DeepRough]: '#9B9A56', [Surf.Water]: '#3E8FA6', [Surf.Path]: '#CDBE9E', [Surf.Flowers]: '#C94F6A', [Surf.Meadow]: '#8EA454',
};

let lastDragAt = 0;
let lastPos: [number, number] = [0, 0];

export function applyTool(s: GameState, t: Tool, x: number, z: number, how: 'tap' | 'drag'): string | null {
  switch (t.kind) {
    case 'place': return placeBuilding(s, t.type, snap(x), snap(z), t.rot);
    case 'land': return buyParcelAt(s, x, z);
    case 'paint': case 'sculpt': case 'trees': {
      // en glissé, on espace les coups de pinceau
      const now = performance.now();
      if (how === 'drag' && now - lastDragAt < 60 && Math.hypot(x - lastPos[0], z - lastPos[1]) < t.r * 0.45) return null;
      lastDragAt = now; lastPos = [x, z];
      if (t.kind === 'paint') return paintBrush(s, t.surf, x, z, t.r);
      if (t.kind === 'sculpt') return sculptBrush(s, t.mode, x, z, t.r);
      return treeBrush(s, t.mode, x, z, t.r, t.sp);
    }
    case 'hole': return t.handle ? setHolePoint(s, t.holeId, t.handle, x, z) : 'Choisissez d\'abord l\'élément à déplacer';
  }
}
const snap = (v: number) => Math.round(v / 2) * 2;

export function toolGhost(s: GameState, e: Engine, t: Tool, x: number, z: number) {
  if (t.kind === 'place') {
    const L = BUILDINGS[t.type].levels[0];
    const c = canPlace(s, t.type, snap(x), snap(z), t.rot);
    e.setGhost({ x: snap(x), z: snap(z), w: L.w, d: L.d, rot: t.rot, ok: c.ok });
  } else if (t.kind === 'paint' || t.kind === 'sculpt' || t.kind === 'trees') e.setBrush({ x, z, r: t.r, color: t.kind === 'paint' ? SURF_SWATCH[t.surf] : t.kind === 'trees' ? '#83BC53' : '#D4AF65' });
  else if (t.kind === 'hole' && t.handle) e.setBrush({ x, z, r: t.handle === 'pin' ? 1.5 : 8, color: '#D4AF65' });
}

export function ToolBar({ ctx, tool }: { ctx: Ctx; tool: Tool }) {
  const { setTool, s } = ctx;
  const close = <button className="tb" onClick={() => setTool(null)}><Icon n="close" s={18} />Terminer</button>;
  if (tool.kind === 'place') {
    const def = BUILDINGS[tool.type];
    return (
      <div className="toolbar">
        <div style={{ padding: '0 8px', fontSize: 13 }}><b>{def.name}</b><div className="small" style={{ opacity: 0.75 }}>{fmtEur(def.levels[0].cost)} · touchez la carte pour construire</div></div>
        <div className="sep" />
        <button className="tb" onClick={() => setTool({ ...tool, rot: (tool.rot + 1) % 4 })}><Icon n="rotr" s={18} />Pivoter</button>
        {close}
      </div>
    );
  }
  if (tool.kind === 'land') return <div className="toolbar"><div style={{ padding: '0 8px', fontSize: 13 }}><b>Achat de terrain</b><div className="small" style={{ opacity: 0.75 }}>Parcelles dorées à vendre · {fmtEur(parcelPrice(s))} la parcelle de 0,41 ha</div></div><div className="sep" />{close}</div>;
  const radius = (r: number) => (
    <>
      <div className="sep" />
      <button className="tb" onClick={() => setTool({ ...tool, r: Math.max(2, (tool as { r: number }).r - 2) } as Tool)}><Icon n="minus" s={16} />Pinceau</button>
      <div style={{ fontSize: 12, minWidth: 34, textAlign: 'center' }}>{Math.round(r * 2)} m</div>
      <button className="tb" onClick={() => setTool({ ...tool, r: Math.min(30, (tool as { r: number }).r + 2) } as Tool)}><Icon n="plus" s={16} />Pinceau</button>
    </>
  );
  if (tool.kind === 'paint') return (
    <div className="toolbar">
      {PAINTABLE.map((sf) => (
        <button key={sf} className={'tb' + (tool.surf === sf ? ' on' : '')} onClick={() => setTool({ ...tool, surf: sf })} title={`${SURF[sf].name} · ${SURF_COST[sf]} €/m²`}>
          <span className="sw" style={{ background: SURF_SWATCH[sf] }} />{SURF[sf].name}
        </button>
      ))}
      {radius(tool.r)}
      <div className="sep" />{close}
    </div>
  );
  if (tool.kind === 'sculpt') return (
    <div className="toolbar">
      {([['raise', 'Monter'], ['lower', 'Creuser'], ['flatten', 'Aplanir'], ['smooth', 'Adoucir']] as const).map(([m, l]) => <button key={m} className={'tb' + (tool.mode === m ? ' on' : '')} onClick={() => setTool({ ...tool, mode: m })}><Icon n="terrain" s={18} />{l}</button>)}
      {radius(tool.r)}
      <div className="sep" />{close}
    </div>
  );
  if (tool.kind === 'trees') {
    const env = envById(s.envId);
    const kinds = TREE_KINDS.filter((k) => env.trees[k] !== undefined);
    return (
      <div className="toolbar">
        <button className={'tb' + (tool.mode === 'remove' ? ' on' : '')} onClick={() => setTool({ ...tool, mode: 'remove' })}><Icon n="trash" s={18} />Abattre</button>
        {kinds.map((k) => <button key={k} className={'tb' + (tool.mode === 'plant' && tool.sp === k ? ' on' : '')} onClick={() => setTool({ ...tool, mode: 'plant', sp: k })}><Icon n="tree" s={18} />{TREE_NAMES[k]}</button>)}
        {radius(tool.r)}
        <div className="sep" />{close}
      </div>
    );
  }
  const h = s.holes.find((x) => x.id === tool.holeId);
  return (
    <div className="toolbar">
      <div style={{ padding: '0 8px', fontSize: 13 }}><b>Trou n°{h?.number}</b><div className="small" style={{ opacity: 0.75 }}>{tool.handle ? 'Touchez la carte pour placer' : 'Choisissez l\'élément à déplacer'}</div></div>
      <div className="sep" />
      {([['tee', 'Départ'], ['way', 'Dogleg'], ['green', 'Green'], ['pin', 'Drapeau']] as const).map(([k, l]) => <button key={k} className={'tb' + (tool.handle === k ? ' on' : '')} onClick={() => setTool({ ...tool, handle: k })}><Icon n={k === 'pin' ? 'course' : 'pin'} s={18} />{l}</button>)}
      <div className="sep" />{close}
    </div>
  );
}

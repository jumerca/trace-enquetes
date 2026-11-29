// Éléments animés : voitures, tondeuses, voiturette de practice, drapeaux flottant au vent, repères de départ,
// balles au repos et en vol avec leur trajectoire, balles du practice.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameState } from '../sim/state';
import { heightAt } from '../sim/world';
import { courseHoles } from '../sim/state';
import { now } from '../sim/flights';
import { findB, AXES } from '../sim/places';
import type { TP } from '../sim/golf';
import { currentConditions } from '../sim/weather';

function paint(g: THREE.BufferGeometry, c: string) {
  const geo = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(c), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}
const wheel = (x: number, z: number, r = 0.33, w = 0.22) => paint(new THREE.CylinderGeometry(r, r, w, 10).rotateZ(Math.PI / 2).translate(x, r, z), '#1E1E1E');

function carGeo() {
  return mergeGeometries([
    paint(new THREE.BoxGeometry(1.78, 0.62, 4.2).translate(0, 0.62, 0), '#FFFFFF'),
    paint(new THREE.BoxGeometry(1.6, 0.56, 2.2).translate(0, 1.2, -0.25), '#FFFFFF'),
    paint(new THREE.BoxGeometry(1.64, 0.44, 2.0).translate(0, 1.2, -0.25), '#2A3540'),
    paint(new THREE.BoxGeometry(1.5, 0.12, 0.05).translate(0, 0.72, 2.11), '#F2EFD0'),
    paint(new THREE.BoxGeometry(1.5, 0.1, 0.05).translate(0, 0.74, -2.11), '#B8302B'),
    wheel(-0.82, 1.3), wheel(0.82, 1.3), wheel(-0.82, -1.3), wheel(0.82, -1.3),
  ])!;
}
function mowerGeo() {
  return mergeGeometries([
    paint(new THREE.BoxGeometry(1.0, 0.5, 1.7).translate(0, 0.65, 0), '#FFFFFF'),
    paint(new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(0, 1.05, -0.35), '#2B2B2B'),
    paint(new THREE.BoxGeometry(2.3, 0.3, 0.8).translate(0, 0.25, 1.25), '#FFFFFF'),
    paint(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 4).translate(0.4, 1.4, -0.6), '#2B2B2B'),
    paint(new THREE.BoxGeometry(1.2, 0.05, 1.2).translate(0, 2.0, -0.4), '#E9E6DA'),
    wheel(-0.55, -0.55, 0.36, 0.3), wheel(0.55, -0.55, 0.36, 0.3), wheel(-0.5, 0.45, 0.25, 0.2), wheel(0.5, 0.45, 0.25, 0.2),
  ])!;
}
function cartGeo() {
  const posts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[-0.62, 0.55], [0.62, 0.55], [-0.62, -0.95], [0.62, -0.95]]) posts.push(paint(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 4).translate(x, 1.45, z), '#2B2B2B'));
  return mergeGeometries([
    paint(new THREE.BoxGeometry(1.25, 0.42, 2.4).translate(0, 0.5, 0), '#FFFFFF'),
    paint(new THREE.BoxGeometry(1.15, 0.12, 0.7).translate(0, 0.82, -0.2), '#2E3A33'),
    paint(new THREE.BoxGeometry(1.15, 0.45, 0.1).translate(0, 1.05, -0.55), '#2E3A33'),
    paint(new THREE.BoxGeometry(1.2, 0.5, 0.06).translate(0, 1.2, 0.62).rotateX(-0.25), '#9FB7C2'),
    paint(new THREE.BoxGeometry(1.4, 0.08, 2.1).translate(0, 2.05, -0.2), '#FFFFFF'),
    paint(new THREE.CylinderGeometry(0.16, 0.15, 0.85, 8).translate(0, 1.0, -1.05).rotateX(0.2), '#173D4A'),
    ...posts,
    wheel(-0.6, 0.8, 0.22, 0.18), wheel(0.6, 0.8, 0.22, 0.18), wheel(-0.6, -0.8, 0.22, 0.18), wheel(0.6, -0.8, 0.22, 0.18),
  ])!;
}
function pickerGeo() {
  const cage: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 5; k++) cage.push(paint(new THREE.BoxGeometry(0.05, 1.1, 1.3).translate(-0.6 + k * 0.3, 1.35, 0), '#2B2B2B'));
  return mergeGeometries([
    paint(new THREE.BoxGeometry(1.2, 0.5, 2.2).translate(0, 0.55, 0), '#FFFFFF'),
    paint(new THREE.BoxGeometry(1.3, 0.06, 1.4).translate(0, 1.95, 0), '#FFFFFF'),
    ...cage,
    paint(new THREE.BoxGeometry(2.6, 0.25, 0.6).translate(0, 0.15, -1.7), '#555555'),
    wheel(-0.6, 0.7, 0.28), wheel(0.6, 0.7, 0.28), wheel(-0.6, -0.7, 0.28), wheel(0.6, -0.7, 0.28),
  ])!;
}

export class DynamicView {
  group = new THREE.Group();
  private cars: THREE.InstancedMesh;
  private mowers: THREE.InstancedMesh;
  private pickers: THREE.InstancedMesh;
  private carts: THREE.InstancedMesh;
  private flags: THREE.Group = new THREE.Group();
  private flagCloth: THREE.Mesh[] = [];
  private tees: THREE.InstancedMesh;
  private balls: THREE.InstancedMesh;
  private trails: THREE.Line[] = [];
  private trailMat = new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.8 });
  private holesKey = '';
  /** balle suivie par la caméra (position courante) */
  followedBall: THREE.Vector3 | null = null;
  shownVehicles: { id: number; x: number; y: number; z: number }[] = [];

  constructor(shadows: boolean) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.cars = new THREE.InstancedMesh(carGeo(), mat, 140);
    this.mowers = new THREE.InstancedMesh(mowerGeo(), mat, 12);
    this.pickers = new THREE.InstancedMesh(pickerGeo(), mat, 4);
    this.carts = new THREE.InstancedMesh(cartGeo(), mat, 40);
    const ballGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this.balls = new THREE.InstancedMesh(ballGeo, new THREE.MeshBasicMaterial({ color: '#FFFFFF' }), 400);
    this.tees = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshLambertMaterial({ color: '#FFFFFF' }), 160);
    for (const m of [this.cars, this.mowers, this.pickers, this.carts, this.balls, this.tees]) { m.count = 0; m.frustumCulled = false; m.castShadow = shadows && m !== this.balls; this.group.add(m); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.group.add(this.flags);
  }

  /** drapeaux et repères de départ (reconstruits si le parcours change) */
  private buildCourse(s: GameState) {
    this.flags.clear(); this.flagCloth = [];
    const pole = new THREE.CylinderGeometry(0.025, 0.025, 2.4, 5).translate(0, 1.2, 0);
    const poleMat = new THREE.MeshLambertMaterial({ color: '#F2F2EE' });
    const holes = courseHoles(s);
    holes.forEach((h) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(pole, poleMat));
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.45, 6, 1).translate(0.35, 2.15, 0), new THREE.MeshLambertMaterial({ color: h.number % 2 ? '#E25B4F' : '#F2C14E', side: THREE.DoubleSide }));
      cloth.userData.base = (cloth.geometry.attributes.position.array as Float32Array).slice();
      g.add(cloth); this.flagCloth.push(cloth);
      g.userData.hole = h.id;
      this.flags.add(g);
    });
    // mobilier : banc et lave-balles aux départs, bornes de distance (200 / 150 / 100 m)
    const furn: THREE.BufferGeometry[] = [];
    for (const h of holes) {
      const pl = [h.tee, ...h.way, h.green];
      const d0 = Math.hypot(pl[1][0] - pl[0][0], pl[1][1] - pl[0][1]) || 1;
      const fx = (pl[1][0] - pl[0][0]) / d0, fz = (pl[1][1] - pl[0][1]) / d0;
      const bx = h.tee[0] - fx * 4 + fz * 9, bz = h.tee[1] - fz * 4 - fx * 9, by = heightAt(s.world, bx, bz);
      const yaw = Math.atan2(fx, fz);
      const bench = [paint(new THREE.BoxGeometry(1.6, 0.06, 0.42).translate(0, 0.45, 0), '#8A5A3B'), paint(new THREE.BoxGeometry(1.6, 0.36, 0.05).translate(0, 0.72, -0.2), '#8A5A3B'), paint(new THREE.BoxGeometry(0.06, 0.45, 0.4).translate(-0.7, 0.22, 0), '#3A3A3A'), paint(new THREE.BoxGeometry(0.06, 0.45, 0.4).translate(0.7, 0.22, 0), '#3A3A3A')];
      for (const g of bench) furn.push(g.rotateY(yaw).translate(bx, by, bz));
      const wx = bx + fx * 2.2, wz = bz + fz * 2.2, wy = heightAt(s.world, wx, wz);
      furn.push(paint(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 5).translate(wx, wy + 0.45, wz), '#2B2B2B'), paint(new THREE.BoxGeometry(0.25, 0.3, 0.2).translate(wx, wy + 0.95, wz), '#123D2D'));
      // bornes de distance sur le bord du fairway
      const len = pl.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - pl[i - 1][0], p[1] - pl[i - 1][1]) : 0), 0);
      [[200, '#3E6FC6'], [150, '#F5F7F2'], [100, '#E25B4F']].forEach(([m, col]) => {
        const at = len - (m as number); if (at < 40) return;
        let acc = 0;
        for (let i = 1; i < pl.length; i++) {
          const L = Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]);
          if (acc + L >= at) {
            const t = (at - acc) / L, ux = (pl[i][0] - pl[i - 1][0]) / L, uz = (pl[i][1] - pl[i - 1][1]) / L;
            const x = pl[i - 1][0] + (pl[i][0] - pl[i - 1][0]) * t + uz * 17, z = pl[i - 1][1] + (pl[i][1] - pl[i - 1][1]) * t - ux * 17;
            furn.push(paint(new THREE.CylinderGeometry(0.07, 0.07, 0.75, 6).translate(x, heightAt(s.world, x, z) + 0.37, z), col as string));
            break;
          }
          acc += L;
        }
      });
    }
    if (furn.length) { const fm = new THREE.Mesh(mergeGeometries(furn)!, new THREE.MeshLambertMaterial({ vertexColors: true })); fm.castShadow = true; this.flags.add(fm); }
    // panneaux numérotés aux départs
    for (const h of holes) {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const x = c.getContext('2d')!;
      x.fillStyle = '#123D2D'; x.beginPath(); x.arc(32, 32, 30, 0, Math.PI * 2); x.fill();
      x.strokeStyle = '#D4AF65'; x.lineWidth = 4; x.stroke();
      x.fillStyle = '#F5F7F2'; x.font = 'bold 30px Outfit, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(h.number), 32, 34);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: true }));
      sp.scale.set(2.2, 2.2, 1);
      sp.position.set(h.tee[0] - 6, heightAt(s.world, h.tee[0] - 6, h.tee[1]) + 2.6, h.tee[1]);
      sp.userData.sign = true;
      this.flags.add(sp);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 5).translate(0, 0.8, 0), new THREE.MeshLambertMaterial({ color: '#7B5A3E' }));
      post.position.set(h.tee[0] - 6, heightAt(s.world, h.tee[0] - 6, h.tee[1]), h.tee[1]);
      this.flags.add(post);
    }
  }

  update(s: GameState, realTime: number, followFlight: number | null, camDist = 200) {
    const key = s.holes.map((h) => `${h.id}:${h.tee.join()}:${h.green.join()}`).join('|') + s.world.rev.height;
    if (key !== this.holesKey) { this.buildCourse(s); this.holesKey = key; }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    const wind = currentConditions(s).wind;
    // drapeaux : position du jour, tissu ondulant dans le sens du vent
    const holes = courseHoles(s);
    let fi = 0;
    for (const g of this.flags.children) {
      if (g.userData.hole === undefined) continue;
      const h = holes.find((x) => x.id === g.userData.hole);
      if (!h) continue;
      g.position.set(h.pin[0], heightAt(s.world, h.pin[0], h.pin[1]), h.pin[1]);
      g.rotation.y = -wind.dir;
      const cloth = this.flagCloth[fi++];
      const base = cloth.userData.base as Float32Array, pos = cloth.geometry.attributes.position as THREE.BufferAttribute;
      const amp = Math.min(0.18, 0.03 + wind.speed * 0.012);
      for (let i = 0; i < pos.count; i++) { const x = base[i * 3]; pos.setZ(i, Math.sin(realTime * (3 + wind.speed * 0.4) + x * 6) * amp * x * 1.6); }
      pos.needsUpdate = true;
    }
    // véhicules
    let nc = 0, nm = 0, np = 0, nk = 0;
    this.shownVehicles = [];
    for (const veh of s.vehicles) {
      const y = heightAt(s.world, veh.x, veh.z);
      q.setFromAxisAngle(up, veh.yaw);
      m.compose(v.set(veh.x, y, veh.z), q, one);
      this.shownVehicles.push({ id: veh.id, x: veh.x, y: y + 1, z: veh.z });
      if (veh.kind === 'car' && nc < 140) { this.cars.setMatrixAt(nc, m); this.cars.setColorAt(nc, c.set(veh.color)); nc++; }
      else if ((veh.kind === 'mower' || veh.kind === 'greensmower') && nm < 12) { this.mowers.setMatrixAt(nm, m); this.mowers.setColorAt(nm, c.set(veh.color)); nm++; }
      else if (veh.kind === 'cart' && nk < 40) { this.carts.setMatrixAt(nk, m); this.carts.setColorAt(nk, c.set(veh.color)); nk++; }
      else if (veh.kind === 'picker' && np < 4) { this.pickers.setMatrixAt(np, m); this.pickers.setColorAt(np, c.set(veh.color)); np++; }
    }
    this.cars.count = nc; this.mowers.count = nm; this.pickers.count = np; this.carts.count = nk;
    for (const mm of [this.cars, this.mowers, this.pickers, this.carts]) { mm.instanceMatrix.needsUpdate = true; if (mm.instanceColor) mm.instanceColor.needsUpdate = true; }
    // repères de départ (blancs/jaunes/rouges)
    let nt = 0;
    const tc = ['#F5F7F2', '#F2C14E', '#E25B4F'];
    for (const h of holes) {
      const dx = (h.way[0] ?? h.green)[0] - h.tee[0], dz = (h.way[0] ?? h.green)[1] - h.tee[1], L = Math.hypot(dx, dz) || 1;
      [0, 7, 14].forEach((off, k) => {
        for (const side of [-2.2, 2.2]) {
          if (nt >= 160) return;
          const x = h.tee[0] + (dx / L) * off - (dz / L) * side, z = h.tee[1] + (dz / L) * off + (dx / L) * side;
          m.compose(v.set(x, heightAt(s.world, x, z) + 0.15, z), q.identity(), one);
          this.tees.setMatrixAt(nt, m); this.tees.setColorAt(nt, c.set(tc[k])); nt++;
        }
      });
    }
    this.tees.count = nt; this.tees.instanceMatrix.needsUpdate = true; if (this.tees.instanceColor) this.tees.instanceColor.needsUpdate = true;
    // balles
    let nb = 0;
    const t = now(s);
    const bs = Math.max(1, Math.min(3, camDist / 40)); // grossies avec le dézoom pour rester visibles
    this.followedBall = null;
    let trail = 0;
    for (const f of s.flights) {
      f.balls.forEach((b, i) => {
        if (b.holed || nb >= 400) return;
        const inFlight = f.shot && f.shot.member === i && f.shot.phase === 'flight' && f.shot.shot;
        if (inFlight) return;
        m.compose(v.set(b.x, heightAt(s.world, b.x, b.z) + 0.11 * bs, b.z), q.identity(), new THREE.Vector3(bs, bs, bs));
        this.balls.setMatrixAt(nb++, m);
      });
      if (f.shot && f.shot.phase === 'flight' && f.shot.shot) {
        const p = samplePath(f.shot.shot.path, t - f.shot.start);
        m.compose(v.set(p.x, p.y + 0.11 * bs, p.z), q.identity(), new THREE.Vector3(bs, bs, bs));
        this.balls.setMatrixAt(nb++, m);
        if (followFlight === f.id) this.followedBall = new THREE.Vector3(p.x, p.y, p.z);
        // traînée du coup
        if (f.shot.shot.kind !== 'putt') this.setTrail(trail++, f.shot.shot.path, t - f.shot.start, followFlight === f.id);
      }
    }
    // balles du practice
    const pr = findB(s, 'practice');
    if (pr) {
      const dir = AXES[pr.rot];
      for (const a of s.agents) {
        if (a.state !== 'practice' || (a.anim !== 'iron' && a.anim !== 'drive') || nb >= 400) continue;
        const dt = t - a.animT - 1.1;
        if (dt < 0 || dt > 5) continue;
        const L = a.anim === 'drive' ? 190 + (a.id % 30) : 120 + (a.id % 40);
        const u = dt / 5, lat = ((a.id * 13) % 21) - 10;
        const x = a.x + dir[0] * L * u + -dir[1] * lat * u, z = a.z + dir[1] * L * u + dir[0] * lat * u;
        const y = heightAt(s.world, a.x, a.z) + 1 + 4 * (L / 6) * u * (1 - u);
        m.compose(v.set(x, y, z), q.identity(), new THREE.Vector3(bs, bs, bs));
        this.balls.setMatrixAt(nb++, m);
      }
    }
    this.balls.count = nb; this.balls.instanceMatrix.needsUpdate = true;
    for (let k = trail; k < this.trails.length; k++) this.trails[k].visible = false;
  }

  private setTrail(k: number, path: TP[], t: number, strong: boolean) {
    let line = this.trails[k];
    if (!line) { line = new THREE.Line(new THREE.BufferGeometry(), this.trailMat); line.frustumCulled = false; this.trails.push(line); this.group.add(line); }
    const pts: number[] = [];
    for (const p of path) { if (p.t > t) break; pts.push(p.x, p.y + 0.2, p.z); }
    const cur = samplePath(path, t); pts.push(cur.x, cur.y + 0.2, cur.z);
    line.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    line.geometry.computeBoundingSphere();
    line.visible = true;
    (line.material as THREE.LineBasicMaterial).opacity = strong ? 0.95 : 0.6;
  }
}

export function samplePath(path: TP[], t: number) {
  if (t <= path[0].t) return path[0];
  for (let i = 1; i < path.length; i++) if (path[i].t >= t) {
    const a = path[i - 1], b = path[i], u = (t - a.t) / Math.max(1e-6, b.t - a.t);
    return { t, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
  }
  return path[path.length - 1];
}

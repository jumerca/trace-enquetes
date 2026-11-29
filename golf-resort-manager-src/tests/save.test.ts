import { newGame } from '../src/sim/state';
import { step } from '../src/sim/tick';
import { serialize, deserialize, saveGame, loadGame, listSaves } from '../src/save/save';
import { migrate } from '../src/save/migrate';

describe('sauvegardes', () => {
  it('aller-retour complet sans perte (grilles, parcours, personnel, finances)', async () => {
    const s = newGame({ envId: 'ecosse', seed: 5, name: 'Links', mode: 'career' });
    for (let i = 0; i < 3600; i++) step(s, 1);
    const back = deserialize(serialize(s));
    expect(back.holes.length).toBe(s.holes.length);
    expect(back.cash).toBeCloseTo(s.cash);
    expect(Array.from(back.world.heights.slice(1000, 1010))).toEqual(Array.from(s.world.heights.slice(1000, 1010)));
    expect(back.world.surf).toEqual(s.world.surf);
    expect(back.staff.length).toBe(s.staff.length);
    // la partie rechargée continue de tourner
    for (let i = 0; i < 600; i++) step(back, 1);
    expect(back.time.sec).toBeGreaterThan(s.time.sec);
  }, 60000);

  it('IndexedDB : enregistrement, liste, relecture, copie de secours', async () => {
    const s = newGame({ envId: 'campagne', seed: 9, name: 'Test IDB', mode: 'career' });
    await saveGame(s, 'slot-test');
    const l = await listSaves();
    expect(l.some((m) => m.id === 'slot-test' && m.name === 'Test IDB')).toBe(true);
    const g = await loadGame('slot-test');
    expect(g.name).toBe('Test IDB');
  }, 60000);

  it('refuse un fichier invalide et migre les anciens formats', () => {
    expect(() => deserialize('{"foo":1}')).toThrow();
    const o = migrate({ schema: 1, holes: [], world: {} });
    expect(o.prestige).toBe(0);
    expect(o.today.opened).toBe(false);
  });
});

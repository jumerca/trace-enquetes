import { createGame } from '../src/sim/remote';
import { newGame } from '../src/sim/state';

// Sans Web Worker (navigateur ou hébergeur qui les refuse), la création se fait sur place et donne le même domaine.
describe('création d\'un domaine', () => {
  it('repli sans Web Worker : même résultat que la création directe', async () => {
    const o = { envId: 'campagne', seed: 4321, name: 'Test', mode: 'sandbox' as const };
    const a = await createGame(o), b = newGame(o);
    expect(a.world.surf).toEqual(b.world.surf);
    expect(a.holes).toEqual(b.holes);
    expect(a.cash).toBe(5_000_000);
  });
});

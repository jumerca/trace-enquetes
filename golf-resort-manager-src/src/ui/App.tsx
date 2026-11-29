// Navigation entre écrans : titre, nouvelle partie, chargement, jeu. Retour systématique à l'écran précédent.
import { useState } from 'react';
import type { GameState } from '../sim/state';
import { Title } from './Title';
import { NewGame } from './NewGame';
import { LoadScreen } from './LoadScreen';
import { GameScreen } from './GameScreen';
import { audio } from '../audio/audio';

export type Screen = { k: 'title' } | { k: 'new' } | { k: 'load' } | { k: 'game'; s: GameState };

export function App() {
  const [screen, setScreen] = useState<Screen>({ k: 'title' });
  const go = (s: Screen) => { audio.unlock(); setScreen(s); };
  if (screen.k === 'new') return <NewGame onBack={() => go({ k: 'title' })} onStart={(s) => go({ k: 'game', s })} />;
  if (screen.k === 'load') return <LoadScreen onBack={() => go({ k: 'title' })} onLoad={(s) => go({ k: 'game', s })} />;
  if (screen.k === 'game') return <GameScreen key={screen.s.careerId} state={screen.s} onQuit={() => go({ k: 'title' })} />;
  return <Title onNew={() => go({ k: 'new' })} onLoad={() => go({ k: 'load' })} onContinue={(s) => go({ k: 'game', s })} />;
}

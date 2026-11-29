// Tutoriel de premier lancement : visite guidée des éléments de l'interface, passable à tout moment.
import { useEffect, useState } from 'react';

const STEPS: { title: string; text: string; target?: string }[] = [
  { title: 'Bienvenue dans votre domaine', text: 'Vous dirigez un petit golf de 9 trous. Les golfeurs arrivent en voiture, jouent réellement chaque coup, puis jugent leur visite. Votre objectif : en faire une destination de prestige sans faire faillite.' },
  { title: 'La barre d\'état', text: 'Date et heure, météo, trésorerie, visiteurs présents, satisfaction, réputation et effectif. Touchez la météo pour connaître la raison d\'une fermeture du parcours.', target: '.kpis' },
  { title: 'Le temps', text: '×1 à ×8 font défiler les journées : à ×8, un mois passe en dix minutes. Le bouton ▶ revient au temps réel pour regarder un coup ou une compétition. « ⏭ » et « 7j » simulent un jour ou une semaine en arrière-plan. Raccourcis : Espace pause, 0 temps réel, 1 à 4 pour ×1 à ×8.', target: '.speed' },
  { title: 'Se déplacer', text: 'Glissez pour déplacer la vue, pincez ou utilisez la molette pour zoomer, deux doigts ou clic droit pour pivoter et incliner. La mini-carte vous emmène partout d\'un toucher.', target: '.minimap' },
  { title: 'Observer', text: 'Touchez un golfeur, un salarié ou un bâtiment pour ouvrir sa fiche. Depuis la fiche d\'un golfeur, suivez sa partie avec les caméras derrière le joueur, latérale, vue du trou ou retransmission TV.', target: '.camtools' },
  { title: 'Gérer', text: 'Le menu principal regroupe tout : tarifs et avis (Domaine), bâtiments et terrain (Construction), entretien et créateur de parcours (Parcours), recrutement (Personnel), compétitions, finances et statistiques.', target: '.nav' },
  { title: 'Premiers objectifs', text: '1. Regardez les premiers avis clients (Domaine). 2. Ajustez les green fees. 3. Organisez une Coupe du Club. 4. Lancez l\'analyse du parcours. 5. Économisez pour un pro shop. Bon jeu !' },
];

export function Tutorial({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const st = STEPS[i];
  useEffect(() => {
    const el = st.target ? document.querySelector(st.target) as HTMLElement | null : null;
    if (el) el.classList.add('tuto-hl');
    return () => el?.classList.remove('tuto-hl');
  }, [st.target]);
  return (
    <div className="tuto" role="dialog" aria-label="Tutoriel">
      <div className="small gold" style={{ fontWeight: 700, letterSpacing: '.08em' }}>ÉTAPE {i + 1} / {STEPS.length}</div>
      <h3>{st.title}</h3>
      <p>{st.text}</p>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn sm ghost" onClick={onDone}>Passer</button>
        {i > 0 && <button className="btn sm ghost" onClick={() => setI(i - 1)}>Précédent</button>}
        <button className="btn sm" onClick={() => (i + 1 < STEPS.length ? setI(i + 1) : onDone())}>{i + 1 < STEPS.length ? 'Suivant' : 'Commencer'}</button>
      </div>
    </div>
  );
}

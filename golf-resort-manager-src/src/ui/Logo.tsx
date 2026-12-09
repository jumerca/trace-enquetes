// Logo « dessin animé » de l'écran titre et de l'écran de chargement : écusson rond dessiné (colline, green,
// drapeau, balle), titre en lettres rondes épaisses cernées de vert foncé, ruban doré « MANAGER ».
const O = '#0E4D2C';

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <div className={'glogo' + (small ? ' small' : '')} role="img" aria-label="Golf Resort Manager — A JLG Creative Game">
      <svg className="emb" viewBox="0 0 120 124" aria-hidden="true">
        <defs>
          <clipPath id="glogo-c"><circle cx="60" cy="58" r="48" /></clipPath>
          <linearGradient id="glogo-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4FC3F0" /><stop offset="1" stopColor="#B8ECFF" /></linearGradient>
        </defs>
        <circle cx="60" cy="64" r="55" fill={O} />
        <circle cx="60" cy="58" r="55" fill={O} />
        <circle cx="60" cy="58" r="50" fill="#FFFFFF" />
        <g clipPath="url(#glogo-c)">
          <rect x="0" y="0" width="120" height="120" fill="url(#glogo-sky)" />
          <path d="M26 34 a7 7 0 0 1 12 -5 a9 9 0 0 1 16 4 a6 6 0 0 1 2 11 h-28 a6 6 0 0 1 -2 -10z" fill="#FFFFFF" />
          <path d="M8 74 C 30 56, 52 60, 70 66 S 104 58, 116 54 L116 120 L8 120Z" fill="#3FA34D" stroke={O} strokeWidth="3" />
          <path d="M4 90 C 30 74, 62 78, 84 82 S 110 76, 118 72 L118 120 L4 120Z" fill="#7BD35A" stroke={O} strokeWidth="3" />
          <path d="M14 104 C 40 92, 70 96, 112 88" fill="none" stroke="#A8EA7E" strokeWidth="5" strokeLinecap="round" />
          <ellipse cx="80" cy="80" rx="17" ry="5" fill="#A8EA7E" stroke={O} strokeWidth="2.5" />
          <rect x="78.5" y="30" width="3.4" height="50" rx="1.7" fill="#FFFFFF" stroke={O} strokeWidth="2" />
          <path d="M82 31 C 92 28, 98 35, 108 31 C 104 38, 104 43, 107 49 C 97 52, 91 45, 82 48Z" fill="#F05A4F" stroke={O} strokeWidth="2.5" strokeLinejoin="round" />
        </g>
        <circle cx="60" cy="58" r="48" fill="none" stroke={O} strokeWidth="3" />
        <circle cx="42" cy="84" r="14" fill="#FFFFFF" stroke={O} strokeWidth="3" />
        <g fill="#CFE3D6">
          <circle cx="37" cy="80" r="1.8" /><circle cx="43" cy="78" r="1.8" /><circle cx="48" cy="82" r="1.8" />
          <circle cx="39" cy="87" r="1.8" /><circle cx="45" cy="88" r="1.8" /><circle cx="35" cy="84" r="1.5" />
        </g>
        <path d="M34 77 a10 10 0 0 1 8 -4" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <div className="l1">GOLF RESORT</div>
      <div className="ribbon"><span>MANAGER</span></div>
      <div className="by">A JLG CREATIVE GAME</div>
    </div>
  );
}

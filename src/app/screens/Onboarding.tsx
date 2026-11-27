import { useRef, useState } from 'react';
import { ArtCircuit, ArtMat, ArtPinch } from '../../design/art';
import { BrandLogo } from '../../design/Logo';
import { Button } from '../../design/ui';
import { useApp } from '../store';

const SLIDES = [
  { art: <ArtMat />, title: 'Posez le tapis', text: 'Imprimez le tapis EduMinds et posez-le à plat. Votre téléphone s’en sert pour installer l’atelier sur la table.' },
  { art: <ArtPinch />, title: 'Pincez et placez', text: 'Choisissez un composant, pincez-le devant la caméra et relâchez-le sur le tapis. Tout se fait de la main.' },
  { art: <ArtCircuit />, title: 'Reliez et observez', text: 'Tirez un fil d’une prise à l’autre : le courant circule, la LED s’allume, et vous voyez ce qui casse.' },
];

export function Onboarding() {
  const [i, setI] = useState(0);
  const [dir, setDir] = useState<'next' | 'prev'>('next');
  const set = useApp((s) => s.set);
  const x0 = useRef<number | null>(null);
  const last = i === SLIDES.length - 1;
  const finish = () => set({ onboarded: true });
  const move = (d: number) => { const n = Math.min(SLIDES.length - 1, Math.max(0, i + d)); if (n !== i) { setDir(d > 0 ? 'next' : 'prev'); setI(n); } };
  return (
    <div className="onb" role="dialog" aria-label="Présentation"
      onTouchStart={(e) => { x0.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (x0.current === null) return; const dx = e.changedTouches[0].clientX - x0.current; x0.current = null; if (Math.abs(dx) > 50) move(dx < 0 ? 1 : -1); }}>
      <header className="onb__top"><BrandLogo variant="horizontal" height={28} /><span className="grow" />{!last && <button className="btn btn--ghost btn--sm" onClick={finish}>Passer</button>}</header>
      <div className={`onb__main onb__main--${dir}`} key={i}>
        <div className="onb__art">{SLIDES[i].art}</div>
        <div className="onb__copy"><h1>{SLIDES[i].title}</h1><p>{SLIDES[i].text}</p></div>
      </div>
      <footer className="onb__foot">
        <div className="dots" aria-hidden="true">{SLIDES.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
        <Button variant="primary" size="lg" block onClick={() => (last ? finish() : move(1))}>{last ? 'Commencer' : 'Continuer'}</Button>
      </footer>
    </div>
  );
}

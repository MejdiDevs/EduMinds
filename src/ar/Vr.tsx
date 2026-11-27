/**
 * VR mode (Pro): the screen is split in two, one picture per eye, for a cardboard-style headset.
 * The phone has one camera, so both eyes get the same video; the disparity is added on top:
 *  - the virtual scene is rendered from two cameras 6.3 cm apart (ArScene `eye`),
 *  - the video is shifted by the disparity of the table plane, so cards and their models still coincide
 *    at the table's depth while everything above it gets real parallax.
 */
import { useEffect, useRef } from 'react';
import { ArScene, fmtA } from './ArScene';
import { CardLabels } from './ArScreen';
import { live, useAr } from './arStore';
import { Icon } from '../design/icons';
import type { Lab } from '../app/labs';

export const IPD_CM = 6.3;

/** One eye's copy of the camera picture, drawn from the master element and shifted by the table's disparity. */
function Backdrop({ master, eye }: { master: HTMLVideoElement | HTMLCanvasElement | null; eye: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0, depth = 30;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const c = ref.current;
      if (!c || !master) return;
      const w = master instanceof HTMLVideoElement ? master.videoWidth : master.width, h = master instanceof HTMLVideoElement ? master.videoHeight : master.height;
      if (!w || !h) return;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      c.getContext('2d')!.drawImage(master, 0, 0, w, h);
      // disparity of the table plane, in frame pixels, then in CSS pixels
      if (live.cards.length) depth += (live.cards.reduce((t, k) => t + k.t[2], 0) / live.cards.length - depth) * 0.1;
      const f = live.frame?.f ?? 1000, fw = live.frame?.w ?? w;
      c.style.transform = `translateX(${(-(f * eye) / Math.max(10, depth)) * (c.clientWidth / fw)}px)`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [master, eye]);
  return <canvas ref={ref} className="vr-bg" />;
}

function EyeHud({ lab, stepTitle, stepNo }: { lab?: Lab; stepTitle?: string; stepNo?: string }) {
  const supply = useAr((s) => s.snapshot?.supply);
  return (
    <div className="vr-hud">
      {lab && stepTitle ? <><span className="vr-hud__n">{stepNo}</span><b>{stepTitle}</b></> : <b>{lab ? 'Mission terminée' : 'Mode libre'}</b>}
      {supply?.present && <span className="vr-hud__i"><Icon name="bolt" size={13} />{supply.tripped ? 'coupée' : fmtA(supply.i)}</span>}
    </div>
  );
}

export function VrStage({ master, aspect, ids, lab, stepTitle, stepNo, onExit }: {
  master: HTMLVideoElement | HTMLCanvasElement | null; aspect: number; ids: number[]; lab?: Lab; stepTitle?: string; stepNo?: string; onExit(): void;
}) {
  const tracked = useAr((s) => s.tracked);
  return (
    <div className="vr-root" role="region" aria-label="Mode VR">
      {[-1, 1].map((side) => (
        <div key={side} className="vr-eye" data-eye={side < 0 ? 'left' : 'right'}>
          <div className="vr-frame" style={{ aspectRatio: String(aspect), ['--aspect' as string]: aspect }}>
            <Backdrop master={master} eye={(side * IPD_CM) / 2} />
            <ArScene eye={(side * IPD_CM) / 2} dpr={[1, 1.5]} />
            <CardLabels ids={ids} vr />
          </div>
          <div className="vr-vignette" aria-hidden="true" />
          {tracked === 0 && <div className="vr-hint">Regardez les cartes</div>}
          <EyeHud lab={lab} stepTitle={stepTitle} stepNo={stepNo} />
        </div>
      ))}
      <div className="vr-divider" aria-hidden="true" />
      <button className="vr-exit" aria-label="Quitter le mode VR" onClick={onExit}><Icon name="close" size={20} /></button>
      <div className="vr-rotate" role="alert"><Icon name="refresh" size={28} /><b>Tournez le téléphone en paysage</b><span>Puis glissez-le dans le casque.</span><button className="btn btn--secondary btn--sm" onClick={onExit}>Quitter le VR</button></div>
    </div>
  );
}

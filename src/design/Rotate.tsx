import { AppIcon } from './Logo';

/** Asks for landscape. Always mounted; CSS shows it in portrait and fades it away the moment the phone is turned. */
export function RotatePrompt({ onLeave }: { onLeave(): void }) {
  return (
    <div className="rotate" role="alert" aria-live="assertive">
      <span className="rotate__glow" aria-hidden="true" />
      <div className="rotate__card">
        <div className="rotate__stage" aria-hidden="true">
          <svg className="rotate__arc" viewBox="0 0 160 160"><path d="M30 118A64 64 0 0 1 118 30" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 12" /><path d="M104 22l16 6-8 15" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <div className="rotate__phone"><AppIcon size={30} /></div>
        </div>
        <h2>Tournez votre téléphone</h2>
        <p>L’atelier s’utilise en paysage : ainsi tout le tapis tient dans l’image.</p>
        <button className="btn btn--ghost btn--sm rotate__leave" onClick={onLeave}>Quitter l’atelier</button>
      </div>
    </div>
  );
}

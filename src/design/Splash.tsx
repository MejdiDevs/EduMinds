import { useEffect, useState } from 'react';
import { BrandLogo } from './Logo';

/** Shown once per launch on the brand's navy (the same colour as the system splash screen), then fades out. */
export function Splash({ onDone }: { onDone(): void }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setOut(true), 1500), b = setTimeout(onDone, 2000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className={`splash${out ? ' is-out' : ''}`} role="status" aria-label="EduMinds">
      <span className="splash__glow" aria-hidden="true" />
      <span className="splash__swoosh" aria-hidden="true" />
      <div className="splash__core">
        <BrandLogo variant="stacked" tone="dark" height={176} className="splash__logo" />
        <p className="splash__tag">Apprenez. Explorez. Innovez.</p>
      </div>
    </div>
  );
}

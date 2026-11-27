import { useRef } from 'react';
import { ArtVR, LabScene } from './art';
import { Icon } from './icons';
import { Button } from './ui';
import { FEATURE_PITCH, PLAN_INFO, planFor, type Feature, type Plan } from '../app/plans';
import { go } from '../app/router';
import { useApp } from '../app/store';
import { usePresence } from './motion';

/** A small tag for what a plan unlocks. */
export function PlanTag({ plan, children }: { plan: Plan; children?: React.ReactNode }) {
  return <span className={`plantag plantag--${plan}`}><Icon name="star" size={11} />{children ?? PLAN_INFO[plan].name}</span>;
}

/** Bottom sheet that explains one locked feature and sends the user to the plans. Opened with useApp.getState().openUpsell(feature). */
export function UpsellSheet() {
  const f = useApp((s) => s.upsell) as Feature | null;
  const close = useApp((s) => s.closeUpsell);
  const last = useRef<Feature>('vr');
  if (f) last.current = f;
  const pres = usePresence(!!f, 320);
  if (!pres.mounted) return null;
  const pitch = FEATURE_PITCH[last.current], plan = planFor(last.current);
  return (
    <div className="sheet-wrap" data-state={pres.state} role="dialog" aria-modal="true" aria-label={pitch.title} onClick={close}>
      <div className="upsheet grain" onClick={(e) => e.stopPropagation()}>
        <span className="sheet__grab" />
        <div className="upsheet__art">{last.current === 'vr' ? <ArtVR /> : <LabScene lab="tp3" />}</div>
        <PlanTag plan={plan} />
        <h2>{pitch.title}</h2>
        <p>{pitch.text}</p>
        <div className="stack">
          <Button variant="primary" size="lg" block onClick={() => { close(); go('/pro'); }}>Voir {PLAN_INFO[plan].name}</Button>
          <Button variant="ghost" block onClick={close}>Plus tard</Button>
        </div>
      </div>
    </div>
  );
}

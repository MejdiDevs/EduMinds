import { useApp } from './store';
import type { Lab, LabCtx } from './labs';

/** Mark every step of the lab that the live circuit satisfies (kept once achieved). */
export function completeLab(lab: Lab, ctx: LabCtx, doneIds: string[]) {
  for (const s of lab.steps) if (!doneIds.includes(s.id) && s.done(ctx)) useApp.getState().completeStep(lab.id, s.id);
}

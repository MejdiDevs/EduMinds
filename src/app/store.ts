import { create } from 'zustand';

const KEY = 'eduminds.v1';

import type { Plan } from './plans';
import type { CustomLab } from './labs';

export type Quality = 'fast' | 'balanced' | 'precise';
export const QUALITY_WIDTH: Record<Quality, number> = { fast: 640, balanced: 960, precise: 1280 };

interface Persisted {
  onboarded: boolean;
  /** the sign-in / sign-up page after the intro has been passed (for now it always just continues) */
  welcomed: boolean;
  fov: number;
  /** let the app measure the camera's field of view from the cards */
  autoFov: boolean;
  quality: Quality;
  labels: boolean;
  /** send the workbench's tracking state to the dev server (to find a problem seen on a phone) */
  diag: boolean;
  progress: Record<string, string[]>; // lab id -> completed step ids
  installDismissed: boolean;
  /** subscription tier (dummy billing) */
  plan: Plan;
  /** teacher-made TPs, kept on this device */
  customLabs: CustomLab[];
  /** when the Pro suggestion on Home was last dismissed (ms): it comes back after a week, never more */
  proNudgeAt: number;
  /** dummy account: nothing is sent anywhere */
  user: { name: string; email: string; school: string } | null;
}
const defaults: Persisted = { onboarded: false, welcomed: false, fov: 66, autoFov: true, quality: 'balanced', labels: true, diag: false, progress: {}, installDismissed: false, user: null, plan: 'free', customLabs: [], proNudgeAt: 0 };

function load(): Persisted {
  try { return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Persisted>) }; } catch { return defaults; }
}

interface AppState extends Persisted {
  /** the feature the upgrade sheet is about (null = closed) */
  upsell: import('./plans').Feature | null;
  toast: string | null;
  installEvent: Event | null;
  installed: boolean;
  online: boolean;
  offlineReady: boolean;
  updateReady: boolean;
  set(p: Partial<Persisted>): void;
  completeStep(lab: string, step: string): void;
  resetProgress(): void;
  say(msg: string | null): void;
  openUpsell(f: import('./plans').Feature): void;
  closeUpsell(): void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const useApp = create<AppState>((set, get) => ({
  ...load(),
  upsell: null, toast: null, installEvent: null, installed: false, online: typeof navigator === 'undefined' ? true : navigator.onLine, offlineReady: false, updateReady: false,
  set: (p) => { set(p); persist(get()); },
  completeStep: (lab, step) => {
    const cur = get().progress[lab] ?? [];
    if (cur.includes(step)) return;
    set({ progress: { ...get().progress, [lab]: [...cur, step] } });
    persist(get());
  },
  resetProgress: () => { set({ progress: {} }); persist(get()); },
  openUpsell: (f) => set({ upsell: f }),
  closeUpsell: () => set({ upsell: null }),
  say: (toast) => { set({ toast }); clearTimeout(timer); if (toast) timer = setTimeout(() => set({ toast: null }), 3200); },
}));

function persist(s: AppState) {
  const out: Persisted = { onboarded: s.onboarded, welcomed: s.welcomed, fov: s.fov, autoFov: s.autoFov, quality: s.quality, labels: s.labels, diag: s.diag, progress: s.progress, installDismissed: s.installDismissed, user: s.user, plan: s.plan, customLabs: s.customLabs, proNudgeAt: s.proNudgeAt };
  try { localStorage.setItem(KEY, JSON.stringify(out)); } catch { /* private mode */ }
}

// install + connectivity events, wired once
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useApp.setState({ installEvent: e }); });
  window.addEventListener('appinstalled', () => useApp.setState({ installed: true, installEvent: null }));
  // navigator.onLine only knows about the network interface, not the internet: also probe for real
  const probe = async () => {
    if (!navigator.onLine) { useApp.setState({ online: false }); return; }
    try { await fetch(`/manifest.webmanifest?ping=${Date.now()}`, { cache: 'no-store' }); useApp.setState({ online: true }); } catch { useApp.setState({ online: false }); }
  };
  window.addEventListener('online', () => void probe());
  window.addEventListener('offline', () => useApp.setState({ online: false }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void probe(); });
  setInterval(() => { if (!document.hidden) void probe(); }, 15000);
  void probe();
  if (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone) useApp.setState({ installed: true });
}

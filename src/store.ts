import { create } from 'zustand';
import { analyze, canPlace, emptyLayout, type Analysis, type Layout } from './core/connectivity';
import type { SocketId } from './core/geometry';
import { addPart, addWire, makePart, movePart, removePart, removeWire, setParams } from './core/ops';
import { PART_DEFS, type PartType } from './core/parts';
import { createSimClient, type SimClient } from './sim/client';
import type { SimEvent, Snapshot } from './sim/engine';
import { PRESETS } from './presets';

export type Tool =
  | { kind: 'select' }
  | { kind: 'place'; type: PartType; rot: 0 | 1 | 2 | 3; params: Record<string, number | boolean> }
  | { kind: 'wire'; from: SocketId | null };
export type ViewMode = 'normal' | 'voltage' | 'connections';
export type Selection = { kind: 'part' | 'wire'; id: string } | null;
export interface FxEvent extends SimEvent { id: number; at: number }

interface State {
  layout: Layout;
  analysis: Analysis;
  past: Layout[];
  future: Layout[];
  version: number;
  tool: Tool;
  hover: SocketId | null;
  selected: Selection;
  view: ViewMode;
  running: boolean;
  speed: number;
  snapshot: Snapshot | null;
  fx: FxEvent[];
  toast: string | null;
  presetId: string;

  setTool(t: Tool): void;
  setHover(s: SocketId | null): void;
  select(s: Selection): void;
  setView(v: ViewMode): void;
  setRunning(r: boolean): void;
  setSpeed(s: number): void;
  rotateTool(): void;
  placeAt(col: number, row: number): void;
  wireClick(socket: SocketId): void;
  removeSelected(): void;
  updateParams(id: string, params: Record<string, number | boolean>, commit?: boolean): void;
  rotateSelected(): void;
  loadPreset(id: string): void;
  undo(): void;
  redo(): void;
  clear(): void;
  resetParts(): void;
  rearmSupply(): void;
  say(msg: string | null): void;
}

let client: SimClient | null = null;
let fxId = 1;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

const initial = PRESETS[0].build();

export const useStore = create<State>((set, get) => {
  const commit = (layout: Layout, keepHistory = true) => {
    const s = get();
    const version = s.version + 1;
    set({
      layout, analysis: analyze(layout), version,
      past: keepHistory ? [...s.past.slice(-60), s.layout] : s.past,
      future: keepHistory ? [] : s.future,
    });
    client?.send({ type: 'layout', layout, version });
  };
  const fail = (reason: string) => get().say(reason);

  return {
    layout: initial,
    analysis: analyze(initial),
    past: [], future: [], version: 0,
    tool: { kind: 'select' },
    hover: null,
    selected: null,
    view: 'normal',
    running: true,
    speed: 1,
    snapshot: null,
    fx: [],
    toast: null,
    presetId: PRESETS[0].id,

    setTool: (tool) => set({ tool, selected: null }),
    setHover: (hover) => { if (get().hover !== hover) set({ hover }); },
    select: (selected) => set({ selected }),
    setView: (view) => set({ view }),
    setRunning: (running) => { set({ running }); client?.send({ type: 'run', running }); },
    setSpeed: (speed) => { set({ speed }); client?.send({ type: 'speed', speed }); },
    say: (toast) => {
      set({ toast });
      clearTimeout(toastTimer);
      if (toast) toastTimer = setTimeout(() => set({ toast: null }), 3200);
    },

    rotateTool: () => {
      const t = get().tool;
      if (t.kind === 'place') set({ tool: { ...t, rot: (((t.rot + 1) % 4) as 0 | 1 | 2 | 3) } });
    },

    placeAt: (col, row) => {
      const { tool, layout } = get();
      if (tool.kind !== 'place') return;
      const part = makePart(layout, tool.type, col, row, tool.rot, tool.params);
      const r = addPart(layout, part);
      if (!r.ok) return fail(`Impossible ici : ${r.reason}`);
      commit(r.layout);
      set({ selected: { kind: 'part', id: r.value.id } });
    },

    wireClick: (socket) => {
      const { tool, layout } = get();
      if (tool.kind !== 'wire') return;
      if (!tool.from) { set({ tool: { kind: 'wire', from: socket } }); return; }
      if (tool.from === socket) { set({ tool: { kind: 'wire', from: null } }); return; }
      const r = addWire(layout, tool.from, socket);
      if (!r.ok) return fail(`Fil impossible : ${r.reason}`);
      commit(r.layout);
      set({ tool: { kind: 'wire', from: null } });
    },

    removeSelected: () => {
      const { selected, layout } = get();
      if (!selected) return;
      commit(selected.kind === 'part' ? removePart(layout, selected.id) : removeWire(layout, selected.id));
      set({ selected: null });
    },

    updateParams: (id, params, commitHistory = true) => {
      const layout = setParams(get().layout, id, params);
      if (layout === get().layout) return;
      commit(layout, commitHistory);
    },

    rotateSelected: () => {
      const { selected, layout } = get();
      if (selected?.kind !== 'part') return;
      const p = layout.parts[selected.id];
      const r = movePart(layout, p.id, p.col, p.row, (((p.rot + 1) % 4) as 0 | 1 | 2 | 3));
      if (!r.ok) return fail(`Rotation impossible : ${r.reason}`);
      commit(r.layout);
    },

    loadPreset: (id) => {
      const preset = PRESETS.find((p) => p.id === id);
      if (!preset) return;
      set({ presetId: id, selected: null, tool: { kind: 'select' }, fx: [] });
      commit(preset.build(), false);
      set({ past: [], future: [] });
      client?.send({ type: 'reset' });
      get().say(preset.hint);
    },

    undo: () => {
      const { past, layout, future } = get();
      if (!past.length) return;
      const prev = past[past.length - 1];
      set({ past: past.slice(0, -1), future: [layout, ...future], layout: prev, analysis: analyze(prev), version: get().version + 1, selected: null });
      client?.send({ type: 'layout', layout: prev, version: get().version });
    },
    redo: () => {
      const { past, layout, future } = get();
      if (!future.length) return;
      const next = future[0];
      set({ past: [...past, layout], future: future.slice(1), layout: next, analysis: analyze(next), version: get().version + 1, selected: null });
      client?.send({ type: 'layout', layout: next, version: get().version });
    },
    clear: () => { commit(emptyLayout()); set({ selected: null }); },
    resetParts: () => { client?.send({ type: 'reset' }); set({ fx: [] }); },
    rearmSupply: () => client?.send({ type: 'resetSupply' }),
  };
});

/** Start the worker once. Safe to call twice (hot reload). */
export function startSim() {
  if (client) return;
  client = createSimClient((snapshot) => {
    const s = useStore.getState();
    if (snapshot.version !== s.version) return; // stale: the layout changed since
    const now = performance.now();
    const fx = snapshot.events.length
      ? [...s.fx.filter((f) => now - f.at < 12000), ...snapshot.events.map((e) => ({ ...e, id: fxId++, at: now }))]
      : s.fx;
    useStore.setState({ snapshot, fx });
  });
  const s = useStore.getState();
  client.send({ type: 'layout', layout: s.layout, version: s.version });
}

export { PART_DEFS, canPlace };

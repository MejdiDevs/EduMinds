import { useEffect } from 'react';
import { Scene } from '../scene/Scene';
import { startSim, useStore } from '../store';
import { Hud } from './Hud';
import './bench.css';

export default function BenchScreen() {
  useEffect(() => {
    startSim();
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
      const s = useStore.getState();
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? s.redo() : s.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); s.redo(); return; }
      if (k === 'r') { s.tool.kind === 'place' ? s.rotateTool() : s.rotateSelected(); }
      else if (k === 'delete' || k === 'backspace') s.removeSelected();
      else if (k === 'escape') { s.setTool({ kind: 'select' }); s.select(null); }
      else if (k === 'w') s.setTool({ kind: 'wire', from: null });
      else if (k === ' ') { e.preventDefault(); s.setRunning(!s.running); }
    };
    window.addEventListener('keydown', onKey);
    const q = new URLSearchParams(location.search);
    const st = useStore.getState();
    st.loadPreset(q.get('preset') ?? 'tp1-1k');
    if (q.get('view')) st.setView(q.get('view') as 'normal' | 'voltage' | 'connections');
    if (q.get('speed')) st.setSpeed(Number(q.get('speed')));
    if (q.get('paused') === '1') st.setRunning(false);
    if (q.get('press') === '1') { const b = Object.values(st.layout.parts).find((p) => p.type === 'button'); if (b) st.updateParams(b.id, { pressed: true }, false); }
    if (import.meta.env.DEV) (window as unknown as { __edu: unknown }).__edu = { store: useStore };
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="bench app">
      <div className="stage"><Scene /></div>
      <Hud />
      <a className="bench__exit" href="#/reglages">Quitter le banc d’essai</a>
    </div>
  );
}

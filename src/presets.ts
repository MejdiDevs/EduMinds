/**
 * Curriculum circuits built through the same operations the UI uses, so every preset
 * is also a connectivity test. Numbers match the EduMinds Python simulator's fixtures.
 */
import { addPart, addWire, makePart, setParams } from './core/ops';
import { emptyLayout, type Layout } from './core/connectivity';
import { termId, railId, type SocketId } from './core/geometry';
import type { PartType } from './core/parts';

class Builder {
  layout: Layout = emptyLayout();
  part(type: PartType, col: number, row: number, params: Record<string, number | boolean> = {}, rot: 0 | 1 | 2 | 3 = 0) {
    const r = addPart(this.layout, makePart(this.layout, type, col, row, rot, params));
    if (!r.ok) throw new Error(`preset: ${type} at ${col},${row}: ${r.reason}`);
    this.layout = r.layout;
    return r.value.id;
  }
  wire(a: SocketId, b: SocketId, color?: string) {
    const r = addWire(this.layout, a, b, color);
    if (!r.ok) throw new Error(`preset: wire ${a}-${b}: ${r.reason}`);
    this.layout = r.layout;
  }
  set(id: string, params: Record<string, number | boolean>) { this.layout = setParams(this.layout, id, params); }
}

export interface Preset { id: string; label: string; hint: string; build: () => Layout }

/** TP1: 12 V, switch, resistor, LED. */
export function tp1(resistance: number, closed = true): Layout {
  const b = new Builder();
  b.wire('sup:pos', railId('t+', 1), '#e53935');
  b.wire('sup:neg', railId('t-', 1), '#1e1e1e');
  b.wire(railId('t+', 2), termId(5, 0), '#e53935');
  b.part('switch', 5, 2, { closed });
  b.part('resistor', 8, 1, { resistance });
  b.part('led', 12, 3);
  b.wire(termId(13, 0), railId('t-', 2), '#1e1e1e');
  return b.layout;
}

/** TP2: 12 V -> 3.3 V regulator -> potentiometer -> sensor. */
export function tp2(): Layout {
  const b = new Builder();
  b.wire('sup:pos', railId('t+', 1), '#e53935');
  b.wire('sup:neg', railId('t-', 1), '#1e1e1e');
  b.part('regulator', 5, 1); // vin c5? pins at b5(vin) b6(gnd) b7(vout)
  b.wire(railId('t+', 2), termId(5, 0), '#e53935'); // vin strip col 5
  b.wire(railId('t-', 3), termId(6, 0), '#1e1e1e'); // gnd strip col 6
  b.part('pot', 10, 1, { wiper: 0.5 }); // a10 w11 b12
  b.wire(termId(7, 0), termId(10, 0), '#fdd835'); // vout -> pot a
  b.part('sensor', 15, 1); // pos15 neg16
  b.wire(termId(11, 0), termId(15, 0), '#43a047'); // wiper -> sensor +
  b.wire(termId(16, 0), railId('t-', 4), '#1e1e1e');
  return b.layout;
}

/** TP3: 12 V, 500 mA fuse, push button: pressing it shorts the supply through the fuse. */
export function tp3(pressed = false): Layout {
  const b = new Builder();
  b.wire('sup:pos', railId('t+', 1), '#e53935');
  b.wire('sup:neg', railId('t-', 1), '#1e1e1e');
  b.wire(railId('t+', 2), termId(5, 0), '#e53935');
  b.part('fuse', 5, 2);
  b.part('button', 9, 3, { pressed }); // d9 shares the fuse's column-9 strip
  b.wire(termId(12, 0), railId('t-', 2), '#1e1e1e');
  return b.layout;
}

export const PRESETS: Preset[] = [
  { id: 'tp1-1k', label: 'TP1 · 1 kΩ', hint: 'LED allumée, environ 10 mA', build: () => tp1(1000) },
  { id: 'tp1-220', label: 'TP1 · 220 Ω', hint: 'La LED grille (45 mA) et la résistance chauffe', build: () => tp1(220) },
  { id: 'tp1-open', label: 'TP1 · interrupteur ouvert', hint: 'Fermez l’interrupteur en cliquant dessus', build: () => tp1(1000, false) },
  { id: 'tp2', label: 'TP2 · régulateur + capteur', hint: 'Capteur alimenté à environ 3,14 V', build: tp2 },
  { id: 'tp3', label: 'TP3 · fusible + bouton', hint: 'Maintenez le bouton : le fusible fond', build: () => tp3(false) },
  { id: 'empty', label: 'Plaque vide', hint: 'Posez vos pièces', build: emptyLayout },
];

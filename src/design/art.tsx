import type { ReactNode } from 'react';
import type { ReactElement } from 'react';

/** A little 6x6 code on a card, rotated: the illustration vocabulary of the app. */
export const Code = ({ x, y, r = 0, seed = 1, paper = '#fffdf9', ink = '#0b132b' }: { x: number; y: number; r?: number; seed?: number; paper?: string; ink?: string }) => {
  const cells: ReactElement[] = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const edge = i === 0 || j === 0 || i === 5 || j === 5;
    if (edge || ((i * 7 + j * 13 + seed) % 5 < 2)) cells.push(<rect key={`${i}-${j}`} x={i * 8 - 24} y={j * 8 - 24} width="8" height="8" fill={ink} />);
  }
  return <g transform={`translate(${x} ${y}) rotate(${r})`}><rect x="-31" y="-31" width="62" height="62" rx="8" fill={paper} /><rect x="-31" y="-31" width="62" height="62" rx="8" fill="none" stroke={ink} strokeOpacity=".12" />{cells}</g>;
};

/** the EduMinds mat: four corner codes on a sheet, a circuit lighting up in the middle */
export const ArtMat = () => (
  <svg viewBox="0 0 320 200" overflow="visible" role="img" aria-label="Le tapis EduMinds avec ses quatre repères">
    <g transform="translate(160 112) skewX(-14) scale(1 .62)">
      <rect x="-124" y="-96" width="248" height="192" rx="12" fill="#fffdf9" filter="url(#f-shadow)" />
      <rect x="-124" y="-96" width="248" height="192" rx="12" fill="none" stroke="#0b132b" strokeOpacity=".12" />
      {[[-96, -68, 1], [96, -68, 2], [-96, 68, 3], [96, 68, 4]].map(([x, y, k]) => <Code key={k} x={x} y={y} seed={k + 2} paper="#fffdf9" />)}
    </g>
    <Battery x={110} y={114} s={0.95} /><Resistor x={164} y={126} s={0.95} /><Led x={218} y={104} s={1.15} />
    <path d="M122 142C142 156 176 156 198 142" fill="none" stroke="#1d7f9e" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 7" className="flow" />
  </svg>
);
/** a hand pinching a component above the mat */
export const ArtPinch = () => (
  <svg viewBox="0 0 320 200" overflow="visible" role="img" aria-label="Une main qui pince un composant">
    <ellipse cx="160" cy="176" rx="104" ry="12" fill="#4a2d08" opacity=".14" />
    <g className="pulse"><circle cx="160" cy="106" r="38" fill="url(#g-sky)" /></g>
    <Led x={160} y={112} s={1.5} />
    <path d="M118 36c10-8 22-6 28 6l16 30M206 30c-8-10-22-8-30 4l-18 34" fill="none" stroke="#0b132b" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M110 40c-6 18-4 34 8 48M214 34c8 16 6 34-6 48" fill="none" stroke="#f4d6b0" strokeWidth="5" strokeLinecap="round" opacity=".9" />
    <circle cx="160" cy="76" r="7" fill="#d97706" /><circle cx="160" cy="76" r="15" fill="none" stroke="#d97706" strokeOpacity=".45" strokeWidth="2" />
  </svg>
);
/** a circuit that works: current flowing round a loop */
export const ArtCircuit = () => (
  <svg viewBox="0 0 320 200" overflow="visible" role="img" aria-label="Un circuit dont le courant circule">
    <ellipse cx="160" cy="176" rx="116" ry="11" fill="#4a2d08" opacity=".14" />
    <path d="M70 116C70 76 110 62 160 62s90 14 90 54" fill="none" stroke="#5bc0de" strokeOpacity=".4" strokeWidth="8" strokeLinecap="round" />
    <path className="flow" d="M70 116C70 76 110 62 160 62s90 14 90 54" fill="none" stroke="#1d7f9e" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 11" />
    <Battery x={70} y={124} s={1.15} /><Resistor x={160} y={70} s={1.15} /><Led x={250} y={116} s={1.45} />
    <g className="pulse"><circle cx="250" cy="96" r="30" fill="url(#g-amber)" /></g>
  </svg>
);

/* ---------- component illustrations: the real parts, as printed on the cards ---------- */

/** Shared gradients and filters. Render once near the root; every illustration refers to them by id. */
export const ArtDefs = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="g-amber"><stop offset="0" stopColor="#ffb347" stopOpacity="0.95" /><stop offset="0.45" stopColor="#ec8d1e" stopOpacity="0.45" /><stop offset="1" stopColor="#d97706" stopOpacity="0" /></radialGradient>
      <radialGradient id="g-sky"><stop offset="0" stopColor="#8fdcf2" stopOpacity="0.9" /><stop offset="0.5" stopColor="#5bc0de" stopOpacity="0.35" /><stop offset="1" stopColor="#5bc0de" stopOpacity="0" /></radialGradient>
      <linearGradient id="g-dome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff8a6b" /><stop offset="1" stopColor="#d8402b" /></linearGradient>
      <linearGradient id="g-navy" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a3760" /><stop offset="1" stopColor="#0b132b" /></linearGradient>
      <linearGradient id="g-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4dcb8" /><stop offset="0.55" stopColor="#e2bd8a" /><stop offset="1" stopColor="#c99a62" /></linearGradient>
      <linearGradient id="g-glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity="0.95" /><stop offset="1" stopColor="#cfe6ee" stopOpacity="0.7" /></linearGradient>
      <linearGradient id="g-paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#f6ecda" /></linearGradient>
      <filter id="f-shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#4a2d08" floodOpacity="0.28" /></filter>
      <filter id="f-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
    </defs>
  </svg>
);

const T = (x: number, y: number, s = 1, r = 0) => `translate(${x} ${y}) rotate(${r}) scale(${s}) translate(-50 -50)`;

export const Led = ({ x = 50, y = 50, s = 1, r = 0, on = true, color }: { x?: number; y?: number; s?: number; r?: number; on?: boolean; color?: string }) => (
  <g transform={T(x, y, s, r)}>
    {on && <circle className="pulse" cx="50" cy="40" r="46" fill={color ? color : 'url(#g-amber)'} opacity={color ? 0.28 : 1} />}
    <path d="M43 66v26M57 66v20" stroke="#9fb0c2" strokeWidth="3.2" strokeLinecap="round" />
    <rect x="32" y="62" width="36" height="7" rx="2.5" fill="#b83423" />
    <path d="M36 64V40a14 14 0 0 1 28 0v24Z" fill={color ?? 'url(#g-dome)'} />
    <path d="M41 42a9 9 0 0 1 6-9" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="3.4" strokeLinecap="round" />
  </g>
);
export const Resistor = ({ x = 50, y = 50, s = 1, r = 0 }: { x?: number; y?: number; s?: number; r?: number }) => (
  <g transform={T(x, y, s, r)}>
    <path d="M4 50h22M74 50h22" stroke="#9fb0c2" strokeWidth="3.2" strokeLinecap="round" />
    <path d="M24 42a6 6 0 0 1 6-6h40a6 6 0 0 1 6 6v16a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6Z" fill="url(#g-body)" />
    {[[34, '#7a3f17'], [43, '#15141a'], [52, '#c8442f'], [66, '#d6a21e']].map(([bx, c]) => <rect key={String(bx)} x={bx as number} y="36" width="5" height="28" fill={c as string} />)}
    <path d="M28 40h44" stroke="#fff" strokeOpacity=".5" strokeWidth="2.4" strokeLinecap="round" />
  </g>
);
export const Battery = ({ x = 50, y = 50, s = 1, r = 0 }: { x?: number; y?: number; s?: number; r?: number }) => (
  <g transform={T(x, y, s, r)}>
    <rect x="14" y="32" width="72" height="46" rx="9" fill="url(#g-navy)" />
    <rect x="14" y="52" width="72" height="9" fill="#d97706" />
    <circle cx="34" cy="28" r="7" fill="#e5604d" /><circle cx="34" cy="28" r="3" fill="#fff" fillOpacity=".5" />
    <circle cx="66" cy="28" r="7" fill="#8da2bb" /><circle cx="66" cy="28" r="3" fill="#fff" fillOpacity=".5" />
    <text x="50" y="73" textAnchor="middle" fontSize="11" fontWeight="800" fill="#f4d6b0" fontFamily="system-ui,sans-serif">12 V</text>
    <path d="M18 38h64" stroke="#fff" strokeOpacity=".18" strokeWidth="2" />
  </g>
);
export const Fuse = ({ x = 50, y = 50, s = 1, r = 0, blown = false }: { x?: number; y?: number; s?: number; r?: number; blown?: boolean }) => (
  <g transform={T(x, y, s, r)}>
    <rect x="16" y="38" width="68" height="26" rx="12" fill="url(#g-glass)" stroke="#8da2bb" strokeOpacity=".7" />
    <rect x="12" y="40" width="16" height="22" rx="5" fill="url(#g-body)" /><rect x="72" y="40" width="16" height="22" rx="5" fill="url(#g-body)" />
    <path d={blown ? 'M28 51h14M58 51h14' : 'M28 51h12l5-8 6 16 5-8h16'} fill="none" stroke="#d97706" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M30 43h40" stroke="#fff" strokeOpacity=".8" strokeWidth="2.4" strokeLinecap="round" />
  </g>
);
export const Diode = ({ x = 50, y = 50, s = 1, r = 0 }: { x?: number; y?: number; s?: number; r?: number }) => (
  <g transform={T(x, y, s, r)}>
    <path d="M4 50h22M74 50h22" stroke="#9fb0c2" strokeWidth="3.2" strokeLinecap="round" />
    <rect x="26" y="40" width="48" height="20" rx="6" fill="url(#g-navy)" />
    <rect x="60" y="40" width="9" height="20" fill="#d6d9de" />
    <path d="M32 44h22" stroke="#fff" strokeOpacity=".25" strokeWidth="2.4" strokeLinecap="round" />
  </g>
);
export const Bulb = ({ x = 50, y = 50, s = 1, r = 0 }: { x?: number; y?: number; s?: number; r?: number }) => (
  <g transform={T(x, y, s, r)}>
    <circle className="pulse" cx="50" cy="40" r="46" fill="url(#g-amber)" />
    <rect x="40" y="64" width="20" height="14" rx="3" fill="#9aa0aa" /><path d="M40 70h20M40 74h20" stroke="#6d737e" strokeWidth="1.6" />
    <path d="M50 78v10" stroke="#9fb0c2" strokeWidth="3.2" strokeLinecap="round" />
    <circle cx="50" cy="42" r="22" fill="#fff6dc" fillOpacity=".7" stroke="#e9d9ad" />
    <path d="M42 58v-8l4-4 4 6 4-6 4 4v8" fill="none" stroke="#ff9a3a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M38 34a14 14 0 0 1 8-9" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="3" strokeLinecap="round" />
  </g>
);
export const Chip = ({ x = 50, y = 50, s = 1, r = 0 }: { x?: number; y?: number; s?: number; r?: number }) => (
  <g transform={T(x, y, s, r)}>
    <path d="M32 66v14M50 66v14M68 66v14" stroke="#9fb0c2" strokeWidth="4" strokeLinecap="round" />
    <rect x="22" y="28" width="56" height="40" rx="7" fill="url(#g-navy)" />
    <circle cx="33" cy="38" r="3" fill="#5bc0de" />
    <text x="52" y="54" textAnchor="middle" fontSize="11" fontWeight="800" fill="#f4d6b0" fontFamily="system-ui,sans-serif">3,3 V</text>
  </g>
);
export const Button = ({ x = 50, y = 50, s = 1, r = 0 }: { x?: number; y?: number; s?: number; r?: number }) => (
  <g transform={T(x, y, s, r)}>
    <rect x="22" y="40" width="56" height="34" rx="8" fill="url(#g-navy)" />
    <ellipse cx="50" cy="42" rx="17" ry="7" fill="#ec8d1e" /><rect x="33" y="30" width="34" height="12" rx="6" fill="#d97706" />
    <path d="M38 33h12" stroke="#fff" strokeOpacity=".5" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M30 74v10M70 74v10" stroke="#9fb0c2" strokeWidth="3.2" strokeLinecap="round" />
  </g>
);

/** A spot on the bench: a soft contact shadow, and the real part standing on it (no printed card). */
export const PaperCard = ({ x, y, r = 0, s = 1, children }: { x: number; y: number; r?: number; s?: number; seed?: number; children?: ReactNode }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <ellipse cx="0" cy="26" rx="40" ry="11" fill="#4a2d08" opacity=".18" filter="url(#f-soft)" />
    {children}
  </g>
);
const Flow = ({ d }: { d: string }) => <><path d={d} fill="none" stroke="#5bc0de" strokeOpacity=".35" strokeWidth="6" strokeLinecap="round" /><path className="flow" d={d} fill="none" stroke="#1d7f9e" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="1 9" /></>;

/** Hero scene for a lab. The parts rise above their cards on purpose: the art is meant to spill out of whatever holds it. */
export function LabScene({ lab }: { lab: string }) {
  if (lab === 'tp4') return (
    <svg viewBox="0 0 360 230" overflow="visible" aria-hidden="true">
      <Flow d="M118 150C142 112 186 112 212 150" /><Flow d="M214 150C236 116 268 114 288 138" />
      <PaperCard x={76} y={154} r={-5} seed={2}><Led x={0} y={-24} s={1.35} color="#2fd16b" /></PaperCard>
      <PaperCard x={168} y={170} r={3} seed={4}><Led x={0} y={-24} s={1.35} color="#ffd23a" /></PaperCard>
      <PaperCard x={262} y={142} r={-3} seed={7}><Led x={0} y={-24} s={1.35} color="#4aa8ff" /></PaperCard>
    </svg>
  );
  if (lab === 'tp5') return (
    <svg viewBox="0 0 360 230" overflow="visible" aria-hidden="true">
      <Flow d="M110 146C136 108 178 108 204 150" /><Flow d="M206 150C232 112 270 112 296 142" />
      <PaperCard x={76} y={152} r={-6} seed={5}><Battery x={0} y={-12} s={1.05} /></PaperCard>
      <PaperCard x={166} y={176} r={3} seed={8}><Resistor x={0} y={-4} s={1.1} /></PaperCard>
      <PaperCard x={264} y={140} r={-3} seed={7}><Led x={0} y={-30} s={1.5} /></PaperCard>
    </svg>
  );
  if (lab === 'tp6') return (
    <svg viewBox="0 0 360 230" overflow="visible" aria-hidden="true">
      <Flow d="M118 150C142 112 186 112 212 150" /><Flow d="M214 150C236 116 268 114 288 138" />
      <PaperCard x={80} y={150} r={-5} seed={3}><Battery x={0} y={-12} s={1.05} /></PaperCard>
      <PaperCard x={168} y={166} r={3} seed={6}><Fuse x={0} y={-6} s={1.15} /></PaperCard>
      <PaperCard x={262} y={140} r={5} seed={9}><Bulb x={0} y={-30} s={1.5} /></PaperCard>
    </svg>
  );
  if (lab === 'tp7') return (
    <svg viewBox="0 0 360 230" overflow="visible" aria-hidden="true">
      <Flow d="M110 146C136 108 178 108 204 150" /><Flow d="M206 150C232 112 270 112 296 142" />
      <PaperCard x={76} y={152} r={-6} seed={2}><Resistor x={0} y={-4} s={1.1} /></PaperCard>
      <PaperCard x={166} y={176} r={3} seed={10}><Diode x={0} y={-4} s={1.2} /></PaperCard>
      <PaperCard x={264} y={140} r={-3} seed={7}><Led x={0} y={-30} s={1.5} /></PaperCard>
    </svg>
  );
  if (lab === 'tp2') return (
    <svg viewBox="0 0 360 230" overflow="visible" aria-hidden="true">
      <Flow d="M126 150C150 120 190 120 214 150" />
      <PaperCard x={86} y={150} r={-6} seed={2}><Battery x={0} y={-12} s={1.05} /></PaperCard>
      <PaperCard x={250} y={146} r={5} seed={5}><Chip x={0} y={-18} s={1.2} /></PaperCard>
    </svg>
  );
  if (lab === 'tp3') return (
    <svg viewBox="0 0 360 230" overflow="visible" aria-hidden="true">
      <Flow d="M118 150C142 112 186 112 212 150" />
      <PaperCard x={80} y={150} r={-5} seed={3}><Battery x={0} y={-12} s={1.05} /></PaperCard>
      <PaperCard x={168} y={166} r={3} seed={6}><Fuse x={0} y={-6} s={1.15} /></PaperCard>
      <PaperCard x={262} y={140} r={7} seed={9}><Button x={0} y={-14} s={1.15} /></PaperCard>
    </svg>
  );
  return (
    <svg viewBox="0 0 360 230" overflow="visible" aria-hidden="true">
      <Flow d="M110 146C136 108 178 108 204 150" />
      <Flow d="M206 150C232 112 270 112 296 142" />
      <PaperCard x={76} y={152} r={-6} seed={2}><Battery x={0} y={-12} s={1.05} /></PaperCard>
      <PaperCard x={166} y={176} r={3} seed={4}><Resistor x={0} y={-4} s={1.1} /></PaperCard>
      <PaperCard x={264} y={140} r={-3} seed={7}><Led x={0} y={-30} s={1.5} /></PaperCard>
    </svg>
  );
}

/** Small single-part badge used in lists. */
export const PartBadge = ({ part, size = 44 }: { part: 'led' | 'resistor' | 'battery' | 'fuse' | 'chip' | 'button'; size?: number }) => {
  const P = { led: Led, resistor: Resistor, battery: Battery, fuse: Fuse, chip: Chip, button: Button }[part];
  return <svg width={size} height={size} viewBox="0 0 100 100" overflow="visible" aria-hidden="true"><P /></svg>;
};

/** Loose parts for the lesson card: no paper, just the components floating. */
export function LessonArt({ lab }: { lab: string }) {
  return (
    <svg viewBox="0 0 320 150" overflow="visible" aria-hidden="true">
      {lab === 'tp3' ? <><Fuse x={90} y={96} s={1.5} r={-8} /><Button x={226} y={86} s={1.4} r={6} /></>
        : lab === 'tp2' ? <><Battery x={84} y={92} s={1.4} r={-7} /><Chip x={228} y={84} s={1.5} r={5} /></>
        : <><Resistor x={78} y={104} s={1.5} r={-10} /><Led x={218} y={66} s={1.9} r={4} /></>}
    </svg>
  );
}


/** A cardboard-style headset: two lenses, each showing the same circuit. */
export const ArtVR = () => (
  <svg viewBox="0 0 320 190" overflow="visible" aria-hidden="true">
    <ellipse cx="160" cy="168" rx="118" ry="10" fill="#4a2d08" opacity=".16" />
    <path d="M40 74C40 56 52 46 70 46h180c18 0 30 10 30 28v46c0 18-12 28-30 28h-48l-18-24h-48l-18 24H70c-18 0-30-10-30-28V74Z" fill="url(#g-navy)" filter="url(#f-shadow)" />
    <path d="M52 62h216" stroke="#fff" strokeOpacity=".14" strokeWidth="3" strokeLinecap="round" />
    {[100, 220].map((cx) => (
      <g key={cx}>
        <circle cx={cx} cy="98" r="34" fill="#0b132b" />
        <circle cx={cx} cy="98" r="30" fill="#fdf3e1" />
        <circle cx={cx} cy="98" r="30" fill="url(#g-amber)" opacity=".55" />
        <g transform={`translate(${cx} 100) scale(.5)`}><Led x={0} y={0} s={1} /></g>
        <path d={`M${cx - 22} 118a30 30 0 0 0 44 0`} fill="none" stroke="#1d7f9e" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 7" className="flow" />
        <circle cx={cx} cy="98" r="30" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2" />
      </g>
    ))}
    <rect x="152" y="78" width="16" height="40" rx="6" fill="#0b132b" />
    <path d="M40 90H20M280 90h20" stroke="#d97706" strokeWidth="10" strokeLinecap="round" />
  </svg>
);

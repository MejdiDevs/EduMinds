/** The artwork of one card: the code with a white margin, drawn from OpenCV's own dictionary so it always matches the detector. */
import type { Cv } from './cv';
import { VISION } from './config';

export const CARD_PX = 450;   // card art size in pixels (45 mm)
const MARK_PX = 360;          // the black square: 80 % of the card

/** Black/white cells of a marker, row by row, including its 1-cell black border (true = black). */
export function markerCells(cv: Cv, id: number): boolean[][] {
  const dict = cv.getPredefinedDictionary(cv[VISION.dictionary]);
  const n = dict.markerSize + 2;
  const img = new cv.Mat();
  dict.generateImageMarker(id, n * 10, img, 1);
  const cells: boolean[][] = [];
  for (let y = 0; y < n; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < n; x++) row.push(img.data[(y * 10 + 5) * img.cols + (x * 10 + 5)] < 128);
    cells.push(row);
  }
  img.delete(); dict.delete();
  return cells;
}

/** Card art as a canvas (browser only). */
export function cardCanvas(cv: Cv, id: number): HTMLCanvasElement {
  const dict = cv.getPredefinedDictionary(cv[VISION.dictionary]);
  const mk = new cv.Mat();
  dict.generateImageMarker(id, MARK_PX, mk, 1);
  const c = document.createElement('canvas');
  c.width = c.height = CARD_PX;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, CARD_PX, CARD_PX);
  const m = document.createElement('canvas'); m.width = m.height = MARK_PX;
  cv.imshow(m, mk);
  g.imageSmoothingEnabled = false;
  g.drawImage(m, (CARD_PX - MARK_PX) / 2, (CARD_PX - MARK_PX) / 2);
  mk.delete(); dict.delete();
  return c;
}

/** Card art as SVG markup in a 45 x 45 box (units: mm), for the printable card folder. */
export function cardSvgInner(cv: Cv, id: number): string {
  const cells = markerCells(cv, id);
  const n = cells.length, side = 36, off = (45 - side) / 2, cell = side / n;
  let s = `<rect x="0" y="0" width="45" height="45" fill="#fff"/>`;
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!cells[y][x]) { x++; continue; }
      let run = 1;
      while (x + run < n && cells[y][x + run]) run++;
      s += `<rect x="${(off + x * cell).toFixed(3)}" y="${(off + y * cell).toFixed(3)}" width="${(run * cell).toFixed(3)}" height="${cell.toFixed(3)}" fill="#000"/>`;
      x += run;
    }
  }
  return s;
}

/** One-euro filter (Casiez et al. 2012): heavy smoothing when still, almost none when moving fast. */
const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  constructor(private minCutoff = 1.2, private beta = 0.03, private dCutoff = 1.0) {}
  reset() { this.x = null; this.dx = 0; }
  /** value at time step dt (seconds) */
  filter(v: number, dt: number): number {
    if (this.x === null) { this.x = v; return v; }
    const d = (v - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (d - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (v - this.x);
    return this.x;
  }
}

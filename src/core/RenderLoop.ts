/**
 * Main render loop. Owns the rAF tick and delegates to registered frame handlers.
 */
export class RenderLoop {
  private callbacks: Array<(dt: number, now: number) => void> = [];
  private running = false;
  private rafId = 0;

  onFrame(cb: (dt: number, now: number) => void): void {
    this.callbacks.push(cb);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const tick = (nowMs: number) => {
      if (!this.running) return;
      const now = nowMs / 1000;
      const dt = this.lastTime > 0 ? Math.min(now - this.lastTime, 0.05) : 0.016;
      this.lastTime = now;
      for (const cb of this.callbacks) cb(dt, now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.lastTime = -1;
  }

  private lastTime = -1;

  /** Pause-friendly resume: drops accumulated time. */
  resume(): void {
    this.lastTime = -1;
    this.start();
  }
}

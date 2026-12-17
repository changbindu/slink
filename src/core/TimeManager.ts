/**
 * Fixed-timestep simulation clock with accumulator.
 * Rendering frames independently of simulation; handles tab-blur gracefully.
 */
export class TimeManager {
  readonly fixedStep: number;
  readonly maxFrameTime: number;

  private accumulator = 0;
  private lastTime = -1;
  private fixedStepCallbacks: Array<(h: number) => void> = [];

  constructor(fixedHz: number, maxFrameTime = 0.05) {
    this.fixedStep = 1.0 / fixedHz;
    this.maxFrameTime = maxFrameTime;
  }

  onFixedStep(cb: (h: number) => void): void {
    this.fixedStepCallbacks.push(cb);
  }

  /** Call once per rendered frame. Returns the frame delta in seconds. */
  beginFrame(nowSeconds: number): number {
    if (this.lastTime < 0) {
      this.lastTime = nowSeconds;
      return 0;
    }
    let frameDt = nowSeconds - this.lastTime;
    this.lastTime = nowSeconds;
    if (frameDt < 0) frameDt = 0;
    if (frameDt > this.maxFrameTime) frameDt = this.maxFrameTime; // no teleporting after tab blur
    this.accumulator += frameDt;
    return frameDt;
  }

  /** Drain the accumulator, running fixed-step callbacks. */
  drainFixedSteps(): number {
    let steps = 0;
    while (this.accumulator >= this.fixedStep) {
      for (const cb of this.fixedStepCallbacks) cb(this.fixedStep);
      this.accumulator -= this.fixedStep;
      steps++;
      if (steps > 20) {
        // Spiral-of-death guard: drop the backlog.
        this.accumulator = 0;
        break;
      }
    }
    return steps;
  }

  /** Fraction [0,1) of the next fixed step, for interpolation if needed. */
  get alpha(): number {
    return this.accumulator / this.fixedStep;
  }

  reset(): void {
    this.lastTime = -1;
    this.accumulator = 0;
  }
}

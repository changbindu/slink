import { BehaviorStateId, type Behavior } from './BehaviorState';

/**
 * Minimal finite state machine driving the snake's behaviors.
 */
export class StateMachine {
  private states = new Map<BehaviorStateId, Behavior>();
  current: Behavior | null = null;

  add(state: Behavior): void {
    this.states.set(state.id, state);
  }

  init(first: BehaviorStateId, ctx: Parameters<Behavior['enter']>[0]): void {
    const s = this.states.get(first);
    if (s) {
      this.current = s;
      s.enter(ctx);
    }
  }

  transition(next: BehaviorStateId, ctx: Parameters<Behavior['enter']>[0]): void {
    if (this.current && this.current.id === next) return;
    this.current?.exit(ctx);
    const s = this.states.get(next);
    if (!s) return;
    this.current = s;
    s.enter(ctx);
  }

  get id(): BehaviorStateId {
    return this.current?.id ?? BehaviorStateId.Cruise;
  }
}

export const MENU_OPTIONS = [
  {id: 'menu:resume', label: '继续', action: 'resume'},
  {id: 'menu:stop', label: '结束', action: 'stop'},
];

export class PauseMenu {
  constructor(dwell, time) {
    this.dwell = dwell;
    this.index = 0;
    this.deadline = time + dwell;
    this.remaining = null;
  }

  current() {
    const option = MENU_OPTIONS[this.index];
    return {kind: 'menu', id: option.id, ids: [option.id], action: option.action};
  }

  cursor(time) {
    return {
      branch: null,
      ...this.current(),
      remaining: this.remaining ?? Math.max(0, this.deadline - time),
    };
  }

  advance(time) {
    if (this.remaining !== null || time < this.deadline) return null;
    const from = this.current().id;
    const first = this.deadline;
    const steps = Math.floor((time - first) / this.dwell) + 1;
    this.index = (this.index + steps) % MENU_OPTIONS.length;
    this.deadline += steps * this.dwell;
    return {from, to: this.current().id, first, steps};
  }

  freeze(time) {
    this.remaining ??= Math.max(0, this.deadline - time);
  }

  resume(time) {
    if (this.remaining === null) return;
    this.deadline = time + this.remaining;
    this.remaining = null;
  }

  reset(time) {
    this.index = 0;
    this.remaining = null;
    this.deadline = time + this.dwell;
  }
}

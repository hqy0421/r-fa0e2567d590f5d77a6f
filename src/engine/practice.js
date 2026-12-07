import { validateProfile } from '../config/profile.js';
import { buildPlan, ScanClock } from './scan.js';
import { SwitchInput } from './input.js';
import { PauseMenu } from './menu.js';
import { Journal } from '../trace/journal.js';

export class Practice {
  constructor(profile, time) {
    this.profile = validateProfile(profile);
    this.plan = buildPlan(this.profile);
    this.scan = new ScanClock(this.plan, this.profile.dwell, time);
    this.input = new SwitchInput(this.profile);
    this.menu = null;
    this.journal = new Journal(time);
    this.phase = 'running';
    this.targetIndex = 0;
    this.chosen = [];
    this.now = time;
    this.note(time, 'start');
  }

  time(value) {
    this.now = Math.max(value, this.now);
    return this.now;
  }

  activeCursor(time) {
    return this.phase === 'paused' ? this.menu.cursor(time) : this.scan.cursor(time);
  }

  note(time, kind, detail = {}, cursor = this.activeCursor(time)) {
    this.journal.append(time, kind, cursor, detail);
  }

  tick(time) {
    time = this.time(time);
    if (this.phase === 'paused') {
      const step = this.menu.advance(time);
      if (step) {
        this.note(time, 'advance', {
          ...step, first: step.first - this.journal.startTime,
        });
      }
      return;
    }
    if (this.phase !== 'running') return;
    const step = this.scan.advance(time);
    if (step) {
      this.note(time, 'advance', {
        ...step, first: step.first - this.journal.startTime,
      });
    }
  }

  keyDown(code, repeat, time) {
    if (this.phase === 'stopped') return false;
    time = this.time(time);
    this.tick(time);
    if (!this.input.press(code, repeat, time)) return false;
    if (this.phase === 'paused') this.menu.freeze(time);
    else this.scan.freeze(time);
    this.note(time, 'down', {code});
    return true;
  }

  keyUp(code, time) {
    if (this.phase === 'stopped') return false;
    time = this.time(time);
    const stroke = this.input.release(code, time);
    if (!stroke) return false;
    this.note(time, 'up', {code, ...stroke});
    if (this.phase === 'paused') return this.handleMenuStroke(time, stroke);
    if (stroke.kind === 'brief') {
      this.scan.resume(time);
      this.note(time, 'brief', stroke);
      return true;
    }
    if (stroke.kind === 'long') {
      const back = this.scan.leave(time);
      if (back) this.note(time, back.kind, {id: back.id});
      else this.pause(time, 'long-press');
      return true;
    }
    const action = this.scan.activate(time);
    if (action.kind === 'enter') {
      this.note(time, 'enter', {id: action.id});
    } else {
      const goal = this.profile.targets[this.targetIndex] ?? null;
      const match = action.id === goal;
      this.chosen.push({id: action.id, goal, match});
      if (match) this.targetIndex += 1;
      this.note(time, 'select', {id: action.id, goal, match});
    }
    return true;
  }

  handleMenuStroke(time, stroke) {
    // 进菜单的那次长按在 keyUp 前已经结束于暂停，这里不会再被当成菜单选择。
    if (stroke.kind === 'brief') {
      this.menu.resume(time);
      this.note(time, 'brief', stroke);
      return true;
    }
    if (stroke.kind === 'long') {
      // 菜单里的长按不触发任何菜单项，只继续轮转。
      this.menu.resume(time);
      return true;
    }
    const option = this.menu.current();
    this.note(time, 'select', {id: option.id, goal: null, match: null});
    if (option.action === 'resume') this.resume(time, 'menu');
    else this.stop(time, 'menu');
    return true;
  }

  pause(time, reason) {
    if (this.phase !== 'running') return;
    time = this.time(time);
    this.tick(time);
    const canceled = this.input.cancel(time);
    if (canceled) this.note(time, 'cancel', {reason, ...canceled});
    this.scan.freeze(time);
    this.menu ??= new PauseMenu(this.profile.dwell, time);
    this.menu.reset(time);
    this.phase = 'paused';
    this.note(time, 'pause', {reason}, this.scan.cursor(time));
  }

  resume(time, reason = 'resume') {
    if (this.phase !== 'paused') return;
    time = this.time(time);
    this.scan.resume(time);
    this.phase = 'running';
    this.note(time, 'resume', {reason});
  }

  stop(time, reason = 'stop') {
    if (this.phase === 'stopped') return;
    time = this.time(time);
    this.tick(time);
    const canceled = this.input.cancel(time);
    if (canceled) this.note(time, 'cancel', {reason, ...canceled});
    if (this.phase === 'paused') {
      this.scan.freeze(time);
      this.phase = 'stopped';
      this.note(time, 'stop', {reason}, this.scan.cursor(time));
      return;
    }
    this.scan.freeze(time);
    this.phase = 'stopped';
    this.note(time, 'stop', {reason});
  }

  summary() {
    return {
      phase: this.phase, targetIndex: this.targetIndex,
      targetCount: this.profile.targets.length, choices: [...this.chosen],
    };
  }

  export() {
    return this.journal.report(this.profile, this.plan, this.summary());
  }
}

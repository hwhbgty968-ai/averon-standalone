/**
 * Touch controls (virtual joystick + look pad + action buttons) and Gamepad API support.
 * Auto-shows touch controls on touch devices (or if toggled on in settings), and polls standard gamepads every frame.
 */

export interface TouchGamepadHooks {
  setVirtualKey: (code: string, down: boolean) => void;
  addLookDelta: (dx: number, dy: number) => void;
  onInteract: () => void;
  onMenu: () => void;
  onCamera: () => void;
  onRadio: () => void;
  isDriving: () => boolean;
}

export class TouchGamepadController {
  private root: HTMLElement;
  private driveCluster: HTMLElement;
  private footCluster: HTMLElement;
  private visible = false;

  // Virtual joystick state
  private joyTouchId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyKnob!: HTMLElement;

  // Touch-look state (right half of screen)
  private lookTouchId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;

  // Gamepad previous button state for edge-triggered actions
  private prevButtons: boolean[] = [];
  private gpKeys = new Set<string>();
  private touchKeys = new Set<string>();

  constructor(parent: HTMLElement, private hooks: TouchGamepadHooks) {
    this.root = document.createElement('div');
    this.root.className = 'touch-hud';
    this.root.style.display = 'none';

    // Left virtual joystick zone
    const joyBase = document.createElement('div');
    joyBase.className = 'touch-joy interactive';
    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'touch-joy-knob';
    joyBase.appendChild(this.joyKnob);

    // Right-side action clusters (on-foot vs driving)
    this.footCluster = document.createElement('div');
    this.footCluster.className = 'touch-actions interactive';
    this.footCluster.append(
      this.makeHoldBtn('Sprint', 'ShiftLeft', 'secondary'),
      this.makeHoldBtn('Jump', 'Space', 'secondary'),
      this.makeTapBtn('Interact (E)', () => this.hooks.onInteract(), 'primary'),
      this.makeTapBtn('Cam (V)', () => this.hooks.onCamera(), 'mini'),
      this.makeTapBtn('Menu (B)', () => this.hooks.onMenu(), 'mini')
    );

    this.driveCluster = document.createElement('div');
    this.driveCluster.className = 'touch-actions interactive';
    this.driveCluster.style.display = 'none';
    this.driveCluster.append(
      this.makeHoldBtn('Brake / Rev', 'KeyS', 'danger'),
      this.makeHoldBtn('Gas', 'KeyW', 'primary'),
      this.makeHoldBtn('Boost', 'ShiftLeft', 'accent'),
      this.makeHoldBtn('Drift', 'Space', 'secondary'),
      this.makeTapBtn('Exit (E)', () => this.hooks.onInteract(), 'mini'),
      this.makeTapBtn('Radio', () => this.hooks.onRadio(), 'mini'),
      this.makeTapBtn('Cam', () => this.hooks.onCamera(), 'mini')
    );

    this.root.append(joyBase, this.footCluster, this.driveCluster);
    parent.appendChild(this.root);

    this.bindTouch(joyBase);

    // Auto-enable on touch-capable devices
    const hasTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches);
    if (hasTouch) this.setVisible(true);
    window.addEventListener(
      'touchstart',
      () => {
        if (!this.visible) this.setVisible(true);
      },
      { passive: true, once: true }
    );
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(show: boolean): void {
    this.visible = show;
    this.root.style.display = show ? 'block' : 'none';
    if (typeof document !== 'undefined') document.body.classList.toggle('touch-on', show);
    if (!show) {
      for (const k of this.touchKeys) this.hooks.setVirtualKey(k, false);
      this.touchKeys.clear();
    }
  }

  private setTouchKey(code: string, down: boolean): void {
    if (down) this.touchKeys.add(code);
    else this.touchKeys.delete(code);
    this.hooks.setVirtualKey(code, down);
  }

  private makeHoldBtn(label: string, code: string, kind: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = `touch-btn ${kind}`;
    b.textContent = label;
    const down = (e: Event): void => {
      e.preventDefault();
      b.classList.add('pressed');
      this.setTouchKey(code, true);
    };
    const up = (e: Event): void => {
      e.preventDefault();
      b.classList.remove('pressed');
      this.setTouchKey(code, false);
    };
    b.addEventListener('touchstart', down, { passive: false });
    b.addEventListener('touchend', up, { passive: false });
    b.addEventListener('touchcancel', up, { passive: false });
    b.addEventListener('mousedown', down);
    b.addEventListener('mouseup', up);
    b.addEventListener('mouseleave', up);
    return b;
  }

  private makeTapBtn(label: string, fn: () => void, kind: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = `touch-btn ${kind}`;
    b.textContent = label;
    b.addEventListener('touchstart', (e) => {
      e.preventDefault();
      b.classList.add('pressed');
      fn();
    }, { passive: false });
    b.addEventListener('touchend', () => b.classList.remove('pressed'));
    b.addEventListener('click', (e) => {
      e.preventDefault();
      fn();
    });
    return b;
  }

  private bindTouch(joyBase: HTMLElement): void {
    const MAX_R = 42;
    const updateJoy = (cx: number, cy: number): void => {
      let dx = cx - this.joyOriginX;
      let dy = cy - this.joyOriginY;
      const dist = Math.hypot(dx, dy);
      if (dist > MAX_R) {
        dx = (dx / dist) * MAX_R;
        dy = (dy / dist) * MAX_R;
      }
      this.joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / MAX_R;
      const ny = dy / MAX_R;
      this.setTouchKey('KeyA', nx < -0.24);
      this.setTouchKey('KeyD', nx > 0.24);
      if (!this.hooks.isDriving()) {
        this.setTouchKey('KeyW', ny < -0.24);
        this.setTouchKey('KeyS', ny > 0.24);
      }
    };

    const resetJoy = (): void => {
      this.joyTouchId = null;
      this.joyKnob.style.transform = 'translate(0px, 0px)';
      this.setTouchKey('KeyA', false);
      this.setTouchKey('KeyD', false);
      if (!this.hooks.isDriving()) {
        this.setTouchKey('KeyW', false);
        this.setTouchKey('KeyS', false);
      }
    };

    joyBase.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      if (!t) return;
      const rect = joyBase.getBoundingClientRect();
      this.joyTouchId = t.identifier;
      this.joyOriginX = rect.left + rect.width / 2;
      this.joyOriginY = rect.top + rect.height / 2;
      updateJoy(t.clientX, t.clientY);
    }, { passive: false });

    window.addEventListener('touchmove', (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.joyTouchId) {
          updateJoy(t.clientX, t.clientY);
        } else if (t.identifier === this.lookTouchId) {
          const dx = t.clientX - this.lookLastX;
          const dy = t.clientY - this.lookLastY;
          this.lookLastX = t.clientX;
          this.lookLastY = t.clientY;
          this.hooks.addLookDelta(dx, dy);
        }
      }
    }, { passive: true });

    window.addEventListener('touchend', (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.joyTouchId) resetJoy();
        if (t.identifier === this.lookTouchId) this.lookTouchId = null;
      }
    });

    // Touch drag on open canvas rotates camera
    window.addEventListener('touchstart', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== 'CANVAS') return;
      const t = e.changedTouches[0];
      if (!t || this.lookTouchId !== null) return;
      this.lookTouchId = t.identifier;
      this.lookLastX = t.clientX;
      this.lookLastY = t.clientY;
    }, { passive: true });
  }

  /** Poll connected Xbox/PlayStation/standard gamepads and toggle driving vs foot touch layout. */
  public tick(): void {
    const driving = this.hooks.isDriving();
    if (this.visible) {
      this.driveCluster.style.display = driving ? 'grid' : 'none';
      this.footCluster.style.display = driving ? 'none' : 'grid';
    }

    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const gp = pads.find((p): p is Gamepad => p !== null && p.connected);
    if (!gp) {
      if (this.gpKeys.size > 0) {
        for (const k of this.gpKeys) this.hooks.setVirtualKey(k, false);
        this.gpKeys.clear();
      }
      return;
    }

    const dead = (v: number): number => (Math.abs(v) < 0.2 ? 0 : v);
    const lx = dead(gp.axes[0] ?? 0);
    const ly = dead(gp.axes[1] ?? 0);
    const rx = dead(gp.axes[2] ?? 0);
    const ry = dead(gp.axes[3] ?? 0);
    if (rx !== 0 || ry !== 0) this.hooks.addLookDelta(rx * 14, ry * 9);

    const btn = (i: number): boolean => Boolean(gp.buttons[i]?.pressed);
    const edge = (i: number): boolean => btn(i) && !this.prevButtons[i];

    const rt = (gp.buttons[7]?.value ?? 0) > 0.25;
    const lt = (gp.buttons[6]?.value ?? 0) > 0.25;

    const desired: Record<string, boolean> = {
      KeyA: lx < -0.25 || btn(14),
      KeyD: lx > 0.25 || btn(15),
      KeyW: driving ? rt || ly < -0.35 : ly < -0.25 || btn(12),
      KeyS: driving ? lt || ly > 0.35 : ly > 0.25 || btn(13),
      ShiftLeft: btn(10) || btn(4), // L3 or LB boost/sprint
      Space: btn(0), // A / Cross jump or handbrake
    };

    for (const [code, on] of Object.entries(desired)) {
      if (on && !this.gpKeys.has(code)) {
        this.gpKeys.add(code);
        this.hooks.setVirtualKey(code, true);
      } else if (!on && this.gpKeys.has(code)) {
        this.gpKeys.delete(code);
        this.hooks.setVirtualKey(code, false);
      }
    }

    if (edge(2) || edge(3)) this.hooks.onInteract(); // X / Y interact or enter car
    if (edge(9)) this.hooks.onMenu(); // Start -> Quick Menu
    if (edge(8)) this.hooks.onCamera(); // Back/Select -> Camera mode
    if (edge(5)) this.hooks.onRadio(); // RB -> Radio station

    this.prevButtons = gp.buttons.map((b) => Boolean(b.pressed));
  }
}

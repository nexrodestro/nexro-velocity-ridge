// Keyboard + mouse input. Held keys are read every frame; one-shot
// actions (pause, confirm, restart, mute) are queued as flags and
// taken once per frame, so a single keypress can never double-fire.
// The mute flag lives on window.__ridgeMute so the harness and the
// screenshots can silence the game without touching the code.
const HELD = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'brake',
};

export function createInput(onAction) {
  const held = { up: false, down: false, left: false, right: false, brake: false };
  const queue = [];
  let attached = false;

  function keyDown(e) {
    const name = HELD[e.code];
    if (name) {
      held[name] = true;
      e.preventDefault();
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') queue.push('pause');
    else if (e.code === 'Enter') queue.push('confirm');
    else if (e.code === 'KeyR') queue.push('restart');
    else if (e.code === 'KeyM') {
      window.__ridgeMute = !window.__ridgeMute;
      queue.push('mute');
    }
  }
  function keyUp(e) {
    const name = HELD[e.code];
    if (name) held[name] = false;
  }
  function click() {
    queue.push('confirm');
  }

  return {
    attach() {
      if (attached || typeof window === 'undefined') return;
      attached = true;
      window.addEventListener('keydown', keyDown);
      window.addEventListener('keyup', keyUp);
      window.addEventListener('pointerdown', click);
    },
    detach() {
      if (!attached || typeof window === 'undefined') return;
      attached = false;
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('pointerdown', click);
    },
    // The driving input for this frame: throttle -1 | 0 | 1, steer
    // -1..1, brake. Down is reverse-or-brake, Space is a hard brake.
    drive() {
      const throttle = held.up ? 1 : held.down ? -1 : 0;
      const steer = (held.left ? -1 : 0) + (held.right ? 1 : 0);
      return { throttle, steer, brake: held.brake };
    },
    // Take and clear the queued one-shot actions, in order.
    takeActions() {
      const actions = queue.splice(0, queue.length);
      if (onAction) for (const a of actions) onAction(a);
      return actions;
    },
    get muted() {
      return !!window.__ridgeMute;
    },
  };
}

// Test hooks: feed a synthetic key event without a real keyboard, and
// read the held state back. The playtest drives the game through
// these, and the browser tests use them to prove the controls move
// the car.
export function pressKey(input, code, down) {
  const e = new KeyboardEvent(down ? 'keydown' : 'keyup', { code });
  window.dispatchEvent(e);
}

export function heldState(input) {
  return input.drive();
}

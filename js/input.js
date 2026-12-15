/** Keyboard, mouse, and touch input. The match only sees the packet from consume(). */

export function createInput(canvas) {
  const keys = new Set();
  let lookX = 0;
  let lookY = 0;
  let shootEdge = false;
  let shootHeld = false;
  let dashEdge = false;
  let reloadEdge = false;
  let swapEdge = false;
  let slot = -1;
  let joyX = 0;
  let joyY = 0;
  let enabled = false;
  const unbind = [];

  const listen = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    unbind.push(() => target.removeEventListener(type, handler, options));
  };

  listen(window, "keydown", (event) => {
    if (!enabled) return;
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") dashEdge = true;
    if (event.code === "KeyR") reloadEdge = true;
    if (event.code === "KeyQ") swapEdge = true;
    if (event.code === "Digit1") slot = 0;
    if (event.code === "Digit2") slot = 1;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
      event.preventDefault();
    }
  });

  listen(window, "keyup", (event) => {
    keys.delete(event.code);
  });

  listen(window, "blur", () => {
    keys.clear();
    shootHeld = false;
    joyX = 0;
    joyY = 0;
  });

  listen(canvas, "mousedown", (event) => {
    if (!enabled) return;
    if (event.button === 0) {
      shootEdge = true;
      shootHeld = true;
    }
    if (event.button === 2) dashEdge = true;
  });

  listen(window, "mouseup", (event) => {
    if (event.button === 0) shootHeld = false;
  });

  listen(window, "mousemove", (event) => {
    if (!enabled || document.pointerLockElement !== canvas) return;
    lookX += event.movementX || 0;
    lookY += event.movementY || 0;
  });

  listen(canvas, "contextmenu", (event) => event.preventDefault());

  function consume() {
    let moveX = joyX;
    let moveZ = joyY;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) moveX -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) moveX += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) moveZ += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) moveZ -= 1;
    const packet = {
      moveX,
      moveZ,
      lookX,
      lookY,
      shootEdge,
      shootHeld,
      dashEdge,
      reloadEdge,
      swapEdge,
      slot,
      locked: document.pointerLockElement === canvas,
    };
    lookX = 0;
    lookY = 0;
    shootEdge = false;
    dashEdge = false;
    reloadEdge = false;
    swapEdge = false;
    slot = -1;
    return packet;
  }

  function bindJoystick(stick, knob) {
    let active = null;
    const radius = 48;
    const move = (event) => {
      const rect = stick.getBoundingClientRect();
      const originX = rect.left + rect.width / 2;
      const originY = rect.top + rect.height / 2;
      let dx = event.clientX - originX;
      let dy = event.clientY - originY;
      const mag = Math.hypot(dx, dy) || 1;
      if (mag > radius) {
        dx = (dx / mag) * radius;
        dy = (dy / mag) * radius;
      }
      joyX = dx / radius;
      joyY = -dy / radius;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const end = (event) => {
      if (active !== null && event.pointerId !== active) return;
      active = null;
      joyX = 0;
      joyY = 0;
      knob.style.transform = "translate(0px, 0px)";
    };
    listen(stick, "pointerdown", (event) => {
      active = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      move(event);
    });
    listen(stick, "pointermove", (event) => {
      if (event.pointerId !== active) return;
      move(event);
    });
    listen(stick, "pointerup", end);
    listen(stick, "pointercancel", end);
  }

  function bindLook(zone) {
    const pointers = new Map();
    listen(zone, "pointerdown", (event) => {
      if (event.target.closest("button")) return;
      zone.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    });
    listen(zone, "pointermove", (event) => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      lookX += (event.clientX - previous.x) * 1.65;
      lookY += (event.clientY - previous.y) * 1.65;
      previous.x = event.clientX;
      previous.y = event.clientY;
    });
    const end = (event) => pointers.delete(event.pointerId);
    listen(zone, "pointerup", end);
    listen(zone, "pointercancel", end);
  }

  function bindHold(button, setHeld) {
    const down = (event) => {
      event.preventDefault();
      event.stopPropagation();
      setHeld(true);
    };
    const up = (event) => {
      event.preventDefault();
      setHeld(false);
    };
    listen(button, "pointerdown", down);
    listen(button, "pointerup", up);
    listen(button, "pointercancel", up);
    listen(button, "pointerleave", up);
  }

  return {
    consume,
    bindJoystick,
    bindLook,
    bindHold,
    setEnabled(value) {
      enabled = !!value;
      if (!enabled) {
        keys.clear();
        shootHeld = false;
        joyX = 0;
        joyY = 0;
      }
    },
    requestLock() {
      if (canvas.requestPointerLock) canvas.requestPointerLock();
    },
    releaseLock() {
      if (document.pointerLockElement === canvas && document.exitPointerLock) {
        document.exitPointerLock();
      }
    },
    pressShoot() {
      shootEdge = true;
      shootHeld = true;
    },
    releaseShoot() {
      shootHeld = false;
    },
    pressDash() {
      dashEdge = true;
    },
    pressReload() {
      reloadEdge = true;
    },
    pressSwap() {
      swapEdge = true;
    },
    pressSlot(index) {
      slot = index;
    },
    dispose() {
      for (const fn of unbind) fn();
      unbind.length = 0;
    },
  };
}

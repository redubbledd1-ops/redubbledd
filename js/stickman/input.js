import { mouse, guy } from './state.js';
import { dragState } from './state.js';
import { menuTop } from './physics.js';
let trackingBound = false;
let clickBound = false;
let dragBound = false;
let lastMouse = { x: 0, y: 0 };
let mouseVelocity = { x: 0, y: 0 };

/* ---------------- Pointer Tracking ---------------- */
function getPos(e) {
  if (e.touches && e.touches[0]) {
    return {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY
    };
  }
  return {
    x: e.clientX,
    y: e.clientY
  };
}

function track(e) {
  const pos = getPos(e);

  mouseVelocity.x = pos.x - lastMouse.x;
  mouseVelocity.y = pos.y - lastMouse.y;

  lastMouse.x = pos.x;
  lastMouse.y = pos.y;

  mouse.x = pos.x;
  mouse.y = pos.y;
}








export function bindPointerTracking() {
  if (trackingBound) return;
  trackingBound = true;
  

  window.addEventListener('mousemove', track, true);
  window.addEventListener('pointermove', track, true);
}

/* ---------------- Dragging ---------------- */
/** UI waar we géén mousedown/move preventDefault op willen — anders breekt o.a.
 *  HTML5 drag-and-drop (GrapesJS-blokken Basic/Layout). */
function isStickmanPointerExempt(target) {
  if (!target || !target.closest) return true;
  return !!target.closest(
    [
      'a',
      'button',
      'input',
      'textarea',
      'select',
      'label',
      'option',
      '#gjs',
      '#cmd-console',
      '#submenu',
      '.side-menu',
      '[contenteditable="true"]',
      '.gjs-mdl-dialog',
      '.gjs-mdl-container',
      '.gjs-off-prv'
    ].join(', ')
  );
}

export function bindDragging() {
  if (dragBound) return;
  dragBound = true;

  function start(e) {
    if (isStickmanPointerExempt(e.target)) return;

    const pos = getPos(e);
    const dx = guy.x - pos.x;
    const dy = guy.y - pos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < 60) {
      try {
        e.preventDefault();
      } catch (_) {}
      dragState.isDragging = true;

      dragState.offsetX = guy.x - pos.x;
      dragState.offsetY = guy.y - pos.y;

      guy.state = 'panic'; // 🔥 voelt beter
    }
  }


  function move(e) {
    if (!dragState.isDragging) return;
    try {
      e.preventDefault();
    } catch (_) {}

    const pos = getPos(e);

    const targetX = pos.x + dragState.offsetX;
    const targetY = pos.y + dragState.offsetY;

    const dx = targetX - guy.x;
    const dy = targetY - guy.y;

    const dist = Math.sqrt(dx * dx + dy * dy);

    // 🔥 1. DIRECT STOP (VOOR ALLES)
    const stopRadius = 10;
    if (dist < stopRadius) {
      guy.vx = 0;
      guy.vy = 0;

      guy.x = targetX;
      guy.y = targetY;
      return;
    }

    // 🔥 2. ARRIVE
    const dirX = dx / dist;
    const dirY = dy / dist;

    const maxSpeed = 8;
    const slowRadius = 120;

    let speed = maxSpeed;

    if (dist < slowRadius) {
      // 🔥 sterkere curve (belangrijk!)
      speed = maxSpeed * Math.pow(dist / slowRadius, 1.5);
    }

    const desiredVX = dirX * speed;
    const desiredVY = dirY * speed;

    // 🔥 3. STEERING
    const steerStrength = 0.12; // iets sterker

    guy.vx += (desiredVX - guy.vx) * steerStrength;
    guy.vy += (desiredVY - guy.vy) * steerStrength;

    // 🔥 4. SPEED LIMIT
    const maxTotalSpeed = 10;
    const totalSpeed = Math.sqrt(guy.vx * guy.vx + guy.vy * guy.vy);

    if (totalSpeed > maxTotalSpeed) {
      guy.vx = (guy.vx / totalSpeed) * maxTotalSpeed;
      guy.vy = (guy.vy / totalSpeed) * maxTotalSpeed;
    }
  }


  function end() {
    if (!dragState.isDragging) return;

    dragState.isDragging = false;

    // safety reset
    guy.state = 'launch';
  }

  // 🖱️ desktop
  // 🔥 extra failsafes (BELANGRIJK)
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', end);
  window.addEventListener('dragend', end);
  document.addEventListener('mouseleave', end);
  window.addEventListener('mousedown', start);
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);
  window.addEventListener('mouseleave', end);
  window.addEventListener('blur', end);

  // mobiel fix
  window.addEventListener('touchend', end);
  window.addEventListener('touchcancel', end);

  // 📱 mobiel
  window.addEventListener('touchstart', start, { passive: false });
  window.addEventListener('touchmove', move, { passive: false });
  window.addEventListener('touchend', end);
}

/* ---------------- Click Launch ---------------- */
export function bindClickLaunch() 
{
  if (clickBound) return;
  clickBound = true;


  window.addEventListener('click', (e) => {
    if (isStickmanPointerExempt(e.target)) return;
    if (dragState.isDragging) return;

    const menuY = menuTop();
    if (menuY === null) return;

    const groundY = menuY + 6;

    // ❌ NIET launchen als hij in de lucht zit
    if (Math.abs(guy.y - groundY) > 10) return;

    // 👇 bestaande launch code hier
    if (dragState.isDragging) return;

    const dx = guy.x - e.clientX;
    const dy = guy.y - e.clientY;

    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance === 0) return;

    let dirX = dx / distance;
    let dirY = dy / distance;

    const margin = 40;

    // 🔥 rand correctie
    if (guy.x < margin) dirX = Math.abs(dirX);
    if (guy.x > window.innerWidth - margin) dirX = -Math.abs(dirX);

    if (guy.y < margin) dirY = Math.abs(dirY);
    if (guy.y > window.innerHeight - margin) dirY = -Math.abs(dirY);

    const force = 3;

    // kleine random variatie
    const jitter = 0.2;
    guy.vx = (dirX + (Math.random() - 0.5) * jitter) * force;
    guy.vy = (dirY + (Math.random() - 0.5) * jitter) * force;

    guy.state = 'launch';
  });
}

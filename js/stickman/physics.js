import { cfg } from './config.js';
import { guy, mouse, appState } from './state.js';
import { consumePendingTrick } from './tricks.js';
import { dragState } from './state.js';

export function menuTop() {
  const el = document.querySelector(cfg.platform);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.top > window.innerHeight || r.bottom < 0) return null;
  return r.top;
}

export function updateFrame(dt = 1) {
  guy.t += dt;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const menuY = menuTop();

  if (menuY === null) {
    return { menuY: null };
  }
  if (dragState.isDragging) {
    guy.x += guy.vx * dt;
    guy.y += guy.vy * dt;

    // 🚫 STOP ALLE physics hier
    return { menuY };
  }


  if (
    appState.lastMenuY !== null &&
    guy.state === 'idle'   // 🔥 ALLEEN idle!
  ) {

    const dy = menuY - appState.lastMenuY;
    if (dy > 3) {
      guy.state = 'fall';
      guy.vy = cfg.fallBoost;
    } else if (dy < -3) {
      guy.state = 'launch';
      guy.vy = -cfg.launchBoost;
    }
  }
  appState.lastMenuY = menuY;

  if (guy.state === 'idle' || guy.state === 'walk') {
    const dx = mouse.x - guy.x;
    const dy = mouse.y - guy.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const dirX = distance > 0 ? dx / distance : 0;
    

    if (distance < cfg.fleeRadius) {
      guy.vx = -dirX * cfg.walkSpeed * 1.4;
      guy.facing = Math.sign(guy.vx);
      guy.state = 'walk';
    } else if (distance > cfg.standoff) {
      const gap = distance - cfg.standoff;
      const mult = Math.min(1, gap / cfg.easeRadius);
      guy.vx = dirX * cfg.walkSpeed * mult;
      guy.facing = Math.sign(guy.vx);
      guy.state = 'walk';
    } else {
      guy.vx = 0;
      guy.state = 'idle';
    }

    guy.x += guy.vx* dt;
    guy.x = Math.max(15, Math.min(vw - 15, guy.x));

    guy.walkPhase += Math.min(1, Math.abs(guy.vx)) * 0.07 * dt;
  }
  


  


  if (guy.state === 'idle') {
    const pendingTrick = consumePendingTrick();
    if (pendingTrick) {
      guy.state = 'trick';
      guy.trickName = pendingTrick;
      guy.trickDuration = {
        spin: 60,
        backflip: 45,
        wave: 80,
        bow: 55,
        pushup: 120,
        handstand: 100
      }[pendingTrick] || 60;
      guy.trickTimer = guy.trickDuration;
      guy.vx = 0;
    }
  }



  if (guy.state === 'trick') {
    guy.trickTimer -= dt;
    if (guy.trickTimer <= 0) {
      guy.state = 'idle';
      guy.trickName = null;
    }
  }
  // ---------------- SQUASH ----------------
  if (guy.state === 'squash') {
    if (!guy.squashTimer) guy.squashTimer = 10;

    guy.squashTimer -= dt;

    if (guy.squashTimer <= 0) {
      guy.state = 'idle';
      guy.squashTimer = 0;
    }
  }

  // ---------------- GROUND ----------------
  const groundY = menuY + cfg.footSink;

  // ---------------- PHYSICS ----------------

  if (guy.state === 'fall') {

    if (guy.vy > 0) {
      guy.vy += cfg.gravity * 0.25 * dt;
    } else {
      guy.vy += cfg.gravity * 0.05 * dt;
    }

    const maxFallSpeed = 6;
    if (guy.vy > maxFallSpeed) {
      guy.vy = maxFallSpeed;
    }

    // ✅ juiste damping
    guy.vx *= Math.pow(0.995, dt);
    guy.vy *= Math.pow(0.998, dt);



    guy.x += guy.vx * dt;
    guy.y += guy.vy * dt;

    if (guy.y >= groundY) {
      guy.y = groundY;

      if (Math.abs(guy.vy) > 3) {
        guy.vy *= -0.3;
        guy.vx *= 0.6;
      } else {
        guy.vy = 0;
        guy.vx = 0;
        guy.state = 'idle';
      }
    }
  } else if (guy.state === 'launch') {  
        guy.x += guy.vx * dt;
        guy.y += guy.vy * dt;

        if (guy.vy > 0) {
          // naar beneden → normale gravity
          guy.vy += cfg.gravity * 0.15 * dt;
        } else {
          // omhoog → lichte gravity (afremmen, niet killen)
          guy.vy += cfg.gravity * 0.04 * dt;
        }

        const maxLaunchFall = 7;
        if (guy.vy > maxLaunchFall) {
          guy.vy = maxLaunchFall;
        }

        // ✅ zelfde damping als fall
        guy.vx *= Math.pow(0.995, dt);
        guy.vy *= Math.pow(0.998, dt);

        guy.facing = Math.sign(guy.vx) || guy.facing;
        if (guy.vy > 2.5) {
          guy.state = 'fall';
        }
    } else {
      if (Math.abs(guy.vy) < 0.02) {
        guy.y = groundY;
        guy.vy = 0;
      }
    }
  return { menuY };
}
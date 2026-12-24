import { cfg } from './config.js';
import { guy, mouse } from './state.js';

export function createCanvas() {
  const canvas = document.createElement('canvas');
  canvas.id = 'stickman-canvas';
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '9999'
  });
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

export function resize(canvas, ctx) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function draw(menuY, ctx) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (menuY === null) return;

  if (cfg.debug) {
    ctx.strokeStyle = 'rgba(255,0,0,0.4)';
    ctx.beginPath();
    ctx.moveTo(0, menuY);
    ctx.lineTo(window.innerWidth, menuY);
    ctx.stroke();
  }

  drawStickman(guy.x, guy.y, guy.state, guy.t, guy.facing);

  function drawStickman(x, footY, state, t, facing) {
    const s = cfg.size;
    const headR = s * 0.28;
    const legLen = s * 0.55;
    const bodyLen = s * 0.65;
    const armLen = s * 0.6;
    const lHip = -legLen;
    const lShoulder = lHip - bodyLen;
    const lHead = lShoulder - headR - 2;
    const shY = lShoulder + 4;

    ctx.strokeStyle = cfg.color;
    ctx.fillStyle = cfg.color;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = cfg.glow ? cfg.color : 'transparent';
    ctx.shadowBlur = cfg.glow ? 8 : 0;

    const bob = state === 'walk' ? Math.abs(Math.sin(guy.walkPhase)) * 2 : 0;
    let rot = 0;
    let yOffset = 0;
    const trickProgress = state === 'trick' && guy.trickDuration > 0
      ? 1 - (guy.trickTimer / guy.trickDuration) : 0;

    if (state === 'fall') {
      rot = Math.min(0.6, Math.max(-0.6, guy.vy * 0.06)) * (facing || 1);
    } else if (state === 'launch') {
      rot = Math.max(-0.45, guy.vy * 0.035) * (facing || 1);
    } else if (state === 'squash') {
      // 🫓 plat gedrukt op de grond

      const squash = 0.4; // hoeveel hij plat gaat

      armA = Math.PI / 2 + 0.6;
      armB = Math.PI / 2 - 0.6;

      legA = Math.PI / 2 + 0.1;
      legB = Math.PI / 2 - 0.1;

      // body visueel platter maken via rotatie/offset
      yOffset = 4; // duwt hem visueel in de grond
    } else if (state === 'trick') {
      const n = guy.trickName;
      if (n === 'backflip') {
        rot = -trickProgress * Math.PI * 2 * (facing || 1);
        yOffset = -Math.sin(trickProgress * Math.PI) * 24;
      } else if (n === 'spin') {
        rot = trickProgress * Math.PI * 2;
      } else if (n === 'bow') {
        rot = Math.sin(trickProgress * Math.PI) * 0.7 * (facing || 1);
      } else if (n === 'pushup') {
        const ease = Math.min(1, Math.min(trickProgress, 1 - trickProgress) * 6);
        rot = -Math.PI / 2 * (facing || 1) * ease;
      } else if (n === 'handstand') {
        const p = trickProgress;
        let flipAmt;
        if (p < 0.2) flipAmt = p / 0.2;
        else if (p > 0.8) flipAmt = (1 - p) / 0.2;
        else flipAmt = 1;
        rot = Math.PI * flipAmt * (facing || 1);
      }
    }

    ctx.save();
    ctx.translate(x, footY - bob + yOffset);
    ctx.rotate(rot);

    ctx.beginPath();
    ctx.moveTo(0, lHip);
    ctx.lineTo(0, lShoulder);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, lHead, headR, 0, Math.PI * 2);
    ctx.stroke();

    const mdxW = mouse.x - x;
    const mdyW = mouse.y - (footY - bob);
    const cR = Math.cos(-rot), sR = Math.sin(-rot);
    const mlx = mdxW * cR - mdyW * sR;
    const mly = mdxW * sR + mdyW * cR;
    const eyeAng = Math.atan2(mly - lHead, mlx);
    ctx.beginPath();
    ctx.arc(Math.cos(eyeAng) * headR * 0.45, lHead + Math.sin(eyeAng) * headR * 0.45, 1.8, 0, Math.PI * 2);
    ctx.fill();

    let legA, legB, armA, armB;
    let legLenA = legLen, legLenB = legLen;

    if (state === 'walk') {
      const p = Math.sin(guy.walkPhase);
      const swing = 0.45;
      legA = Math.PI / 2 + p * swing;
      legB = Math.PI / 2 - p * swing;
      legLenA = legLen * (1 - Math.max(0, p) * 0.12);
      legLenB = legLen * (1 - Math.max(0, -p) * 0.12);
      armA = Math.PI / 2 - p * 0.38;
      armB = Math.PI / 2 + p * 0.38;
    } else if (state === 'panic') {
      // 🔥 langzamere, maar extremere beweging
      const speed = 0.050;
      const p = Math.sin(t * speed);
      const q = Math.cos(t * speed * 0.9);



      // 💥 armen volledig los (bijna 360 feel)
      armA = -Math.PI / 2 + p * 2.4;
      armB = -Math.PI / 2 - p * 2.4;

      // 🦵 benen iets minder extreem → ziet beter uit
      legA = Math.PI / 2 + q * 0.9;
      legB = Math.PI / 2 - q * 0.9;

      // kleine lengte variatie → chaotisch effect
      legLenA = legLen * (0.85 + Math.abs(p) * 0.25);
      legLenB = legLen * (0.85 + Math.abs(q) * 0.25);
    } else if (state === 'launch') {
      const ph = Math.sin(t * 0.02) * 0.15;
      armA = -Math.PI / 2 + 0.25 + ph;
      armB = -Math.PI / 2 - 0.25 - ph;
      if (guy.vy < 0) {
        legA = Math.PI / 2 + 0.55;
        legB = Math.PI / 2 + 0.35;
        legLenA = legLen * 0.85;
        legLenB = legLen * 0.9;
      } else {
        legA = Math.PI / 2 + 0.15;
        legB = Math.PI / 2 - 0.15;
      }
    } else if (state === 'trick') {
      const n = guy.trickName;
      if (n === 'wave') {
        const p = Math.sin(trickProgress * Math.PI * 6);
        armA = -Math.PI / 2 + p * 0.4;
        armB = Math.PI / 2 + 0.25;
        legA = Math.PI / 2 + 0.08;
        legB = Math.PI / 2 - 0.08;
      } else if (n === 'bow') {
        armA = Math.PI / 2 - 0.6;
        armB = Math.PI / 2 + 0.6;
        legA = Math.PI / 2 + 0.05;
        legB = Math.PI / 2 - 0.05;
      } else if (n === 'backflip') {
        armA = Math.PI * 0.25;
        armB = Math.PI * 0.75;
        legA = Math.PI * 0.7;
        legB = Math.PI * 0.3;
        legLenA = legLen * 0.75;
        legLenB = legLen * 0.75;
      } else if (n === 'spin') {
        armA = 0;
        armB = Math.PI;
        legA = Math.PI / 2 + 0.08;
        legB = Math.PI / 2 - 0.08;
      } else if (n === 'pushup') {
        const pump = Math.sin(trickProgress * Math.PI * 6);
        const armReach = Math.PI / 2 + pump * 0.25;
        armA = armReach; armB = armReach + 0.1;
        legA = 0 + 0.08;
        legB = 0 - 0.08;
      } else if (n === 'handstand') {
        const sway = Math.sin(trickProgress * Math.PI * 4) * 0.15;
        armA = Math.PI / 2 + 0.1;
        armB = Math.PI / 2 - 0.1;
        legA = -Math.PI / 2 + 0.1 + sway;
        legB = -Math.PI / 2 - 0.1 + sway;
      } else {
        legA = Math.PI / 2 + 0.08; legB = Math.PI / 2 - 0.08;
        armA = Math.PI / 2; armB = Math.PI / 2;
      }
    } else {
      const p = Math.sin(t * 0.05) * 0.08;
      legA = Math.PI / 2 + 0.08;
      legB = Math.PI / 2 - 0.08;
      if (Math.hypot(mdxW, mdyW) < 180) {
        const armAng = Math.atan2(mly - shY, mlx);
        armA = armAng;
        armB = armAng + 0.3;
      } else {
        armA = Math.PI / 2 - 0.22 + p;
        armB = Math.PI / 2 + 0.22 - p;
      }
    }

    drawLimb(0, lHip, legLenA, legA);
    drawLimb(0, lHip, legLenB, legB);
    drawLimb(0, shY, armLen, armA);
    drawLimb(0, shY, armLen, armB);

    ctx.restore();
  }

  function drawLimb(x, y, len, angle) {
    const ex = x + Math.cos(angle) * len;
    const ey = y + Math.sin(angle) * len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }
}

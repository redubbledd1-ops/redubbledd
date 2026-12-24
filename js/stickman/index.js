import { cfg } from './config.js';
import { guy, appState } from './state.js';
import { queueTrick, setupTrickListeners } from './tricks.js';
import { createCanvas, resize, draw } from './render.js';
import { updateFrame, menuTop } from './physics.js';

import { bindPointerTracking, bindClickLaunch, bindDragging } from './input.js';



function init() {
  const { canvas, ctx } = createCanvas();
  document.body.appendChild(canvas);
  resize(canvas, ctx);

  const my = menuTop();
  appState.lastMenuY = my;

  guy.y = -80;
  guy.vy = 0;
  guy.state = 'fall';
  guy.x = window.innerWidth * (0.3 + Math.random() * 0.4);

  queueTrick();
  setupTrickListeners();
  bindPointerTracking();
  bindClickLaunch();
  bindDragging(); 
  window.addEventListener('resize', () => resize(canvas, ctx));

  let lastTime = performance.now();

  function frame(now) {
    const dt = (now - lastTime) / 16.67; // 60fps = baseline
    lastTime = now;

    const { menuY } = updateFrame(dt);
    draw(menuY, ctx);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

export default init;

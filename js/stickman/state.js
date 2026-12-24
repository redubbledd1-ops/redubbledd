export const guy = {
  x: window.innerWidth / 2,
  y: 0,
  vx: 0,
  vy: 0,
  t: 0,
  walkPhase: 0,
  state: 'idle',
  facing: 1,
  trickName: null,
  trickTimer: 0,
  trickDuration: 0
};

export const dragState = {
  isDragging: false,
  offsetX: 0,
  offsetY: 0
};

export const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

export const appState = { lastMenuY: null };


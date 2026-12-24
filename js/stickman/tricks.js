export const TRICKS = [
  'backflip',
  'wave',
  'spin',
  'jump',
  'idleShift'
];

let pendingTrick = null;

export function queueTrick() {
  pendingTrick = TRICKS[Math.floor(Math.random() * TRICKS.length)];
}

export function setupTrickListeners() {
  window.addEventListener('hashchange', queueTrick);
  window.addEventListener('popstate', queueTrick);
}

export function consumePendingTrick() {
  const t = pendingTrick;
  pendingTrick = null;
  return t;
}
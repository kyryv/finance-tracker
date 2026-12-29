// The colour of each category. A category stores the name of its colour; the colour itself is only here.
export const COLORS = {
  navy: '#204ca4', green: '#017f31', sky: '#37b2e8', wine: '#991b3d', orange: '#f3821d', coral: '#f4514f', violet: '#6c3fc8', pink: '#f86ab5', plum: '#892784',
  olive: '#706d06', teal: '#0a8282', yellow: '#f2c50e', lavender: '#ba9cef', slate: '#727b8a', lime: '#9ad335', mint: '#61d7b2', brown: '#774826',
};
const names = Object.keys(COLORS);
const DARK = new Set(['navy', 'green', 'wine', 'violet', 'plum', 'olive', 'teal', 'brown']);

// For style="…": the colour, and the text colour that is readable on it.
export const colorStyle = (name) => `--c:${COLORS[name] || COLORS.slate};--on:${DARK.has(name) ? '#fff' : '#16111f'}`;
// The first colour nobody uses; when all are used, the one used least.
export function freeColor(categories) {
  const used = (n) => categories.filter((c) => c.color === n).length;
  return names.reduce((best, n) => (used(n) < used(best) ? n : best));
}
export const isColor = (n) => names.includes(n);

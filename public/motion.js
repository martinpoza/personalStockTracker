// Follows the computer's own setting until someone chooses on the page.
const system = matchMedia('(prefers-reduced-motion: reduce)');

export const isStill = () => {
  const saved = localStorage.getItem('motion');
  return saved ? saved === 'off' : system.matches;
};
function apply() {
  document.documentElement.toggleAttribute('data-still', isStill());
  dispatchEvent(new Event('motion'));
}
export function setMotion(on) {
  localStorage.setItem('motion', on ? 'on' : 'off');
  apply();
}
system.addEventListener('change', apply);
apply();

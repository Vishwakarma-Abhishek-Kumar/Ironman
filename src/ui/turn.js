/**
 * Phones and tablets play sideways. A page may only turn the screen itself while it fills it, and only
 * after a tap, so when it is opened upright a card asks for one. Where no page may (iPhones) the card
 * asks the player to turn the device instead. Installed on the home screen, the game opens sideways.
 */
export function playSideways({ onUpright } = {}) {
  const card = document.getElementById('turn'), upright = window.matchMedia('(orientation: portrait)');
  let refused = false; // the player would rather have it upright

  const show = () => {
    const on = upright.matches && !refused;
    if (on && !card.classList.contains('show')) onUpright?.();
    card.classList.toggle('show', on);
    card.setAttribute('aria-hidden', String(!on));
  };
  async function turn() {
    const root = document.documentElement;
    try {
      if (!document.fullscreenElement) await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen?.());
      await screen.orientation.lock('landscape');
      return true;
    } catch { return false; }
  }
  card.addEventListener('click', async (e) => {
    if (e.target.closest('.turn-no')) { refused = true; show(); return; }
    if (!(await turn()) && upright.matches) card.classList.add('by-hand');
  });
  upright.addEventListener('change', () => { card.classList.remove('by-hand'); show(); });
  show();
  return { /** At a tap on Launch: keeps it sideways from there on. */ hold() { if (!refused) turn(); } };
}

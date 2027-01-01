// Counts people, not visits. This browser remembers the last day it was counted, and tells the server (server/index.js)
// only when there is something to add. Nothing that could tell one player from another is sent.
const KEY = 'vikrant.counted.v1';
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); // India's, as on the server
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (seen) => { try { localStorage.setItem(KEY, JSON.stringify(seen)); return true; } catch { return false; } };

/** `what`: 'opened' (the page) or 'entered' (the game). Never throws, and nothing waits for it. */
export async function countPerson(what) {
  if (!import.meta.env.PROD || navigator.webdriver) return;
  const seen = load(), day = today();
  if (seen[what] === day || !save(seen)) return; // one that cannot remember would be counted every time
  try {
    const res = await fetch(`/api/count?what=${what}&first=${seen[what] ? 0 : 1}`, { method: 'POST', keepalive: true });
    if (res.status === 204) save({ ...load(), [what]: day }); // otherwise it is tried again next time
  } catch { /* offline, or blocked */ }
}

// The recordings the game plays, from public/sounds: cut from free film and street recordings
// (see public/sounds/SOURCES.md). They are fetched once, after the first click or key.

const BASE = `${import.meta.env.BASE_URL}sounds/`;

// Loops, and how many seconds each goes round in. A file holds a little more than one round at both ends,
// so that the silence an MP3 adds at its start never lands inside the loop.
const LOOPS = {
  bike0: 1.4633, bike1: 2.7021, bike2: 3.1156, bikePull: 3.6354, scoot0: 1.5151, scoot1: 1.6728, scoot2: 2.6562,
  car0: 2.086, car1: 3.9568, car2: 2.8819, carPull: 3.795, van1: 7.6983, jetIdle: 6.3015, jetRoar: 6.6903,
  jetFull: 6.252, jetWhine: 5.6775, wind: 7.4595, gale: 5.3275, scrape: 0.8018, skid: 2.7913, murmur: 13.2045,
  traffic: 11.1873, panic: 11.3602, rain: 7.3992, water: 8.5193, boat: 2.277, hornCar: 0.7768, hornBike: 0.5195,
};
const ONCE = [
  'bikeStart', 'scootStart', 'carStart', 'jetLight', 'zap0', 'zap1', 'enemy', 'missile0',
  'missile1', 'boomS0', 'boomS1', 'boomM', 'boomL0', 'boomL1', 'hit0', 'hit1',
  'hit2', 'crash0', 'crash1', 'crunch0', 'crunch1', 'glass0', 'glass1', 'horn0',
  'horn1', 'horn2', 'horn3', 'seller0', 'seller1', 'scream0', 'scream1', 'scream2',
  'puff',
];
export const LEAD = 0.06; // where in the file a loop begins

/** Name to { buffer, round }. One that fails to arrive is left out, and is simply not heard. */
export async function loadSounds(ctx) {
  const got = {};
  await Promise.all([...Object.keys(LOOPS), ...ONCE].map(async (name) => {
    try {
      const answer = await fetch(`${BASE}${name}.mp3`);
      if (!answer.ok) throw new Error(answer.status);
      got[name] = { buffer: await ctx.decodeAudioData(await answer.arrayBuffer()), round: LOOPS[name] || 0 };
    } catch (err) { console.warn('Sound failed to load', name, err); }
  }));
  return got;
}

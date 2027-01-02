// The guide: four light pages about the game, for people who have not found it yet. Made into HTML by site/plugin.js.
// The tables of controls come from src/game/controls.js and the suits from src/suits/suits.js, so they change with the game; the rest is written here.
import { MANUAL, TOUCH_MANUAL } from '../src/game/controls.js';
import { SUITS } from '../src/suits/suits.js';
import { URL, SHARE } from './site.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const caps = (keys, whole) => (whole ? [keys] : keys.split(' ')).map((k) => (!whole && k === '/' ? ' or ' : !whole && k === '+' ? ' + ' : !whole && k === '–' ? ' to ' : `<kbd>${esc(k)}</kbd>`)).join(' ');
const table = (group, touch) => `<h3>${esc(group.title)}</h3>
<div class="table"><table><thead><tr><th scope="col">${touch ? 'Button' : 'Key'}</th><th scope="col">Move</th><th scope="col">What it does</th></tr></thead><tbody>
${group.rows.map((r) => `<tr><td>${caps(r.keys, touch)}</td><th scope="row">${esc(r.name)}</th><td>${esc(r.text)}</td></tr>`).join('\n')}
</tbody></table></div>`;
const tab = (book, name) => { const t = book.find((b) => b.tab === name); if (!t) throw new Error(`No "${name}" page in the flight manual`); return t.groups.map((g) => table(g, book === TOUCH_MANUAL)).join('\n'); };
const suits = () => `<div class="table"><table><thead><tr><th scope="col">Suit</th><th scope="col">Power</th><th scope="col">What it does</th></tr></thead><tbody>
${SUITS.map((s) => `<tr><td><b>${esc(s.name)}</b><br>${s.level > 1 ? `Level ${s.level}` : 'Yours from the start'}</td><th scope="row">${esc(s.power.name)}</th><td>${esc(s.power.long)}</td></tr>`).join('\n')}
</tbody></table></div>`;
const pic = (name, alt, first) => `<img src="/guide/${name}.webp" alt="${esc(alt)}" width="1280" height="720"${first ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;

export const PAGES = [
  {
    path: 'about', nav: 'About', heading: 'A superhero game set in an Indian city',
    title: 'About VIKRANT: a Superhero Game Set in an Indian City',
    description: 'VIKRANT is a free 3D superhero game you play in the browser. Fly over markets, parks and metro lines, fight drones, and drive cars, scooters and motorbikes.',
    body: () => `
<p class="lead">VIKRANT is a free 3D action game that runs in your browser. You are Vikrant, a hero in black armour edged in silver and gold, and the city below is yours to fly over, walk through and protect.</p>
${pic('flight', 'Vikrant flying at speed above the coloured rooftops and wide roads of the city', true)}
<h2>A city that feels alive</h2>
<p>The designed centre is about 3 km across, with an old town, parkland, a harbour and a river. Metro trains cross it on raised tracks, auto rickshaws wait by the kerb and people fill the plazas and street stalls. Fly past the edge and new blocks are made as you go, so the city does not run out.</p>
<p>You can change the time of day and the weather. When it rains, some people open umbrellas, some wear raincoats and the rest run for shelter.</p>
<h2>What you can do</h2>
<ul>
<li><b>Fly.</b> Take off from the street, boost between towers, loop, roll and land on one knee.</li>
<li><b>Fight.</b> Use palm bolts, beams, a returning disc, a splitting bow and your fists. See <a href="/powers">every power</a>.</li>
<li><b>Drive.</b> Get into cars, or ride scooters and motorbikes.</li>
<li><b>Take on missions.</b> Race through rings, hold off drones or hunt rogue machines. See <a href="/missions">the four missions</a>.</li>
<li><b>Unlock suits.</b> Earn XP to open ${SUITS.length} suits, each with <a href="/powers">a power of its own</a>, and change between them in mid-air.</li>
<li><b>Slow down.</b> Walk up to a stall, sit on a bench or say hello to someone.</li>
</ul>
${pic('drive', 'Driving a silver hatchback along a city road, past parked auto rickshaws and under the metro line')}
<h2>Questions</h2>
<h3>Is it free?</h3>
<p>Yes. There is nothing to pay and no account to make.</p>
<h3>Do I have to download anything?</h3>
<p>There is nothing to install. Open <a href="/">the game</a>, press ENTER and it loads in the page.</p>
<h3>Does it work on a phone?</h3>
<p>It has on-screen controls for phones and tablets, and plays with the screen held sideways. It is a full 3D game, so a recent device will run it more smoothly. You can lower the graphics in Settings.</p>
<h3>What do I need on a computer?</h3>
<p>An up-to-date browser with WebGL 2, a keyboard and a mouse.</p>
<h3>Is my progress saved?</h3>
<p>Yes, in the browser you play in. Clearing that browser’s data clears your progress too.</p>
<h3>Who made it?</h3>
<p>VIKRANT was created by Abhishek Kumar, who is <a href="https://www.instagram.com/console.log_starlord/" rel="noopener">@console.log_starlord on Instagram</a>.</p>`,
  },
  {
    path: 'how-to-play', nav: 'How to play', heading: 'How to play VIKRANT',
    title: 'How to Play VIKRANT: Flying, Driving and Touch Controls',
    description: 'All the controls for VIKRANT: how to take off, fly, land, do tricks and drive, with a keyboard and mouse or with the touch buttons on a phone or tablet.',
    body: () => `
<p class="lead">You can start with five things: move, look, take off, shoot and land. The rest can wait until you want it.</p>
<h2>Your first flight</h2>
<ol>
<li>Open <a href="/">the game</a>, press <b>ENTER</b>, then <b>PLAY NOW</b>.</li>
<li>Hold <kbd>Space</kbd> to take off, and keep holding to climb.</li>
<li>Fly with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> and steer with the mouse.</li>
<li>Hold <kbd>Shift</kbd> to boost, for as long as you like. Only special weapons use energy, and the blue cells in the streets fill it again.</li>
<li>Hold <kbd>C</kbd> to come down and land.</li>
</ol>
<p>Press <kbd>H</kbd> at any time to see the full flight manual in the game.</p>
${pic('plaza', 'Vikrant standing in the city plaza at the start of a game, with trees, people and the metro line around him', true)}
<h2>Keyboard and mouse: walking and flying</h2>
${tab(MANUAL, 'Flight')}
<h2>Tricks</h2>
${tab(MANUAL, 'Tricks')}
<h2>Driving</h2>
<p>Walk up to a car, scooter or motorbike and press <kbd>F</kbd>. Steal one, wreck vehicles or hurt people, and VYUH comes for you: a force with drones, armoured trucks and nets. Stay out of its sight for long enough and it gives up.</p>
${tab(MANUAL, 'Driving')}
<h2>Phone and tablet controls</h2>
<p>Hold the device sideways. The buttons are on the screen.</p>
${tab(TOUCH_MANUAL, 'Flying')}
${tab(TOUCH_MANUAL, 'Driving')}
<h2>Menus and the Hangar</h2>
${tab(MANUAL, 'System')}
<h3>On a phone or tablet</h3>
${tab(TOUCH_MANUAL, 'Hangar')}
<p>For fighting, see <a href="/powers">powers and weapons</a>.</p>`,
  },
  {
    path: 'missions', nav: 'Missions', heading: 'The four missions',
    title: 'VIKRANT Missions: Ring Races, Drone Waves and Free Flight',
    description: 'The four ways to play VIKRANT: explore in Free Flight, race the clock in Ring Rush, survive Drone Siege and clear the district in Street Patrol.',
    body: () => `
<p class="lead">There are four ways to play. One has no enemies and no clock. The other three come in three difficulties: Rookie, Veteran and Ace.</p>
<h2>Free Flight: explore the city</h2>
<p>No enemies and no clock. Learn the suit, follow the skyline and collect the gold data shards placed around the city. An arrow points to the nearest one. Clear them all and a new set appears.</p>
${pic('flight', 'Free Flight: boosting over the rooftops with a marker pointing to the next data shard', true)}
<h2>Ring Rush: a race against the clock</h2>
<p>A course of rings winds between the towers. Fly through each one in order before the time runs out. On a higher difficulty the rings are smaller, the course is longer and you have less time. Your best time is kept.</p>
${pic('rings', 'Ring Rush: hovering above the city with the next glowing ring ahead')}
<h2>Drone Siege: survive the waves</h2>
<p>Drone swarms close in on the city and you hold the sky. Heavy drones join from wave 3, and a carrier arrives on wave 5. Destroy drones quickly, one after another, to raise your combo multiplier.</p>
${pic('drones', 'Drone Siege: aiming at a marked drone high above the city')}
<h2>Street Patrol: clear the district</h2>
<p>Rogue rooftop turrets and armoured crawlers have taken over the district. Find and destroy every marked target before the clock runs out. Time left over adds bonus points.</p>
<h2>Which one first?</h2>
<p>Start with Free Flight to get used to <a href="/how-to-play">the controls</a>, then try Ring Rush on Rookie. Learn two or three <a href="/powers">powers</a> before Drone Siege.</p>`,
  },
  {
    path: 'powers', nav: 'Powers', heading: 'Powers and weapons',
    title: 'VIKRANT Powers: Beams, Bow, Disc and Every Combat Move',
    description: 'Every power and weapon in VIKRANT and how to use it: palm bolts, core beam, returning disc, splitting bow, mace, ward field, dive slam, punches and parries.',
    body: () => `
<p class="lead">Vikrant’s weapons are made of light, drawn from the core in his chest. With a mouse you only need three moves: shoot with the left button, scroll to pick a power, and use it with the right button.</p>
${pic('drones', 'Vikrant in the air over the city with enemy drones marked around him', true)}
<h2>Keyboard and mouse</h2>
${tab(MANUAL, 'Combat')}
<h2>Phone and tablet</h2>
${tab(TOUCH_MANUAL, 'Combat')}
<h2>Suits and their powers</h2>
<p>Every suit has the same weapons and one power of its own. Missions, achievements and daily challenges earn XP, and new levels unlock suits. Put one on in the Hangar, or change during play with <kbd>[</kbd> and <kbd>]</kbd>, or CHANGE SUIT under POWERS on a phone. Use its power with <kbd>5</kbd>, or pick it with the mouse wheel.</p>
${suits()}
<h2>Tips</h2>
<ul>
<li>Lock on with Focus when several drones are near, so that your punches reach the one you want.</li>
<li>A barrel roll shrugs off most incoming fire and dodges nets.</li>
<li>Special weapons use energy. Collect the blue cells to refill it.</li>
<li>Press block just before a hit lands to parry it.</li>
</ul>
<p>Try them in <a href="/missions">Drone Siege or Street Patrol</a>.</p>`,
  },
];

const MARK = '<svg viewBox="0 0 120 100" aria-hidden="true"><defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".45" stop-color="#ffc940"/><stop offset="1" stop-color="#ee9212"/></linearGradient></defs><path d="M0 4 34 4 60 62 86 4 120 4 60 100Z" fill="url(#gold)"/><path d="M16 13 30 13 60 78 90 13 104 13 60 86Z" fill="#0b1430"/><path d="M34 4 46 4 60 38 74 4 86 4 60 62Z" fill="url(#gold)" opacity=".75"/></svg>';

/** Title, description, address and share card: the same tags for the game and for the guide. */
export const headTags = ({ title, description, url }) => `<title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="max-image-preview:large" />
  <link rel="canonical" href="${url}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="VIKRANT" />
  <meta property="og:locale" content="en_GB" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${URL}/${SHARE.file}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="${SHARE.width}" />
  <meta property="og:image:height" content="${SHARE.height}" />
  <meta property="og:image:alt" content="${esc(SHARE.alt)}" />
  <meta name="twitter:card" content="summary_large_image" />`;

export const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

export function renderPage(page, { css, analytics }) {
  const url = `${URL}/${page.path}`;
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': url, url, name: page.title, description: page.description, inLanguage: 'en', isPartOf: { '@id': `${URL}/#site` }, about: { '@id': `${URL}/#game` } },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'VIKRANT', item: `${URL}/` }, { '@type': 'ListItem', position: 2, name: page.nav, item: url }] },
    ],
  };
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#070d1c" />
  ${headTags({ ...page, url })}
  <link rel="icon" href="/favicon.ico" sizes="32x32" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Exo+2:ital,wght@1,800;1,900&amp;family=Inter:wght@400;600&amp;display=swap" rel="stylesheet" />
  <style>${css}</style>
  ${jsonLd(data)}
</head>
<body>
<header>
  <a class="brand" href="/" aria-label="VIKRANT, play the game">${MARK}<span aria-hidden="true">IKRANT</span></a>
  <nav aria-label="Game guide">${PAGES.map((p) => `<a href="/${p.path}"${p === page ? ' aria-current="page"' : ''}>${esc(p.nav)}</a>`).join('')}</nav>
  <a class="play" href="/">Play free</a>
</header>
<main>
<h1>${esc(page.heading)}</h1>
${page.body().trim()}
<p class="go"><a class="play big" href="/">Play VIKRANT free</a><small>In your browser. No download, no sign-up.</small></p>
</main>
<footer>© 2026 Abhishek Kumar. All rights reserved.</footer>
${analytics}
</body>
</html>
`;
}

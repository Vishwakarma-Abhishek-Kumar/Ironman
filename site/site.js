// The address of the published game, and what search engines and shared links are told about it.
// If the game moves to a domain of its own, change URL here and build again: every tag, the sitemap and robots.txt follow.
export const URL = 'https://vikrant.abh-is-hek.workers.dev';

// Copies of the site that must stay out of search results: Cloudflare's previews, and the older project.
export const HIDDEN = [
  'https://:version-vikrant.abh-is-hek.workers.dev',
  'https://:version-ironman.abh-is-hek.workers.dev',
  'https://ironman.abh-is-hek.workers.dev',
];

export const HOME = {
  title: 'VIKRANT: Free 3D Superhero Flying Game in Your Browser',
  description: 'Fly an armoured superhero over a living Indian city. A free 3D action game: race through rings, fight drones and drive cars. No download, no sign-up.',
};

// Proves to Google Search Console that the site is ours. It must stay on the page.
export const GOOGLE = 'QwWSFU6w9TmGA5FEz_u1RK5igTSQmrW4BsdNyDd205o';

export const SHARE = { file: 'share.jpg', width: 1200, height: 630, alt: 'Vikrant, a superhero in black, silver and gold armour, looking over a bright Indian city' };

const MAKER = { '@type': 'Person', name: 'Abhishek Kumar', sameAs: ['https://www.instagram.com/console.log_starlord/'] };

/** What the game is, in the form search engines read (schema.org). Only what is true: no ratings, no reviews. */
export const gameData = () => ({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${URL}/#site`, name: 'VIKRANT', url: `${URL}/`, inLanguage: 'en' },
    {
      '@type': ['VideoGame', 'WebApplication'], '@id': `${URL}/#game`,
      name: 'VIKRANT', url: `${URL}/`, description: HOME.description, inLanguage: 'en',
      image: `${URL}/${SHARE.file}`,
      screenshot: ['flight', 'drive', 'drones', 'rings'].map((n) => `${URL}/guide/${n}.webp`),
      genre: ['Action', 'Superhero', 'Flying', 'Open world'],
      applicationCategory: 'GameApplication', operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript and WebGL 2', gamePlatform: 'Web browser', playMode: 'https://schema.org/SinglePlayer',
      isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      author: MAKER, copyrightHolder: MAKER, copyrightYear: 2026,
    },
  ],
});

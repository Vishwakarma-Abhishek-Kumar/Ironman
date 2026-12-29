# SKYFORGE

A browser flight-combat game built with Three.js and Vite: walk and fly an armoured suit through an endless city. The designed centre, about 3 km across, has an old town, parkland, a harbour and a river; beyond it, new blocks are generated as you fly.

The hero is Vikrant, in armour of his own.

## Run locally

Requires Node 20.19+ or 22.12+.

    npm install
    npm run dev

Open the address Vite prints (normally http://localhost:5173).

## Build and deploy

    npm run build
    npm run preview

`dist/` is a static site: upload it to any static host. `netlify.toml` is included for Netlify; Vercel detects Vite automatically.

## Controls

| Input | Action |
| --- | --- |
| W A S D | Walk / fly, relative to the camera; in flight A and D turn |
| Mouse | Look and aim |
| Shift | Sprint on foot, boost in the air; uses energy, which only collected energy puts back |
| Space | Jump on foot, climb in the air |
| Space, held | Take off |
| F | Get in or out of a vehicle; in the air, thrusters on or off |
| E | Shop, sit or talk; in the air, dive slam |
| 8, 9, 0 | Use what you bought (the bag holds three things) |
| C or Ctrl | Descend / land |
| Left mouse, J | Fire |
| Right mouse | Homing missile |
| A A / D D | Barrel roll |
| P or Esc | Pause |
| H | Controls screen |

Touch devices get an on-screen stick and buttons.

## Modes

Free Flight, Ring Rush, Drone Siege, Street Patrol. The Hangar plays Vikrant's suit-up (skip or replay it there). Progress is saved in the browser.

## Layout

    src/core    input, audio, storage, helpers
    src/game    player, combat, modes, effects
    src/world   city, sky, props (cars, people, trees), asset loading
    src/suits   Vikrant: stats, skeleton, movement and suit-up
    src/ui      HUD and hangar
    public/assets  sky images and surface textures
    public/models  Vikrant's model, built by tools/vikrant

## Credits

Sky images, textures and street furniture models: [Poly Haven](https://polyhaven.com), CC0. Other audio and code are generated in this project.

**Before publishing:** read [public/models/CREDITS.md](public/models/CREDITS.md). The Iron Man model is non-commercial only (CC BY-NC-SA 4.0), and the Hulkbuster's author and licence are unknown, so it is for private use only.

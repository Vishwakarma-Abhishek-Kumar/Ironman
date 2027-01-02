// Every control in the game, in one place: the move modules implement them and the
// flight manual lists them. `keys` is what to print; spaces separate key caps, and
// "/" (either) and "+" (together) are joiners. `id` names the move in code.

/** The same for a touch screen: what each button does. */
export const TOUCH_MANUAL = [
  {
    tab: 'Flying',
    groups: [{
      title: 'Moving about',
      rows: [
        { keys: 'Left stick', name: 'Move', text: 'Walk on foot, fly in the air.' },
        { keys: 'Drag right', name: 'Look and aim', text: 'Slide a thumb over the right half of the screen.' },
        { keys: '▲', name: 'Lift off and climb', text: 'Tap to take off, hold to go higher.' },
        { keys: '▼', name: 'Come down and land', text: 'Hold until your feet touch the ground.' },
        { keys: 'BOOST', name: 'Sprint and boost', text: 'Tap to keep it on, tap again or LAND to stop, or just hold it. Run on foot, fly faster in the air.' },
        { keys: 'ROLL', name: 'Barrel roll', text: 'In the air. Shrugs off most incoming fire and dodges nets.' },
        { keys: 'TEAR', name: 'Break a net', text: 'Shows when a net has you. Tap it fast.' },
        { keys: 'Tap the label', name: 'Shop, sit, talk, drive', text: 'On foot, near a shop, a bench, a person or a parked vehicle.' },
        { keys: 'Tap your bag', name: 'Use what you bought', text: 'Eat, drink, read, wear or rub it on. The bag holds three things.' },
        { keys: 'Pause button', name: 'Pause', text: 'In the top corner. Settings, restart and this manual are there.' },
      ],
    }],
  },
  {
    tab: 'Driving',
    groups: [{
      title: 'Cars, scooters and motorbikes',
      rows: [
        { keys: 'Tap the label', name: 'Get in', text: 'Walk up to a car, scooter or motorbike. Take one from its driver and VYUH comes after you.' },
        { keys: 'Wheel', name: 'Steer', text: 'Slide your left thumb from side to side.' },
        { keys: 'GAS', name: 'Drive', text: 'Hold to go faster.' },
        { keys: 'BRAKE', name: 'Brake and reverse', text: 'Hold to stop, keep holding to back up.' },
        { keys: 'HAND', name: 'Handbrake', text: 'Locks the back wheels, for tight turns.' },
        { keys: 'FIRE', name: 'Shoot', text: 'Slide the thumb to aim.' },
        { keys: 'MSL', name: 'Missile', text: 'At the target ahead.' },
        { keys: 'HORN', name: 'Horn', text: 'Hold it down.' },
        { keys: 'GET OUT', name: 'Get out', text: 'Brakes first, then climbs out.' },
      ],
    }],
  },
  {
    tab: 'Combat',
    groups: [
      {
        title: 'Always at hand',
        rows: [
          { keys: 'FIRE', name: 'Palm bolts', text: 'Hold to keep firing, and slide the thumb to aim.' },
          { keys: 'MSL', name: 'Missile', text: 'A homing missile at the target ahead. Uses a little energy.' },
          { keys: 'HIT', name: 'Three-hit combo', text: 'Hold to chain punches up close.' },
          { keys: 'BLOCK', name: 'Guard and parry', text: 'Hold to block, or press just before a hit to parry.' },
        ],
      },
      {
        title: 'Weapons of light',
        rows: [
          { keys: 'DISC', name: 'Returning disc', text: 'Cuts through up to four enemies, then flies back to his hand.' },
          { keys: 'BOW', name: 'Splitting bow', text: 'Hold to draw, let go to shoot. A full draw splits into seven arrows.' },
          { keys: 'MACE', name: 'Mace', text: 'Splits the ground in front of you. On foot.' },
          { keys: 'HOOD', name: 'Hood or helmet', text: 'What he wears on his head: bare, a hood or a helmet. The choice depends on the suit.' },
        ],
      },
      {
        title: 'Under POWERS',
        rows: [
          { keys: 'CORE BEAM', name: 'Core beam', text: 'A heavy beam from the chest.' },
          { keys: 'TWIN BEAMS', name: 'Twin beams', text: 'Hold for a beam from each palm, and slide the thumb to aim.' },
          { keys: 'SUN SWEEP', name: 'Sun sweep', text: 'A beam swept across everything ahead.' },
          { keys: 'WARD FIELD', name: 'Suit power', text: 'Each suit has its own, and the button carries its name. Vikrant’s ward field soaks up three hits.' },
          { keys: 'SHOCK RING', name: 'Shock ring', text: 'A blast wave all round you.' },
          { keys: 'DIVE SLAM', name: 'Dive slam', text: 'Plunge from the air.' },
          { keys: 'GRAPPLE', name: 'Grapple line', text: 'Aim at a building and hold to reel in.' },
          { keys: 'AIR DASH', name: 'Air dash', text: 'Burst toward the crosshair.' },
          { keys: 'FOCUS', name: 'Focus', text: 'Lock on to the nearest enemy.' },
          { keys: 'THROW CAR', name: 'Car throw', text: 'Face a car, tap to lift, tap again to throw.' },
          { keys: 'CHANGE SUIT', name: 'Change suit', text: 'Into the next suit you have unlocked. Shows once you have two.' },
        ],
      },
    ],
  },
  {
    tab: 'Hangar',
    groups: [{
      title: 'The suit gallery',
      rows: [
        { keys: 'Swipe', name: 'Rotate', text: 'Turn the suit on its platform.' },
        { keys: 'Tap a suit', name: 'Look at it', text: 'Its stats, its power and the level that unlocks it.' },
        { keys: 'EQUIP SUIT', name: 'Put it on', text: 'Then FLY IN IT starts a Free Flight.' },
        { keys: 'HEAD', name: 'Hood or helmet', text: 'What he wears on his head: bare, a hood or a helmet. The choice depends on the suit.' },
        { keys: 'REPLAY SUIT-UP', name: 'Replay', text: 'Watch the suit assemble again. Tap it during the show to skip.' },
      ],
    }],
  },
];

export const MANUAL = [
  {
    tab: 'Tricks',
    groups: [{
      title: 'In the air',
      rows: [
        { id: 'loop', keys: 'U', name: 'Vertical loop', text: 'Fly a full circle and level out. Needs open air overhead.' },
        { id: 'roll', keys: 'A A / D D', name: 'Barrel roll', text: 'Double-tap a side to roll that way. Shrugs off most incoming fire and dodges nets.' },
        { id: 'corkscrew', keys: 'A / D + V', name: 'Corkscrew', text: 'Spin forward along your line of flight.' },
        { id: 'wallkick', keys: 'Space', name: 'Wall kick', text: 'Press beside a wall to push off it.' },
        { id: 'frontflip', keys: 'V', name: 'Front flip', text: 'Tumble forward once.' },
        { id: 'backvault', keys: 'S + V', name: 'Back vault', text: 'Flip backwards and gain a little height.' },
        { id: 'reversal', keys: 'Z', name: 'Reversal', text: 'Snap round to face the way you came. Shares a cooldown with air dash.' },
        { id: 'skid', keys: 'W + C', name: 'Skid landing', text: 'Come in fast and low, then slide to a stop on your feet.' },
      ],
    }],
  },
  {
    tab: 'Flight',
    groups: [
      {
        title: 'Movement',
        rows: [
          { keys: 'W A S D / ↑ ↓ ← →', name: 'Move', text: 'Walk on foot, fly in the air.' },
          { keys: 'Mouse', name: 'Steer and aim', text: 'Look around and aim.' },
          { keys: 'Space', name: 'Jump', text: 'On foot. In the air, hold to climb.' },
          { keys: 'Space', name: 'Fly', text: 'Hold to take off.' },
          { keys: 'C / Ctrl', name: 'Descend and land', text: 'Hold to come down and land.' },
          { keys: 'Space', name: 'Tear a net', text: 'Tap fast when VYUH has you under one.' },
          { keys: 'Shift', name: 'Sprint and boost', text: 'Run on foot, boost in the air. It uses no energy.' },
          { id: 'flight', keys: 'F', name: 'Thrusters on or off', text: 'In the air. Cut the jets to free-fall, press again to catch yourself.' },
          { keys: 'E', name: 'Use', text: 'On foot, with no enemy close by: order at a shop, stall or cart, sit down or say hello. E again to leave.' },
          { keys: '1 – 7', name: 'Order', text: 'At a shop, stall or cart: the number beside what you want. It goes into your bag.' },
          { keys: '8 / 9 / 0', name: 'Use what you bought', text: 'Eat, drink, read, wear or rub it on, on foot or in the air. The bag holds three things.' },
        ],
      },
      {
        title: 'Techniques',
        rows: [
          { id: 'clouds', keys: '7', name: 'Above the clouds', text: 'Shoot straight up past the cloud line.' },
          { id: 'pier', keys: 'G', name: 'Harbour pier', text: 'Jump to the pier.' },
          { id: 'home', keys: 'I / Home', name: 'Return to base', text: 'Go back to the plaza where you started.' },
          { id: 'launch', keys: 'W + Shift', name: 'Rooftop launch', text: 'Hold on a rooftop to lean in and blast off.' },
          { id: 'brake', keys: 'Release', name: 'Air brake', text: 'Above 140 km/h, let go of everything to stop hard.' },
          { id: 'drift', keys: 'Alt', name: 'Drift', text: 'Hold while turning at speed, release to boost out.' },
          { id: 'dash', keys: 'B', name: 'Air dash', text: 'Burst toward the crosshair. Shares a cooldown with reversal.' },
          { id: 'kneel', keys: 'C', name: 'Hero landing', text: 'Hover low over a street and hold C to drop onto one knee.' },
        ],
      },
    ],
  },
  {
    tab: 'Combat',
    groups: [
      {
        title: 'All you need',
        rows: [
          { id: 'fire', keys: 'Left-click', name: 'Shoot', text: 'Bolts from the right palm. Hold to keep firing.' },
          { id: 'pick', keys: 'Scroll / , .', name: 'Pick a power', text: 'The one picked is shown at the bottom of the screen.' },
          { id: 'use', keys: 'Right-click', name: 'Use the power', text: 'Hold it for beams, the bow and the grapple line.' },
          { keys: 'E', name: 'Punch', text: 'Hold to keep punching.' },
          { keys: 'Q', name: 'Block or dodge', text: 'Hold to block. With A or D it is a dodge.' },
        ],
      },
      {
        title: 'Close combat',
        rows: [
          { id: 'focus', keys: 'Tab', name: 'Focus', text: 'Lock on to the nearest enemy, press again for the next.' },
          { id: 'combo', keys: 'E / J', name: 'Three-hit combo', text: 'Hold to chain punches. Add W before the third for an uppercut.' },
          { id: 'kneeflip', keys: 'E + S', name: 'Knee flip', text: 'Hold S on the second hit to drive in a knee and flip away.' },
          { id: 'followup', keys: 'Right-click', name: 'Follow-up', text: 'Fire during the flip to finish the target.' },
          { id: 'guard', keys: 'Q / K', name: 'Guard and parry', text: 'Hold to block. Press just before a hit to parry it.' },
          { id: 'dodge', keys: 'A / D + Q', name: 'Dodge', text: 'Sidestep or side-dash out of the way.' },
          { id: 'backroll', keys: 'S + Q', name: 'Back roll', text: 'On foot. Hold Space during the roll to launch.' },
          { id: 'ram', keys: 'Shift', name: 'Ram', text: 'Boost into an enemy at over 120 km/h.' },
        ],
      },
      {
        title: 'Weapons of light',
        rows: [
          { id: 'disc', keys: '2', name: 'Returning disc', text: 'Cuts through up to four enemies, then flies back to his hand.' },
          { id: 'bow', keys: '3', name: 'Splitting bow', text: 'Hold to draw, let go to shoot. A full draw splits into seven arrows.' },
          { id: 'mace', keys: 'X', name: 'Mace', text: 'On foot, splits the ground in front of you.' },
          { id: 'hood', keys: 'Y', name: 'Hood or helmet', text: 'What he wears on his head: bare, a hood or a helmet. The choice depends on the suit.' },
          { id: 'suit', keys: '[ / ]', name: 'Change suit', text: 'Into the suit before or after this one, of those you have unlocked. On foot or in the air.' },
        ],
      },
      {
        title: 'Every power, and its shortcut if you like one',
        rows: [
          { id: 'beams', keys: 'Scroll', name: 'Twin beams', text: 'A beam from each palm, for as long as you hold.' },
          { id: 'corebeam', keys: '1', name: 'Core beam', text: 'A heavy beam from the chest.' },
          { id: 'sweep', keys: '4', name: 'Sun sweep', text: 'A beam swept in an arc across everything ahead.' },
          { id: 'ward', keys: '5', name: 'Suit power', text: 'Each suit has its own. Vikrant’s is the ward field: three hits in 3.2 s.' },
          { id: 'grapple', keys: '6', name: 'Grapple line', text: 'Aim at a building within 155 m and hold to reel in.' },
          { id: 'shockring', keys: 'Scroll', name: 'Shock ring', text: 'A blast wave all round you.' },
          { id: 'slam', keys: 'Scroll', name: 'Dive slam', text: 'Plunge from the air. Space cancels. Shares a cooldown with shock ring.' },
          { id: 'carthrow', keys: 'T', name: 'Car throw', text: 'Face a car, tap to lift it, tap again to throw. E drops it.' },
        ],
      },
    ],
  },
  {
    tab: 'Driving',
    groups: [{
      title: 'Cars, scooters and motorbikes',
      rows: [
        { keys: 'F', name: 'Get in or out', text: 'Beside a car, scooter or motorbike. Moving, it brakes first. Take one from its driver and VYUH comes after you.' },
        { keys: 'W / S', name: 'Gas and brake', text: 'S also reverses once you have stopped. The arrow keys drive too.' },
        { keys: 'A / D', name: 'Steer', text: 'A bike leans into the turn. Too fast, and it slides away.' },
        { keys: 'Space', name: 'Handbrake', text: 'Locks the back wheels, for tight turns.' },
        { keys: 'Mouse', name: 'Look and aim', text: 'Leave it still and the view swings back behind you.' },
        { keys: 'Left-click', name: 'Palm bolts', text: 'Your right hand stays free to shoot.' },
        { keys: 'Right-click / 2', name: 'Missile', text: 'At the target ahead.' },
        { keys: 'Q', name: 'Horn', text: 'Hold it down.' },
      ],
    }],
  },
  {
    tab: 'System',
    groups: [
      {
        title: 'Game',
        rows: [
          { keys: 'H', name: 'Flight manual', text: 'Open or close this manual.' },
          { keys: 'P / Esc', name: 'Pause', text: 'Either one pauses. P also resumes.' },
          { keys: 'R', name: 'Restart', text: 'Restart the mission or return to the start.' },
          { keys: 'M', name: 'Sound', text: 'Sound on or off.' },
          { keys: 'F3', name: 'Performance', text: 'Show frame rate, frame time and resolution.' },
          { keys: 'N', name: 'Time of day', text: 'Cycle day, dusk and night.' },
          { keys: 'O', name: 'Weather', text: 'Cycle clear, rain and fog.' },
        ],
      },
      {
        title: 'Hangar',
        rows: [
          { keys: 'Drag', name: 'Rotate', text: 'Turn the suit on its platform.' },
          { keys: '← / →', name: 'Browse', text: 'The suit before or after this one.' },
          { keys: 'Enter', name: 'Equip', text: 'Put on the suit you are looking at. If you have it on already, fly in it.' },
          { keys: 'Y', name: 'Hood or helmet', text: 'What he wears on his head: bare, a hood or a helmet. The choice depends on the suit.' },
          { keys: 'E', name: 'Replay', text: 'Watch the suit assemble again.' },
          { keys: 'G / Esc', name: 'Leave', text: 'Back to the menu.' },
        ],
      },
    ],
  },
];

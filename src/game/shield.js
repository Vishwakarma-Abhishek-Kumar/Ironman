import * as THREE from 'three';
import { glowColor, rand } from '../core/util.js';
import { HALF, PITCH, laneOf } from '../world/city.js';

// VYUH (Sanskrit for a battle formation), the force that hunts him: shoot passers-by, blow up vehicles or take one from its driver and they come for you. Drones first, then
// armoured trucks, then a gunship; the drones and trucks throw nets (net.js). Stay out of their sight
// for long enough and they give up.
const STEPS = [1, 4, 10]; // people and vehicles hit before each wanted level
const FORCE = [null,
  { drone: 3 },
  { drone: 3, heavy: 1, truck: 3 },
  { drone: 4, heavy: 2, truck: 3, carrier: 1 },
];
const ORDERS = ['', 'DRONES INBOUND', 'ARMORED TRUCKS DEPLOYED', 'GUNSHIP ON STATION'];
const LOSE_AFTER = 18; // seconds unseen
const _v = new THREE.Vector3();

export class Shield {
  constructor(game) {
    this.game = game;
    this.lamp = new THREE.SphereGeometry(0.28, 8, 6);
    this.red = new THREE.MeshBasicMaterial({ color: glowColor(0xff2233, 3) });
    this.blue = new THREE.MeshBasicMaterial({ color: glowColor(0x2277ff, 3) });
    this.reset();
  }

  reset() {
    this.heat = 0; this.level = 0; this.unseen = 0; this.next = 0; this.look = 0;
    this.spotted = false; this.time = 0; this.units = [];
    this.tally = { people: 0, vehicles: 0, stolen: 0 };
    this.known = new THREE.Vector3(); // where they last saw or heard you
  }

  /** Seconds left before they give up, while they cannot see you. */
  get losing() { return this.level && this.unseen > 4 ? Math.max(0, LOSE_AFTER - this.unseen) : 0; }

  /** What he is wanted for, in a few words. */
  get charge() {
    const { people, vehicles, stolen } = this.tally, some = (n, one, many) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
    return [...some(vehicles, 'VEHICLE DESTROYED', 'VEHICLES DESTROYED'), ...some(stolen, 'VEHICLE STOLEN', 'VEHICLES STOLEN'), ...some(people, 'PERSON HURT', 'PEOPLE HURT')].join(' · ');
  }

  offence(count, kind = 'people') {
    this.tally[kind] += kind === 'vehicles' ? 1 : count;
    this.heat += count;
    this.unseen = 0;
    this.known.copy(this.game.player.pos);
    const level = STEPS.filter((s) => this.heat >= s).length;
    if (level <= this.level) return;
    this.next = this.level ? Math.min(this.next, 1.5) : 2.5; // they take a moment to arrive
    this.level = level;
    this.game.banner('VYUH ALERT', `${kind === 'vehicles' ? 'VEHICLE DESTROYED' : kind === 'stolen' ? 'VEHICLE STOLEN' : 'CIVILIANS HURT'} · ${ORDERS[level]}`);
    this.game.audio.alarm();
  }

  update(dt) {
    if (!this.level) return;
    const { player: P, city } = this.game;
    this.time += dt;
    // shooting one of them down gives away where you are
    if (this.units.some((e) => !e.alive && !e.dropped)) this.known.copy(P.pos);
    this.units = this.units.filter((e) => e.alive);

    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.25;
      this.spotted = !P.hidden && this.units.some((e) => e.pos.distanceTo(P.pos) < 260 && city.lineClear(_v.copy(e.pos).setY(e.pos.y + 3), P.pos, 8));
    }
    this.unseen = this.spotted ? 0 : this.unseen + dt;
    if (this.spotted) this.known.copy(P.pos);
    if (this.unseen > LOSE_AFTER || !P.alive) { this.standDown(P.alive); return; }

    // fresh units are only sent while you are still around where they last knew you to be, and
    // cannot be put down ahead of a suit at speed, or getting away would be impossible
    this.next -= dt;
    if (this.next <= 0 && P.speed < 50 && this.known.distanceTo(P.pos) < 220) { this.next = 4; this.reinforce(); }

    const red = Math.floor(this.time * 4) % 2 === 0;
    for (const e of this.units) {
      e.lamps[0].visible = red; e.lamps[1].visible = !red;
      e.quarry = this.spotted ? null : this.known;
      if (e.type === 'carrier') { e.center.copy(this.known); e.spawnCd = 99; } // circles where they last saw you
      // left far behind: drop it, and the next call sends one closer
      if (e.type !== 'carrier' && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) > 420) this.remove(e);
    }
  }

  reinforce() {
    const { enemies, city, diff } = this.game, P = this.known; // they are sent where they think you are
    for (const [type, wanted] of Object.entries(FORCE[this.level])) {
      if (this.units.filter((e) => e.alive && e.type === type).length >= wanted) continue;
      const a = rand(0, Math.PI * 2);
      const air = _v.set(P.x + Math.cos(a) * 150, Math.max(P.y + 35, 60), P.z + Math.sin(a) * 150);
      let e;
      if (type === 'truck') {
        const spot = this.street(P);
        if (!spot) continue;
        e = enemies.spawnTruck(city, diff, spot);
        this.livery(e, 2.95, 0.55);
      } else if (type === 'carrier') {
        e = enemies.spawnCarrier(air.setY(190), diff);
        Object.assign(e, { hp: 500 * diff.hp, maxHp: 500 * diff.hp, radius: 10, spawnCd: 99, boss: false });
        e.mesh.scale.setScalar(0.55);
        this.livery(e, -9, 9);
      } else {
        e = enemies.spawnDrone(air, type === 'heavy', diff);
        this.livery(e, 0.9, 0.7);
      }
      e.shield = true;
      e.score = type === 'carrier' ? 800 : 60;
      this.units.push(e);
    }
  }

  /** A stretch of dry road 90 to 150 m from the suit for a truck to start on. */
  street(P) {
    for (let t = 0; t < 8; t++) {
      const axis = Math.random() < 0.5 ? 'x' : 'z';
      const across = axis === 'x' ? P.z : P.x, along = axis === 'x' ? P.x : P.z;
      const line = -HALF + Math.round((across + HALF) / PITCH) * PITCH;
      if (axis === 'z' && line === 0) continue; // the metro's pillars are in the way
      const dir = Math.random() < 0.5 ? 1 : -1;
      const s = along - dir * rand(90, 150);
      const lane = line + laneOf(axis, dir);
      const x = axis === 'x' ? s : lane, z = axis === 'x' ? lane : s;
      if (!this.game.city.waterAt(x, z, 4)) return { axis, dir, x, z };
    }
    return null;
  }

  /** Flashing red and blue, so they are not mistaken for anyone else. */
  livery(e, height, width) {
    const big = e.type === 'carrier' ? 5 : 1;
    e.lamps = [this.red, this.blue].map((material, i) => {
      const lamp = new THREE.Mesh(this.lamp, material);
      lamp.position.set((i ? 1 : -1) * width, height, 0);
      lamp.scale.setScalar(big);
      e.mesh.add(lamp);
      return lamp;
    });
  }

  remove(e) {
    e.alive = false;
    e.dropped = true; // left behind, not shot down
    this.game.enemies.scene.remove(e.mesh);
  }

  standDown(escaped) {
    for (const e of this.units) if (e.alive) this.remove(e);
    this.game.enemies.prune();
    this.reset();
    if (escaped) this.game.banner('', 'VYUH LOST YOU');
  }
}

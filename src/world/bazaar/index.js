import { Plan } from './kit.js';

// The bustle of an Indian street, laid over the city once that stands: each part is a file of its own.
const PARTS = [];

export class Bazaar {
  constructor(city, parts = PARTS) {
    this.plan = new Plan(city);
    this.took = {};
    for (const [name, part] of parts) {
      const from = performance.now();
      part(this.plan);
      this.took[name] = Math.round(performance.now() - from);
    }
  }

  get tiles() { return this.plan.tiles; }
  update(dt, t, focus) { for (const move of this.plan.movers) move(dt, focus, t); }
}

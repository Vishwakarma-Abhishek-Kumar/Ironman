import * as THREE from 'three';
import { mirrorMap, mirrorMatrix, weather } from './ultra.js';
import { WATER_Y } from './waves.js';
import { SHORE, RIVER_X, BLOCK, HALF } from './city.js';

/**
 * Ultra only: the city seen in the river, the sea and the puddles. The large things are drawn a second time,
 * small, from where the eye would be under the water, into a corner of the screen that the real frame then
 * covers. (Drawn on the screen and not into a texture, the same shaders serve and nothing is compiled twice.)
 * Every other frame is enough: the picture is laid on by where it was taken from.
 */
const LAYER = 5;     // what the mirror sees
const HIGH = 170;    // from above this the ripples hide it
const W = mirrorMap.image.width, H = mirrorMap.image.height;

const _p = new THREE.Vector3(), _q = new THREE.Vector4(), _plane = new THREE.Plane(), _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _size = new THREE.Vector2();
const UP = new THREE.Vector3(0, 1, 0);

export class Mirror {
  constructor(game) {
    this.game = game;
    this.camera = new THREE.PerspectiveCamera();
    this.camera.layers.set(LAYER);
    this.camera.matrixAutoUpdate = false;
    this.water = [
      new THREE.Box3(new THREE.Vector3(RIVER_X - BLOCK / 2, -2, -HALF - 1500), new THREE.Vector3(RIVER_X + BLOCK / 2, 0, HALF + 1500)),
      new THREE.Box3(new THREE.Vector3(SHORE, -2, -2500), new THREE.Vector3(SHORE + 900, 0, 2500)),
    ];
    this.turn = 0;
    this.drawn = false;
  }

  /** Marks what is worth reflecting: whatever is large. Again after a change of setting, which resets the layers. */
  tag(on) {
    const { city, scene, sky, sun, hemi } = this.game;
    const skip = new Set([city.people?.group, city.hawkers?.group, city.street?.group, city.water, city.river, city.waves.mesh, ...(city.land || [])]);
    skip.delete(city.group); // some of them put their things straight into the city
    const visit = (o) => {
      if (skip.has(o)) return;
      if (o.isLight || o.isLOD || o === sky.mesh || (o.isMesh && this.large(o))) { if (on) o.layers.enable(LAYER); else o.layers.disable(LAYER); }
      o.children.forEach(visit);
    };
    visit(city.group);
    scene.children.forEach((o) => { if (o.isLight || o === sky.mesh) visit(o); });
    [sun, hemi].forEach(visit);
    this.drawn = false;
    weather.y = 0;
  }

  large(mesh) {
    const g = mesh.geometry, key = mesh.material.customProgramCacheKey?.() || '';
    if (!g?.attributes.position || /street-ground|ground-overlay|water|human/.test(key)) return false;
    if (!g.boundingSphere) g.computeBoundingSphere();
    let r = g.boundingSphere.radius;
    if (mesh.isInstancedMesh) {
      if (!mesh.count) return false;
      mesh.getMatrixAt(0, _m);
      r *= _m.getMaxScaleOnAxis();
    }
    return r > 2.6;
  }

  render(renderer, scene, camera, rain) {
    weather.x = rain ? 1 : 0;
    const level = rain ? 0.02 : WATER_Y, eye = camera.matrixWorld.elements[13];
    let seen = eye > level + 0.1 && eye < HIGH && this.game.sun.shadow.map;
    renderer.getDrawingBufferSize(_size);
    if (_size.x < W || _size.y < H) seen = false;
    if (seen && !rain) {
      _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      _p.setFromMatrixPosition(camera.matrixWorld);
      seen = this.water.some((b) => b.distanceToPoint(_p) < 420 && _f.intersectsBox(b));
    }
    if (!seen) { this.drawn = false; weather.y = 0; return false; }
    this.turn ^= 1;
    if (this.drawn && this.turn) return false;

    // the eye turned over in the water, then its picture turned left to right, so that front faces stay in front
    const c = this.camera, e = camera.matrixWorld.elements;
    c.matrixWorld.copy(camera.matrixWorld);
    const t = c.matrixWorld.elements;
    for (const i of [1, 5, 9]) t[i] = -e[i];
    t[13] = 2 * level - e[13];
    for (const i of [0, 1, 2]) t[i] = -t[i];
    c.matrix.copy(c.matrixWorld);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.matrixWorldAutoUpdate = false;
    c.projectionMatrix.copy(camera.projectionMatrix);
    // where a point of the world lies in the picture
    mirrorMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // nothing under the water may stand in the way: the near plane is laid along the surface
    _plane.setFromNormalAndCoplanarPoint(UP, _p.set(0, level - 0.05, 0)).applyMatrix4(c.matrixWorldInverse);
    const clip = _q.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant), P = c.projectionMatrix.elements;
    const x = (Math.sign(clip.x) + P[8]) / P[0], y = (Math.sign(clip.y) + P[9]) / P[5], w = (1 + P[10]) / P[14];
    clip.multiplyScalar(2 / (clip.x * x + clip.y * y - clip.z + clip.w * w));
    P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1; P[14] = clip.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const shadows = renderer.shadowMap, auto = shadows.autoUpdate, needs = shadows.needsUpdate, ratio = renderer.getPixelRatio();
    shadows.autoUpdate = shadows.needsUpdate = false; // they would be drawn from what the mirror sees alone
    renderer.getSize(_size);
    renderer.setViewport(0, 0, W / ratio, H / ratio);
    renderer.render(scene, c);
    renderer.copyFramebufferToTexture(mirrorMap);
    renderer.setViewport(0, 0, _size.x, _size.y);
    shadows.autoUpdate = auto; shadows.needsUpdate = needs;
    this.drawn = true;
    weather.y = 1;
    return true;
  }
}

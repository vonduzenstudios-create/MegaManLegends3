import * as THREE from 'three';
import type { CollisionWorld } from '../../engine/collision';
import { toon } from '../../engine/toon';
import type { ShopInterior } from './interior';

/**
 * Sprocket, Dobbin's sweeping robot: a dented bucket on one wobbly wheel
 * with a broom for an arm. It wanders the shop, bumps into things, spins
 * round in a huff and tries again. It also scoots out of your way.
 */
export class Sprocket {
  readonly root = new THREE.Group();
  private pos: THREE.Vector3;
  private heading = Math.random() * Math.PI * 2;
  private stuck = 0;
  private turn = 0;
  private broom: THREE.Group;
  private eye: THREE.Mesh;
  private body: THREE.Group;

  constructor(
    scene: THREE.Scene,
    private world: CollisionWorld,
    private shop: ShopInterior,
  ) {
    this.pos = shop.entry.clone().add(new THREE.Vector3(-2.5, 0, 2));
    this.body = new THREE.Group();
    const shell = toon(0x4a8a9a);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.45, 14), shell);
    bucket.position.y = 0.42;
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xc9a040));
    lid.position.y = 0.64;
    lid.rotation.z = 0.15;
    this.eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0x9fffd0 }));
    this.eye.position.set(0, 0.55, 0.24);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.05, 6, 12), toon(0x262628));
    wheel.position.y = 0.14;
    wheel.rotation.y = Math.PI / 2;
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.35, 4), toon(0x55555a));
    antenna.position.set(0.1, 0.9, 0);
    antenna.rotation.z = -0.3;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff5040 }));
    tip.position.set(0.15, 1.06, 0);
    this.broom = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 5), toon(0x8a6238));
    stick.rotation.x = 1.1;
    stick.position.set(0, -0.1, 0.25);
    const bristles = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.12), toon(0xd8b860));
    bristles.position.set(0, -0.26, 0.56);
    this.broom.add(stick, bristles);
    this.broom.position.set(0.28, 0.45, 0);
    this.body.add(bucket, lid, this.eye, antenna, tip, this.broom);
    this.body.traverse((o) => (o.castShadow = true));
    this.root.add(this.body, wheel);
    scene.add(this.root);
  }

  update(dt: number, time: number, player: THREE.Vector3) {
    const fwd = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    if (this.turn > 0) {
      // Grumpy spin after a bump.
      this.turn -= dt;
      this.heading += dt * 5;
    } else {
      const toPlayer = new THREE.Vector3(player.x - this.pos.x, 0, player.z - this.pos.z);
      const dist = toPlayer.length();
      // Scoot away if you get too close.
      if (dist < 1.4 && dist > 1e-3) {
        const away = Math.atan2(-toPlayer.x, -toPlayer.z);
        this.heading += Math.atan2(Math.sin(away - this.heading), Math.cos(away - this.heading)) * Math.min(1, dt * 6);
      } else this.heading += Math.sin(time * 0.7) * dt * 0.8;
      const speed = dist < 1.4 ? 1.8 : 0.7;
      const next = this.pos.clone().addScaledVector(fwd, speed * dt);
      const probe = next.clone().addScaledVector(fwd, 0.3).setY(this.pos.y + 0.4);
      if (this.world.sphereHits(probe, 0.3) || !this.shop.contains(probe) || this.shop.atExit(probe)) {
        this.stuck += dt;
        if (this.stuck > 0.1) {
          this.turn = 0.4 + Math.random() * 0.6;
          this.stuck = 0;
        }
      } else {
        this.pos.copy(next);
        this.stuck = 0;
      }
    }
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;
    this.body.rotation.z = Math.sin(time * 9) * 0.06;
    this.body.position.y = Math.abs(Math.sin(time * 11)) * 0.03;
    this.broom.rotation.y = Math.sin(time * 6) * 0.5;
    (this.eye.material as THREE.MeshBasicMaterial).color.setHex(this.turn > 0 ? 0xff6040 : Math.sin(time * 2) > 0.95 ? 0x204030 : 0x9fffd0);
  }
}

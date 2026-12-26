import * as THREE from 'three';
import { onTheme } from './theme3d';

/** A dark room with a few softboxes: gives moist tissue the long, clean highlights of a photo studio. */
function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  const wall = new THREE.Mesh(
    new THREE.SphereGeometry(40, 32, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.105, 0.12), side: THREE.BackSide }),
  );
  room.add(wall);
  const box = (x: number, y: number, z: number, w: number, h: number, c: [number, number, number]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  box(0, 26, 4, 26, 16, [7, 6.7, 6.3]); // overhead
  box(26, 10, 14, 9, 22, [5, 4.8, 4.5]); // tall strips on both sides, front and back
  box(-26, 8, 14, 7, 22, [3, 3.2, 3.6]);
  box(20, 6, -24, 6, 24, [5, 5.4, 6.4]);
  box(-20, 6, -24, 6, 24, [5, 5.4, 6.4]);
  box(0, -24, 0, 30, 30, [0.35, 0.28, 0.26]); // weak warm bounce from the floor
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(room, 0.015).texture;
  pmrem.dispose();
  return tex;
}

/** swaps the shared stage lighting for the studio while the brain is on show */
export class Studio {
  /** the shared front light is dimmed so the shape is drawn by the sides and the rim */
  private key: THREE.DirectionalLight | null = null;
  private keyWas = 0;
  private env: THREE.Texture;
  private previous: { env: THREE.Texture | null; intensity: number; tone: THREE.ToneMapping } | null = null;
  private rig = new THREE.Group();
  private off: (() => void) | null = null;

  constructor(private scene: THREE.Scene, private camera: THREE.Camera, private renderer: THREE.WebGLRenderer) {
    this.env = studioEnvironment(renderer);
    const left = new THREE.DirectionalLight(0xe4ecff, 1);
    left.position.set(-9, 5, -9);
    const right = new THREE.DirectionalLight(0xfff0e4, 1);
    right.position.set(9, 6, -8);
    this.rig.add(left, right);
  }

  enter() {
    this.previous = { env: this.scene.environment, intensity: this.scene.environmentIntensity, tone: this.renderer.toneMapping };
    this.renderer.toneMapping = THREE.NeutralToneMapping; // keeps tissue and paint colours rich
    this.scene.environment = this.env;
    this.key = this.scene.getObjectByName('stage-key') as THREE.DirectionalLight | null;
    this.camera.add(this.rig);
    this.off = onTheme((light) => {
      // SceneManager sets its own value on a theme change, so apply ours after it
      queueMicrotask(() => {
        if (!this.previous) return;
        this.scene.environmentIntensity = light ? 0.4 : 0.3;
        if (this.key) { this.keyWas = light ? 2.1 : 2.5; this.key.intensity = light ? 1.5 : 1.35; this.key.position.set(5, 11, 6); }
      });
      this.rig.children.forEach((l) => ((l as THREE.DirectionalLight).intensity = light ? 1.2 : 2.6));
    });
  }

  exit() {
    this.off?.();
    if (this.previous) {
      this.scene.environment = this.previous.env;
      this.scene.environmentIntensity = this.previous.intensity;
      this.renderer.toneMapping = this.previous.tone;
      this.previous = null;
    }
    if (this.key) { this.key.intensity = this.keyWas; this.key.position.set(4, 7, 9); }
    this.camera.remove(this.rig);
  }
}

import { readPlan } from './plan.js';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export async function loadModel(buffer) {
  if (buffer.byteLength < 28 || buffer.byteLength > 64 * 1024 * 1024)
    throw Error('Choose a GLB file up to 64 MiB.');
  const dv = new DataView(buffer);
  if (
    dv.getUint32(0, true) !== 0x46546c67 ||
    dv.getUint32(4, true) !== 2 ||
    dv.getUint32(8, true) !== buffer.byteLength
  )
    throw Error('Use a single binary glTF 2.0 file (.glb).');
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, dv.getUint32(12, true))));
  if (
    doc.buffers?.length !== 1 ||
    doc.buffers[0].uri != null ||
    doc.images?.some((im) => im.uri != null || im.bufferView == null)
  )
    throw Error('Embed all textures and data in the GLB file.');
  if (
    doc.extensionsRequired?.some((e) => ['KHR_draco_mesh_compression', 'KHR_texture_basisu'].includes(e))
  )
    throw Error('Export without Draco or KTX2 compression.');
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:')) throw Error('External files are not supported.');
    return url;
  });
  const { scene } = await new GLTFLoader(manager)
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(buffer, '');
  scene.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(scene);
  if (bounds.isEmpty() || !Number.isFinite(bounds.max.x) || bounds.max.distanceTo(bounds.min) > 100000)
    throw Error('Check the scale and geometry of your model.');
  return { scene, bounds, plan: readPlan(doc) };
}
export function disposeGroup(group) {
  const used = new Set();
  const free = (o) => {
    if (o?.dispose && !used.has(o)) {
      used.add(o);
      o.dispose();
    }
  };
  group?.traverse((m) => {
    free(m.geometry);
    for (const mat of [m.material].flat().filter(Boolean)) {
      Object.values(mat)
        .filter((x) => x?.isTexture)
        .forEach(free);
      free(mat);
    }
  });
}
export class Stage {
  constructor(canvas, update) {
    this.canvas = canvas;
    this.update = update;
    const r = (this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
    this.scene = new T.Scene();
    const key = new T.DirectionalLight(0xfff0db, 2.1);
    key.position.set(6, 13, 4);
    const fill = new T.DirectionalLight(0xe0eeff, 1.2);
    fill.position.set(-5, 5, -4);
    this.scene.add(key, fill, new T.HemisphereLight(0xffffff, 0xc0cddb, 1.85));
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.maxPolarAngle = Math.PI * 0.493;
    this.controls.minZoom = 0.12;
    this.controls.maxZoom = 80;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('change', () => this.draw());
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.ray = new T.Raycaster();
  }
  set(model) {
    if (this.model) {
      this.scene.remove(this.model.scene);
      disposeGroup(this.model.scene);
    }
    this.model = model;
    this.scene.add(model.scene);
    this.flat = false;
    this.view = [1, 1];
    this.resize();
    this.fit();
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    this.projection();
  }
  projection() {
    if (!this.model || !this.w) return;
    const { camera: c, w, h } = this,
      aspect = w / h;
    const span = 1.12 * Math.max(this.view[1], this.view[0] / aspect, 0.1);
    c.top = span / 2;
    c.bottom = -c.top;
    c.right = c.top * aspect;
    c.left = -c.right;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.draw();
  }
  fit(poly) {
    const b = this.model.bounds,
      s = b.getSize(new T.Vector3()),
      t = b.getCenter(new T.Vector3());
    let x = s.x,
      z = s.z;
    if (poly) {
      const xs = poly.map((p) => p[0]),
        zs = poly.map((p) => p[1]);
      x = Math.max(1, Math.max(...xs) - Math.min(...xs)) * 1.55;
      z = Math.max(1, Math.max(...zs) - Math.min(...zs)) * 1.55;
      t.x = (Math.min(...xs) + Math.max(...xs)) / 2;
      t.z = (Math.min(...zs) + Math.max(...zs)) / 2;
    }
    t.y = this.level ? this.level.y + this.level.cut * 0.35 : t.y;
    const d = Math.max(2, s.length() * 2);
    this.camera.far = d * 4;
    this.camera.zoom = 1;
    this.view = this.flat
      ? [x, z]
      : [x * 0.91 + z * 0.44, (z * 0.91 + x * 0.44) * 0.81 + (this.level?.cut || s.y) * 0.57];
    this.controls.target.copy(t);
    this.camera.position
      .copy(t)
      .add(
        new T.Vector3(...(this.flat ? [0, 1, 0.00001] : [0.48, 1.54, 1])).normalize().multiplyScalar(d),
      );
    this.controls.enableRotate = !this.flat && !this.lockRotation;
    this.controls.mouseButtons.LEFT = this.flat ? T.MOUSE.PAN : T.MOUSE.ROTATE;
    this.controls.touches.ONE = this.flat ? T.TOUCH.PAN : T.TOUCH.ROTATE;
    this.controls.update();
    this.projection();
  }
  slice(level) {
    this.level = level;
    this.renderer.clippingPlanes = level
      ? [
          new T.Plane(new T.Vector3(0, -1, 0), level.y + level.cut),
          new T.Plane(new T.Vector3(0, 1, 0), 0.18 - level.y),
        ]
      : [];
    this.draw();
  }
  zoom(factor) {
    const c = this.camera;
    c.zoom = Math.min(80, Math.max(0.12, c.zoom * factor));
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.draw();
  }
  point(e, height) {
    const b = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(
      { x: ((e.clientX - b.left) / b.width) * 2 - 1, y: 1 - ((e.clientY - b.top) / b.height) * 2 },
      this.camera,
    );
    const v = this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -height), new T.Vector3());
    return v && [+v.x.toFixed(4), +v.z.toFixed(4)];
  }
  project([x, z], y) {
    const p = new T.Vector3(x, y, z).project(this.camera);
    return [((1 + p.x) * this.w) / 2, ((1 - p.y) * this.h) / 2];
  }
  draw() {
    if (this.frame || !this.model) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.renderer.render(this.scene, this.camera);
      this.update();
    });
  }
  dispose() {
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.controls.dispose();
    disposeGroup(this.model?.scene);
    this.renderer.dispose();
  }
}

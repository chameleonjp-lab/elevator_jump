import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createSubject } from "../../src/render/subject";
import { fitRiderPoses } from "../../src/render/rider-contact";
import { placeCabinCamera } from "../../src/render/scene";

// Give each hand its own color. Compare the pixels visible with all riders
// and sleeves in place against the same hands drawn alone from the game camera.
export async function measureRailVisibility() {
  const loader = new GLTFLoader();
  const [full, low, cabin] = await Promise.all(
    ["subject", "subject-low", "cabin"].map((name) =>
      loader.loadAsync(import.meta.env.BASE_URL + "models/" + name + ".glb"),
    ),
  );
  const palette = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0xff00ff, 0x00ffff];
  const canvas = document.createElement("canvas");
  const renderer = new T.WebGLRenderer({ canvas, antialias: false });
  const camera = new T.PerspectiveCamera(39, 1, 0.025, 100);
  const results = [];
  for (const quality of ["standard", "low"]) {
    const scene = new T.Scene();
    const obstacles = cabin.scene.clone();
    const dark = new T.MeshBasicMaterial({ color: 0 });
    obstacles.traverse((m) => {
      if (m instanceof T.Mesh) m.material = dark;
    });
    scene.add(obstacles);
    const riders = [0, 1, 2].map((i) =>
      createSubject(
        i === 0 && quality === "standard" ? full.scene : low.scene,
        i,
      ),
    );
    const bodies: T.Mesh[] = [],
      materials: T.Material[] = [],
      geometries: T.BufferGeometry[] = [];
    riders.forEach(({ root }, index) => {
      scene.add(root);
      root.traverse((mesh) => {
        if (!(mesh instanceof T.SkinnedMesh)) return;
        const hands = (mesh.material as T.Material).name === "Hands";
        const mat = new T.MeshBasicMaterial({
          color: hands ? 0xffffff : 0x000000,
          vertexColors: hands,
        });
        materials.push(mat);
        mesh.material = mat;
        if (!hands) {
          bodies.push(mesh);
          return;
        }
        mesh.geometry = mesh.geometry.clone();
        geometries.push(mesh.geometry);
        const joints = mesh.geometry.getAttribute("skinIndex"),
          colors: number[] = [];
        for (let v = 0; v < joints.count; v++) {
          const side = mesh.skeleton.bones[joints.getX(v)].name.endsWith("_l")
            ? 0
            : 1;
          const code = palette[index * 2 + side];
          colors.push(
            (code >> 16) / 255,
            ((code >> 8) & 255) / 255,
            (code & 255) / 255,
          );
        }
        mesh.geometry.setAttribute(
          "color",
          new T.Float32BufferAttribute(colors, 3),
        );
      });
    });
    const counts = (width: number, height: number) => {
      renderer.render(scene, camera);
      const gl = renderer.getContext(),
        pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const count = Array(6).fill(0) as number[];
      for (let i = 0; i < pixels.length; i += 4) {
        const j = palette.indexOf(
          pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2],
        );
        if (j >= 0) count[j]++;
      }
      return count;
    };
    for (const [width, height] of [
      [402, 700],
      [700, 402],
      [320, 568],
    ])
      for (const count of [1, 2, 3]) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        placeCabinCamera(camera, 0, 1, count);
        camera.updateProjectionMatrix();
        for (const t of [15, 80, 184]) {
          riders.forEach((r, i) => {
            r.root.visible = i < count;
            r.draw(
              {
                x: [0, -0.76, 0.76][i],
                y: 0,
                z: -0.42,
                tilt: 0,
                heightM: [1.75, 1.57, 1.88][i],
                pose: t === 15 ? "stand" : t === 80 ? "crouch" : "brace",
                knee: t === 80 ? 0.45 : 0.08,
                injury:
                  t === 80
                    ? Array.from({ length: 18 }, (_, j) => (j === 13 ? 40 : 0))
                    : [],
                grippingRail: true,
                load: i === 0 ? 1 : 0,
              },
              0,
              t,
              count,
            );
          });
          fitRiderPoses(
            riders
              .slice(0, count)
              .map((r) => ({ hull: r.hull, gripping: true })),
          );
          obstacles.visible = true;
          bodies.forEach((m) => (m.visible = true));
          const seen = counts(width, height).slice(0, count * 2);
          obstacles.visible = false;
          bodies.forEach((m) => (m.visible = false));
          const alone = counts(width, height).slice(0, count * 2);
          results.push({ quality, width, height, count, t, seen, alone });
        }
      }
    dark.dispose();
    riders.forEach((r) => r.dispose());
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  }
  renderer.dispose();
  return results;
}

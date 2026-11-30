import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createSubject } from "../../src/render/subject";

/** Read deformed surface positions. These are visual checks, separate from physics. */
export async function measureContact() {
  const samples = [];
  for (const quality of ["subject", "subject-low"]) {
    const asset = await new GLTFLoader().loadAsync(
      import.meta.env.BASE_URL + "models/" + quality + ".glb",
    );
    const subject = createSubject(asset.scene, 0);
    for (const heightM of [1.57, 1.75, 1.88])
      for (const pose of ["stand", "brace"]) {
        subject.draw(
          {
            x: 0,
            y: 0,
            z: -0.42,
            pose,
            heightM,
            tilt: 0,
            knee: 0.08,
            hip: 0,
            arm: pose === "brace" ? 0.85 : 0.16,
          },
          0,
          30,
        );
        subject.root.updateMatrixWorld(true);
        let low = Infinity,
          high = -Infinity,
          closest = Infinity,
          inside = 0,
          depth = 0,
          handVertices = 0;
        const pt = new T.Vector3();
        subject.root.traverse((mesh) => {
          if (!(mesh instanceof T.SkinnedMesh)) return;
          const name = (mesh.material as T.Material).name;
          for (
            let i = 0;
            i < mesh.geometry.getAttribute("position").count;
            i++
          ) {
            mesh.getVertexPosition(i, pt);
            mesh.localToWorld(pt);
            low = Math.min(low, pt.y);
            high = Math.max(high, pt.y);
            if (name === "Hands" && pt.x > 0) {
              const d = Math.hypot(pt.y - 0.98, pt.z + 0.83) - 0.025;
              closest = Math.min(closest, Math.abs(d));
              depth = Math.max(depth, -d);
              if (d < 0) inside++;
              handVertices++;
            }
          }
        });
        samples.push({
          pose,
          quality,
          heightM,
          minY: low,
          maxY: high,
          roofClearance: 2.45 - high,
          handToRailSkin: closest,
          insideRailVertices: inside,
          maxRailDepth: depth,
          leftHandVertices: handVertices,
        });
      }
    subject.dispose();
  }
  return samples;
}

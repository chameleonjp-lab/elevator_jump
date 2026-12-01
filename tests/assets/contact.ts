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
    for (const [index, x, heightM] of [[0, 0, 1.75], [1, -0.76, 1.57], [2, 0.76, 1.88]]) {
      const subject = createSubject(asset.scene, index);
      for (const pose of ["stand", "brace"]) {
        subject.draw(
          {
            x,
            grippingRail: pose === "brace",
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
          index === 0 ? 1 : 3,
        );
        subject.root.updateMatrixWorld(true);
        let low = Infinity,
          high = -Infinity;
        const hands = [-1, 1].map((side) => ({
          side,
          gap: Infinity,
          depth: 0,
          vertices: 0,
        }));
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
            if (name === "Hands") {
              const hand = hands[Number(pt.x > x)];
              const beyondRail = Math.max(0, Math.abs(pt.x) - 1.04);
              const d =
                Math.hypot(beyondRail, pt.y - 0.98, pt.z + 0.83) - 0.025;
              hand.gap = Math.min(hand.gap, Math.abs(d));
              hand.depth = Math.max(hand.depth, -d);
              hand.vertices++;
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
          x,
          hands,
        });
      }
      subject.dispose();
    }
  }
  return samples;
}

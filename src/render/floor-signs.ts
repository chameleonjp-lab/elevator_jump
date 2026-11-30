import * as T from "three";
import { height } from "../physics/clock";

// Three reusable plaques cover the camera's shaft section at any altitude.
// Each is placed at its absolute building height, independent of cabin motion.
export function createFloorSigns() {
  const group = new T.Group();
  const walls = new T.InstancedMesh(
    new T.BoxGeometry(3.26, 29.99, 0.14),
    new T.MeshStandardMaterial({ color: 0x39464a, roughness: 0.95 }),
    6,
  );
  group.add(walls);
  const matrix = new T.Matrix4();
  walls.frustumCulled = false;
  const plaques = Array.from({ length: 3 }, () => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 112;
    const ctx = canvas.getContext("2d")!,
      texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    const sign = new T.Mesh(
      new T.PlaneGeometry(1.12, 0.49),
      new T.MeshBasicMaterial({ map: texture }),
    );
    const side = sign.clone();
    side.rotation.y = Math.PI / 2;
    group.add(sign, side);
    return { ctx, texture, sign, side, last: -1 };
  });
  return {
    group,
    update(absoluteY: number, cabinY: number, visible: boolean) {
      group.visible = visible;
      if (!visible) return;
      const nearest = Math.max(1, Math.round((absoluteY / 3 + 1) / 10));
      plaques.forEach(({ ctx, texture, sign, side, last }, index) => {
        const decade = nearest + index - 1,
          floor = decade * 10;
        const y = height(floor) + 1.25 - cabinY;
        walls.setMatrixAt(index, matrix.makeTranslation(0, y, -1.72));
        walls.setMatrixAt(
          index + 3,
          matrix.makeRotationY(Math.PI / 2).setPosition(-1.71, y, -0.13),
        );
        sign.visible = side.visible = floor >= 10;
        side.position.set(-1.63, y, 0.04);
        sign.position.set(-1.0, y, -1.64);
        if (!sign.visible || floor === last) return;
        ctx.fillStyle = "#172328";
        ctx.fillRect(0, 0, 256, 112);
        ctx.strokeStyle = "#e6bb69";
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, 248, 104);
        ctx.fillStyle = "#fff3ce";
        ctx.font = "bold 69px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(floor + " F", 128, 80, 228);
        texture.needsUpdate = true;
        plaques[index].last = floor;
      });
      walls.instanceMatrix.needsUpdate = true;
    },
  };
}

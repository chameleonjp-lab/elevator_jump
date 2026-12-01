import { expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { placeHomeCamera } from "../../src/render/scene";

const views = [
  { name: "short portrait phone", width: 402, height: 700, area: { left: 20, top: 72, right: 382, bottom: 310 } },
  { name: "portrait phone", width: 402, height: 874, area: { left: 20, top: 72, right: 382, bottom: 468 } },
  { name: "landscape phone", width: 700, height: 402, area: { left: 18, top: 59, right: 338, bottom: 390 } },
  { name: "portrait tablet", width: 820, height: 1180, area: { left: 22, top: 78, right: 798, bottom: 645 } },
  { name: "desktop", width: 1366, height: 768, area: { left: 20, top: 76, right: 719, bottom: 756 } },
];

it.each(views)("keeps the full choreography clear of controls on $name", ({ width, height, area }) => {
  const camera = new PerspectiveCamera(39, width / height, .025, 100);
  placeHomeCamera(camera, width, height, area);
  // Both distributed skins were sampled through all four dance phrases. These
  // corners enclose the measured hands, head, clothes and soles with a margin.
  for (const x of [-1.07, 1.07]) for (const y of [-.03, 1.78]) for (const z of [-.66, .33]) {
    const point = new Vector3(x, y, z).project(camera);
    const px = (1 + point.x) * width / 2, py = (1 - point.y) * height / 2;
    expect(px).toBeGreaterThanOrEqual(area.left);
    expect(px).toBeLessThanOrEqual(area.right);
    expect(py).toBeGreaterThanOrEqual(area.top);
    expect(py).toBeLessThanOrEqual(area.bottom);
  }
});

it("does not accumulate camera movement when the same home layout is redrawn", () => {
  const { width, height, area } = views[0];
  const camera = new PerspectiveCamera();
  placeHomeCamera(camera, width, height, area);
  const position = camera.position.clone(), projection = camera.projectionMatrix.clone();
  for (let frame = 0; frame < 24; frame++) placeHomeCamera(camera, width, height, area);
  expect(camera.position.distanceTo(position)).toBeLessThan(1e-10);
  expect(camera.projectionMatrix.elements).toEqual(projection.elements);
});

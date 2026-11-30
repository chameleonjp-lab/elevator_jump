import { it, expect, vi } from "vitest";
import { createFloorSigns } from "../../src/render/floor-signs";
import { height } from "../../src/physics/clock";
it("places one sign on each of two walls for every tenth floor and reuses the same panels on descent", () => {
  const labels: string[] = [];
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: () => ({
        fillRect() {},
        strokeRect() {},
        fillText(text: string) {
          labels.push(text);
        },
      }),
    }),
  });
  try {
    const { group, update } = createFloorSigns();
    const children = [...group.children];
    for (const floor of [10, 20, 30, 100, 300, 750, 120, 20, 10]) {
      const cabinY = height(floor) - 55;
      update(height(floor) + 1.25, cabinY, true);
      const atHeight = group.children.filter(
        (o) => o.visible && Math.abs(o.position.y - 56.25) < 0.00001,
      );
      expect(atHeight).toHaveLength(2);
      expect(atHeight[0].position.x).not.toBe(atHeight[1].position.x);
      expect(labels).toContain(floor + " F");
    }
    expect(group.children.every((c, i) => c === children[i])).toBe(true);
    update(0, 0, false);
    expect(group.visible).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

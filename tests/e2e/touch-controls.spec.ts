import { expect, test } from "@playwright/test";

test("rapid touches adjust kg but cannot turn one jump into a skip", async ({
  page,
  browserName,
}) => {
  await page.goto("./");
  await page.locator("#name").fill("タッチ");
  await expect(page.locator("#name")).toHaveValue("タッチ");
  await page.locator("#name").fill("");
  await page.locator("#start").tap();
  const add = page.locator('[data-delta="10"]');
  await page.locator("#force").fill("1000");
  for (let i = 0; i < 3; i++) await add.tap();
  await expect(page.locator("#force")).toHaveValue("1030");
  const time = new Date("2030-01-01T00:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(+time + 60000));
  await page.locator("#drop").tap();
  await page.clock.runFor(16);
  await page.clock.fastForward(1100);
  await expect(page.locator("#jump")).toBeEnabled();
  // Use the same screen coordinates as a finger that taps again on the
  // replacement button. Freeze the fall so a natural landing cannot mask it.
  const box = (await page.locator("#jump").boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  // Some browsers deliver a simultaneous two-finger press as two events.
  if (browserName === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [
        { x, y, id: 1 },
        { x: x + 15, y, id: 2 },
      ],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
  } else {
    const target = page.locator("#jump");
    for (const type of ["pointerdown", "pointerup"])
      for (const id of [1, 2])
        await target.dispatchEvent(type, {
          pointerType: "touch",
          pointerId: id,
          isPrimary: id === 1,
          button: 0,
          clientX: x + 15 * (id - 1),
          clientY: y,
        });
  }
  await page.clock.fastForward(370);
  await expect(page.locator("#jump")).toBeEnabled();
  for (let i = 0; i < 3; i++) await page.touchscreen.tap(x, y);
  await expect(page.locator("#skip")).toBeEnabled();
  await expect(page.locator("#speech")).toHaveText("そりゃっ！");
  await page.clock.fastForward(370);
  await page.locator("#skip").tap();
  // A deliberate second action can fast-forward the attempt.
  for (let i = 0; i < 12 && !(await page.locator("#watch").isVisible()); i++)
    await page.clock.fastForward(200);
  await expect(page.locator("#watch")).toBeVisible();
});

test("blocks edge, pinch, long press and second-finger activations on the page and in a dialog", async ({
  page,
  browserName,
}) => {
  await page.goto("./");
  const settings = page.locator("#settings");
  await expect(settings).toBeVisible();
  const outcome = await settings.evaluate((button) => {
    function touch(kind: string, points: number[][], changed = points) {
      const e = new Event(kind, { bubbles: true, cancelable: true });
      const asTouches = (coords: number[][]) =>
        coords.map(([clientX, clientY]) => ({ clientX, clientY }));
      Object.assign(e, {
        touches: asTouches(points),
        changedTouches: asTouches(changed),
      });
      return !button.dispatchEvent(e);
    }
    const center = [[140, 220]];
    const edges = [
      [1, 160],
      [innerWidth - 1, 160],
      [140, 1],
      [140, innerHeight - 1],
    ].map((pt) => {
      const start = touch("touchstart", [pt]),
        move = touch("touchmove", center),
        end = touch("touchend", [], [pt]);
      return start && move && end;
    });
    const single = touch("touchstart", center);
    const two = touch("touchstart", [...center, [155, 220]], [[155, 220]]);
    const untilLast = [
      touch("touchend", center, [[155, 220]]),
      touch("touchmove", center),
      touch("touchend", [], center),
    ];
    const fresh = touch("touchstart", center);
    touch("touchend", [], center);
    const prevented = [
      "gesturestart",
      "gesturechange",
      "gestureend",
      "contextmenu",
      "selectstart",
      "dragstart",
      "dblclick",
    ].map(
      (kind) =>
        !button.dispatchEvent(
          new Event(kind, { bubbles: true, cancelable: true }),
        ),
    );
    return { edges, single, two, untilLast, fresh, prevented };
  });
  expect(outcome).toEqual({
    edges: [true, true, true, true],
    single: false,
    two: true,
    untilLast: [true, true, true],
    fresh: false,
    prevented: Array(7).fill(true),
  });

  const box = (await settings.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (browserName === "chromium") {
    const session = await page.context().newCDPSession(page);
    const first = { x: 150, y: 80, id: 1 },
      second = { ...point, id: 2 };
    for (const touchPoints of [[first], [first, second]])
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints,
      });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.locator("dialog")).not.toBeVisible();
    await session.detach();
  }
  const pointer = {
    pointerType: "touch",
    pointerId: 41,
    isPrimary: true,
    button: 0,
    clientX: point.x,
    clientY: point.y,
  };
  await page.clock.install();
  await page.clock.fastForward(400);
  await settings.dispatchEvent("pointerdown", pointer);
  await page.clock.fastForward(650);
  await settings.dispatchEvent("pointerup", pointer);
  await settings.dispatchEvent("click", { detail: 1 });
  await expect(page.locator("dialog")).not.toBeVisible();
  await page.clock.fastForward(400);
  await settings.tap();
  await expect(page.locator("dialog")).toBeVisible();
  const blocked = await page
    .locator("#dismiss")
    .evaluate(
      (el) =>
        !el.dispatchEvent(
          new Event("contextmenu", { bubbles: true, cancelable: true }),
        ),
    );
  expect(blocked).toBe(true);
  await page.locator("#dismiss").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("dialog")).not.toBeVisible();
});

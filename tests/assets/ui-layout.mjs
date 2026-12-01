import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { preview } from "vite";
const langs = [
  "ja",
  "en",
  "de",
  "fr",
  "es",
  "pt-BR",
  "it",
  "ru",
  "tr",
  "vi",
  "th",
  "id",
  "ko",
  "zh-Hans",
  "zh-Hant",
];
const out = [],
  fail = [];
(async () => {
  const ext = fs.mkdtempSync(path.join(os.tmpdir(), "lift-zoom-"));
  fs.writeFileSync(
    path.join(ext, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Zoom check",
      version: "1.0",
      permissions: ["tabs"],
      host_permissions: ["http://127.0.0.1/*"],
      background: { service_worker: "zoom.js" },
    }),
  );
  fs.writeFileSync(
    path.join(ext, "zoom.js"),
    "chrome.runtime.onInstalled.addListener(()=>{});",
  );
  const server = await preview({
    preview: { host: "127.0.0.1", port: 4173, strictPort: true },
  });
  let c;
  try {
    c = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      viewport: null,
      ignoreDefaultArgs: ["--disable-extensions"],
      args: [
        "--disable-extensions-except=" + ext,
        "--load-extension=" + ext,
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--window-size=1366,900",
      ],
    });
    const p = c.pages()[0] || (await c.newPage());
    const worker =
      c.serviceWorkers()[0] ||
      (await c.waitForEvent("serviceworker", { timeout: 12000 }));
    const cdp = await c.newCDPSession(p);
    await p.clock.install({ time: new Date("2030-01-01") });
    await p.goto("http://127.0.0.1:4173");
    await p.evaluate(() =>
      localStorage.setItem(
        "elevator-jump:1:settings",
        JSON.stringify({
          quality: "low",
          tutorial: false,
          sound: false,
          lang: "ja",
        }),
      ),
    );
    await p.reload();
    const check = async (label, lang, page = p) => {
      const row = await page.evaluate(() => {
        const doc = document.documentElement;
        const bad = [];
        if (doc.scrollWidth > innerWidth + 1)
          bad.push("horizontal page scroll");
        const scope = document.querySelector("dialog[open]") ?? document;
        for (const el of scope.querySelectorAll(
          "button:not([hidden]),.note,h1,h2,.advice,small",
        )) {
          if (!el.getClientRects().length || !el.offsetWidth) continue;
          const r = el.getBoundingClientRect();
          if (
            r.left < -1 ||
            r.right > innerWidth + 1 ||
            el.scrollWidth > el.clientWidth + 2
          )
            bad.push(el.id || el.textContent.trim().slice(0, 30));
          if (el.id === "advance") {
            const range = document.createRange();
            range.selectNodeContents(el);
            if (range.getClientRects().length > 1)
              bad.push("primary line break");
          }
        }
        return {
          w: innerWidth,
          h: innerHeight,
          dpr: devicePixelRatio,
          screen: document.querySelector("#app").dataset.screen,
          bad,
        };
      });
      out.push({ label, lang, ...row });
      if (row.bad.length) fail.push(out.at(-1));
    };
    const win = (await cdp.send("Browser.getWindowForTarget")).windowId;
    const zoom = async (v) => {
      const z = await worker.evaluate(async (v) => {
        const [tab] = await chrome.tabs.query({
          active: true,
          lastFocusedWindow: true,
        });
        await chrome.tabs.setZoom(tab.id, v);
        return chrome.tabs.getZoom(tab.id);
      }, v);
      if (Math.abs(z - v) > 0.001) throw Error("native zoom mismatch: " + z);
    };
    let frozen = false;
    const matrix = async () => {
      for (const [w, h] of [
        [1280, 720],
        [1366, 768],
        [1440, 900],
        [1920, 1080],
        [2560, 1440],
        [2520, 1080],
      ]) {
        await zoom(1);
        const frame = await p.evaluate(() => ({
          x: outerWidth - innerWidth,
          y: outerHeight - innerHeight,
        }));
        await cdp.send("Browser.setWindowBounds", {
          windowId: win,
          bounds: { width: w + frame.x, height: h + frame.y },
        });
        for (const z of [1, 1.25, 1.5]) {
          await zoom(z);
          if (frozen) await p.clock.runFor(32);
          await p.waitForTimeout(100);
          await check(w + "x" + h + "@" + z, "ja");
        }
      }
    };
    await matrix();
    await zoom(1);
    await p.locator("[data-mode=normal]").click();
    await p.locator("#drop").waitFor();
    await matrix();
    await zoom(1);
    await p.clock.pauseAt(new Date("2030-01-01T00:10Z"));
    frozen = true;
    const press = (id) => p.locator(id).evaluate((el) => el.click());
    await press("#drop");
    await p.clock.runFor(32);
    await p.clock.runFor(1100);
    await p.clock.runFor(16);
    await matrix();
    await zoom(1);
    if (!(await p.locator("#skip").isVisible())) await press("#jump");
    await p.locator("#skip").waitFor({ state: "visible", timeout: 3000 });
    await press("#skip");
    for (let n = 0; n < 160 && !(await p.locator("#advance").count()); n++)
      await p.clock.fastForward(32);
    await p.locator("#advance").waitFor();
    await matrix();
    await zoom(1);
    await press("#watch");
    await matrix();
    await zoom(1);
    await press("#back");
    await press("#retire");
    await press("#doRetire");
    await matrix();
    await zoom(1);
    await p.close();
    for (const lang of langs) {
      const q = await c.newPage();
      await q.setViewportSize({ width: 390, height: 844 });
      await q.goto("http://127.0.0.1:4173");
      await q.evaluate(
        (lang) =>
          localStorage.setItem(
            "elevator-jump:1:settings",
            JSON.stringify({
              quality: "low",
              tutorial: false,
              sound: false,
              lang,
            }),
          ),
        lang,
      );
      await q.clock.install({ time: new Date("2030-01-01") });
      await q.reload();
      await q.locator("[data-mode=normal]").waitFor();
      const mobileCheck = (part) => check("390x844 · " + part, lang, q);
      await mobileCheck("home");
      await q.locator("#settings").click();
      await mobileCheck("settings");
      await q.locator("#dismiss").click();
      await q.locator("#guide").click();
      await mobileCheck("rules");
      await q.locator("#dismiss").click();
      await q.locator("[data-mode=normal]").click();
      await q.locator("#drop").waitFor();
      await mobileCheck("prepare");
      await q.clock.pauseAt(new Date("2030-01-01T00:10Z"));
      const click = (id) => q.locator(id).evaluate((el) => el.click());
      await click("#drop");
      await q.clock.runFor(32);
      await q.clock.fastForward(1100);
      await q.clock.runFor(16);
      await mobileCheck("live");
      await click("#jump");
      await click("#skip");
      for (let n = 0; n < 160 && !(await q.locator("#advance").count()); n++)
        await q.clock.fastForward(32);
      await q.locator("#advance").waitFor();
      await mobileCheck("attempt");
      await click("#watch");
      await mobileCheck("replay");
      await click("#back");
      await click("#retire");
      await click("#doRetire");
      await mobileCheck("summary");
      await q.close();
    }
  } catch (error) {
    const last = c?.pages().at(-1);
    if (last)
      console.error(
        await last
          .locator("body")
          .innerText({ timeout: 1000 })
          .catch(() => ""),
      );
    console.error("Last measured screen:", out.at(-1));
    throw error;
  } finally {
    fs.mkdirSync("test-results", { recursive: true });
    fs.writeFileSync(
      "test-results/desktop-locales.json",
      JSON.stringify({ out, fail }, null, 2),
    );
    await c?.close();
    await server.close();
  }
  console.log("Layout observations:", out.length, JSON.stringify(fail));
  if (fail.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

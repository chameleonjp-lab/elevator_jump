import { expect, type Page } from "@playwright/test";

export async function openPost(page: Page, blocked = false) {
  const publicUrl = await page.evaluate(
    () =>
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ??
      "https://chameleonjp-lab.github.io/elevator_jump/",
  );
  const state = await page.locator("#app").getAttribute("data-screen");
  const result = state === "attempt" || state === "summary";
  const gameUrl = page.url();
  const intent = "https://x.com/intent/tweet";
  const button = page.getByRole("button", { name: "Xにシェア", exact: true });
  await page.context().route(intent + "**", route =>
    route.fulfill({ contentType: "text/plain", body: "Composer test" }),
  );
  if (result) {
    await expect(button).toHaveAttribute("data-image-share-state", "ready");
    await page.evaluate(() => {
      Object.defineProperty(navigator,"canShare",{ value:()=>false, configurable:true });
    });
    const image = page.waitForEvent("download");
    const panel=page.locator(".result-image-dialog");
    let text: string;
    if (blocked) {
      const original = await page.evaluateHandle(()=>window.open);
      try {
        await page.evaluate(()=>{window.open=()=>null});
        await button.click();
        await expect(panel).toBeVisible();
        const manual = panel.getByRole("link",{name:"Xの投稿画面を開く"});
        await expect(manual).toHaveAttribute("target","_blank");
        const link=await manual.getAttribute("href");
        expect(link).toMatch(/^https:\/\/x\.com\/intent\/tweet\?/);
        text=new URL(link!).searchParams.get("text")!;
      } finally {
        await original.evaluate(fn=>{window.open=fn});
        await original.dispose();
      }
    } else {
      const popup=page.waitForEvent("popup");
      await button.click();
      const composer=await popup;
      await composer.waitForURL(intent + "**");
      text=new URL(composer.url()).searchParams.get("text")!;
      expect(await composer.evaluate(()=>window.opener)).toBeNull();
      await composer.close();
      await page.bringToFront();
    }
    expect((await image).suggestedFilename()).toBe("elevator-jump-result.png");
    await expect(panel.getByRole("link",{name:"画像を保存"})).toBeVisible();
    await panel.getByRole("button").click();
    await expect(page.locator("#app")).toHaveAttribute("data-screen", state!);
    expect(page.url()).toBe(gameUrl);
    expect(text).toContain("#エレベータージャンプ");
    expect(text.split("\n").at(-1)).toBe(publicUrl);
    return text;
  }
  // Keep the home action's existing link-only behavior and negative control.
  await page.addStyleTag({
    content: 'a[href*="x.com/intent/"] { display: none !important }',
  });
  if (blocked) await page.evaluate(()=>{window.open=()=>null});
  const target = blocked ? Promise.resolve(page) : page.waitForEvent("popup");
  await button.click();
  const composer = await target;
  await composer.waitForURL(intent + "**");
  const text = new URL(composer.url()).searchParams.get("text")!;
  expect(text).toContain("#エレベータージャンプ");
  expect(text.split("\n").at(-1)).toBe(publicUrl);
  if (!blocked) {
    expect(await composer.evaluate(() => window.opener)).toBeNull();
    await composer.close();
    await page.bringToFront();
    expect(page.url()).toBe(gameUrl);
  }
  return text;
}

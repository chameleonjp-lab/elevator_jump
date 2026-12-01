import { expect, type Page } from "@playwright/test";

export async function openPost(page: Page, blocked = false) {
  const publicUrl = await page.evaluate(
    () =>
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ??
      "https://chameleonjp-lab.github.io/elevator_jump/",
  );
  await page.addStyleTag({
    content: 'a[href*="x.com/intent/"] { display: none !important }',
  });
  const intent = "https://x.com/intent/tweet";
  await page
    .context()
    .route(intent + "**", (route) =>
      route.fulfill({ contentType: "text/plain", body: "Composer test" }),
    );
  if (blocked)
    await page.evaluate(() => {
      window.open = () => null;
    });
  const gameUrl = page.url();
  const target = blocked ? Promise.resolve(page) : page.waitForEvent("popup");
  await page.getByRole("button", { name: "Xにシェア", exact: true }).click();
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

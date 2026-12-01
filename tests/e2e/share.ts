import { expect, type Page } from "@playwright/test";

function publishedGameUrl(page: Page) {
  return page.evaluate(
    () =>
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ??
      "https://chameleonjp-lab.github.io/elevator_jump/",
  );
}

// Reproduce a browser rule that hides social links and intercept the resulting
// top-level navigation. A 204 leaves the current attempt available to the test.
export async function openPost(page: Page, leaveGame = false) {
  const publicUrl = await publishedGameUrl(page);
  const intent = "https://x.com/intent/tweet";
  await page.addStyleTag({ content: 'a[href*="x.com/intent/"] { display: none !important }' });
  await page.route(intent + "**", route => leaveGame
    ? route.fulfill({ contentType: "text/plain", body: "Composer test" })
    : route.fulfill({ status: 204 }), { times: 1 });
  const control = page.getByRole("button", { name: "Xでシェア", exact: true });
  await expect(control).toBeVisible();
  const request = page.waitForRequest(req => req.isNavigationRequest() &&
    req.frame() === page.mainFrame() && req.url().startsWith(intent + "?"));
  await control.click();
  const destination = (await request).url();
  if (leaveGame) await expect(page).toHaveURL(destination);
  const text = new URL(destination).searchParams.get("text")!;
  expect(text).toContain("#エレベータージャンプ");
  expect(text.split("\n").at(-1)).toBe(publicUrl);
  return text;
}

import { expect, type Page } from "@playwright/test";

// Deliver a keyboard-equivalent click on the first enabled frame. A CI runner
// round trip or Playwright's stability wait can outlast a real six-floor fall.
export async function jumpAtRelease(page: Page) {
  await expect(page.locator("#drop")).toBeEnabled();
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        document.querySelector<HTMLButtonElement>("#drop")!.click();
        const jump = document.querySelector<HTMLButtonElement>("#jump");
        if (!jump) {
          reject(Error("Live jump control missing"));
          return;
        }
        const timeout = window.setTimeout(() => {
          observer.disconnect();
          reject(Error("Jump never enabled"));
        }, 15000);
        const press = () => {
          if (jump.disabled || jump.hidden) return;
          observer.disconnect();
          clearTimeout(timeout);
          jump.click();
          resolve();
        };
        const observer = new MutationObserver(press);
        observer.observe(jump, {
          attributes: true,
          attributeFilter: ["disabled", "hidden"],
        });
        press();
      }),
  );
  await expect(page.locator("#phase")).toHaveText("衝突を追跡中");
}

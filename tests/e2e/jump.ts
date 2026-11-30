import { expect, type Page } from "@playwright/test";

// Press on the first frame that actually presents the enabled jump control.
// Keeping this in the browser lets a six-floor fall run at its normal speed.
export async function jumpAtRelease(page: Page) {
  const drop = page.locator("#drop");
  await expect(drop).toBeEnabled();
  await drop.evaluate(
    (button: HTMLButtonElement) =>
      new Promise<void>((resolve, reject) => {
        const ui = document.querySelector("#ui")!;
        const press = () => {
          const jump = ui.querySelector<HTMLButtonElement>(
            "#jump:not([disabled]):not([hidden])",
          );
          if (!jump) return;
          observer.disconnect();
          clearTimeout(timeout);
          jump.click();
          resolve();
        };
        const observer = new MutationObserver(press);
        const timeout = window.setTimeout(() => {
          observer.disconnect();
          reject(Error("The fall never presented an enabled jump button"));
        }, 15000);
        observer.observe(ui, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["disabled", "hidden"],
        });
        button.click();
        press();
      }),
  );
  await expect(page.locator("#phase")).toHaveText("衝突を追跡中");
}

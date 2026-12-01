import { expect, type Page } from "@playwright/test";

// Press on the first frame that actually presents the enabled jump control.
// Keeping this in the browser lets a six-floor fall run at its normal speed.
export async function jumpAtReleaseAndSkip(page: Page) {
  const drop = page.locator("#drop");
  await expect(drop).toBeEnabled();
  const phase = await drop.evaluate(
    (button: HTMLButtonElement) =>
      new Promise<string | null>((resolve, reject) => {
        const ui = document.querySelector("#ui")!;
        const press = () => {
          const jump = ui.querySelector<HTMLButtonElement>(
            "#jump:not([disabled]):not([hidden])",
          );
          if (!jump) return;
          observer.disconnect();
          clearTimeout(timeout);
          jump.click();
          const phase = ui.querySelector("#phase")?.textContent ?? null;
          const skip = ui.querySelector<HTMLButtonElement>("#skip");
          if (!skip || skip.disabled || skip.hidden) {
            reject(Error("The skip action was unavailable after the jump"));
            return;
          }
          // A short flight can settle during the next automation round trip.
          skip.click();
          resolve(phase);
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
  expect(phase).toBe("衝突を追跡中");
}

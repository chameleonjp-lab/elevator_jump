import type { Page } from "@playwright/test";

export function publishedGameUrl(page: Page) {
  return page.evaluate(
    () =>
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ??
      "https://chameleonjp-lab.github.io/elevator_jump/",
  );
}

import { expect, type Page } from "@playwright/test";

export async function chooseCondition(page: Page, id: string, label: string) {
  await page.locator("#" + id).click();
  await page.getByRole("option", { name: label, exact: true }).click();
  await expect(page.getByRole("listbox")).toBeHidden();
}

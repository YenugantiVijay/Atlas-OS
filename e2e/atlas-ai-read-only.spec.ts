import { expect, test } from "./workspace-fixture";
test(
  "Atlas AI is read-only, fits mobile and keeps the deterministic demo off Gemini",
  async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let providerCalls = 0;
    await page.route("**/generativelanguage.googleapis.com/**", (route) => {
      providerCalls++;
      return route.abort();
    });
    await page.addInitScript(() =>
      localStorage.setItem("atlas_auth_mode_v2", "demo")
    );
    await page.goto("/#/ai");
    await expect(page.getByRole("heading", { name: "ATLAS AI Assistant" }))
      .toBeVisible();
    await expect(
      page.getByText("AI-generated—verify before acting. Read-only Phase 1."),
    ).toBeVisible();
    expect(
      await page.getByRole("button", { name: "Send", exact: true }).evaluate(
        (el) => el.getBoundingClientRect().bottom <= window.innerHeight,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("atlas-ai-welcome-mobile.png"),
    });
    await page.getByRole("button", { name: "Low-stock reorder suggestions" })
      .click();
    await expect(page.getByText(/active SKUs are at or below/)).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: /Log Suggestion|Approve Requisition|Post|Create invoice/,
      }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() =>
        document.documentElement.scrollWidth <= window.innerWidth
      ),
    ).toBe(true);
    expect(providerCalls).toBe(0);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.reload();
    await page.getByRole("button", { name: "Low-stock reorder suggestions" })
      .click();
    await expect(page.getByText(/active SKUs are at or below/)).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("atlas-ai-chat-desktop.png"),
    });
    await page.setViewportSize({ width: 390, height: 844 });
    const prompt = page.getByRole("textbox", { name: "Your question" });
    await prompt.focus();
    await prompt.fill("Explain an unsupported invoice");
    await page.getByRole("button", { name: "Send" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText(/I could not find records matching/))
      .toBeVisible();
  },
);

import { test, expect } from "@playwright/test";
for (const width of [390, 1440])
  test(
    "payroll review and confirmed payment fit " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      let status = "draft";
      let revision = 1;
      let created = false;
      await page.route("https://atlas-people-tests.invalid/**", async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const headers = { "access-control-allow-origin": "*" };
        if (request.method() === "OPTIONS") {
          return route.fulfill({
            status: 204,
            headers: {
              ...headers,
              "access-control-allow-methods": "POST, OPTIONS",
              "access-control-allow-headers":
                request.headers()["access-control-request-headers"] ?? "*",
            },
          });
        }
        if (!path.startsWith("/rest/v1/rpc/") || request.method() !== "POST") {
          return route.fulfill({ status: 403, headers, json: { message: "Unexpected fixture endpoint" } });
        }
        const name = path.split("/").pop();
        const body = request.postDataJSON();
        let data: unknown;
        if (name === "bank_records_read") data = { rows: [], count: 0, can_review: true };
        if (name === "payroll_read" && body.p_area === "staff")
          data = {
            rows: [
              {
                id: "staff-a",
                display_name: "Test employee",
                joining_on: "2025-01-01",
              },
            ],
            count: 1,
          };
        if (name === "payroll_read" && body.p_area === "runs")
          data = {
            rows: created
              ? [
                  {
                    id: "run-a",
                    staff_id: "staff-a",
                    display_name: "Test employee",
                    period: "2026-01-01",
                    status,
                    revision,
                    inputs: {
                      gross: 100000,
                      wage_basis: 100000,
                      pf: 0,
                      esi: 0,
                      tds: 0,
                      pt: 0,
                      other: 0,
                      method: "cash",
                    },
                    preview: {
                      gross: 100000,
                      wage_basis: 100000,
                      other: 0,
                      advance: 0,
                      net: 100000,
                    },
                    paid_on: status === "paid" ? "2026-01-31" : null,
                    payment_reference: status === "paid" ? "CASH-001" : null,
                  },
                ]
              : [],
            count: created ? 1 : 0,
          };
        if (name === "payroll_command") {
          created = true;
          if (body.p_action === "approve") {
            status = "approved";
            revision++;
          }
          if (body.p_action === "record_payment") {
            expect(body.p_data.confirmed).toBe(true);
            expect(body.p_data.reference).toBe("CASH-001");
            status = "paid";
            revision++;
          }
          data = "run-a";
        }
        if (data === undefined) {
          return route.fulfill({ status: 403, headers, json: { message: "Unexpected fixture RPC" } });
        }
        await route.fulfill({ headers, json: data });
      });
      await page.goto("/e2e/fixtures/people.html");
      await expect(page.getByRole("heading", { name: "Payroll register" })).toBeVisible();
      await expect(page.getByRole("option", { name: "Test employee" })).toHaveCount(1);
      await page.getByLabel("Staff member").selectOption("staff-a");
      await page.getByLabel("Wage month").fill("2026-01");
      await page.getByLabel("Payment method").selectOption("cash");
      await page.getByLabel("Gross earned pay", { exact: false }).fill("1000");
      await page
        .getByLabel("Wage basis for recovery limit", { exact: false })
        .fill("1000");
      await page
        .getByRole("button", { name: "Save & calculate draft" })
        .click();
      await expect(
        page.getByRole("button", { name: "Approve", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Approve", exact: true }),
      ).toBeDisabled();
      await page
        .getByLabel("Review / correction reason")
        .fill("Reviewed the monthly wage calculation");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "Record completed payment" }),
      ).toBeDisabled();
      await page.getByLabel("Actual payment date").fill("2026-01-31");
      await page
        .getByLabel("Payment reference / cash voucher")
        .fill("CASH-001");
      await page.getByRole("checkbox").check();
      await page
        .getByRole("button", { name: "Record completed payment" })
        .click();
      await expect(page.getByText(/Paid 2026-01-31/)).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(errors).toEqual([]);
    },
  );

import { test } from "node:test";
import assert from "node:assert/strict";
import { validateInvoice } from "../supabase/functions/atlas-ai/gst-validation.ts";
import { calculateDocumentTotals } from "../src/lib/money.ts";
function invoice(seller, pos, rate = 18, price = 100) {
  const total = calculateDocumentTotals([{
    quantity: 1,
    unitPrice: price,
    discountPercent: 0,
    taxRate: rate,
  }]);
  const l = total.items[0];
  return {
    subtotal: total.grossSubtotal,
    discount_amount: total.discountTotal,
    tax_amount: total.taxAmount,
    total_amount: total.totalAmount,
    totals_version: 2,
    gst_seller_state_code: seller,
    gst_place_of_supply_code: pos,
    items: [{
      quantity: 1,
      unitPrice: price,
      discountPercent: 0,
      taxRate: rate,
      lineSubtotal: l.taxableAmount,
      lineTax: l.taxAmount,
      lineTotal: l.totalAmount,
      documentDiscountShare: 0,
    }],
  };
}
for (const code of ["37", "36"]) {
  test(code + " intra-state uses CGST/SGST without guessing names", () => {
    const r = validateInvoice(invoice(code, code));
    assert.deepEqual(r.components, { cgst: 900, sgst: 900, utgst: 0, igst: 0 });
    assert.deepEqual(r.warnings, []);
  });
}
test("Andhra Pradesh to Telangana uses IGST", () =>
  assert.deepEqual(validateInvoice(invoice("37", "36")).components, {
    cgst: 0,
    sgst: 0,
    utgst: 0,
    igst: 1800,
  }));
test("explicit zero exempt rate remains valid", () => {
  const r = validateInvoice(invoice("37", "37", 0));
  assert.equal(r.storedTaxPaise, 0);
  assert.deepEqual(r.warnings, []);
});
test("stored totals are never overwritten; mismatches are surfaced deterministically", () => {
  const i = invoice("37", "37");
  i.tax_amount = 19;
  const before = JSON.stringify(i);
  assert.ok(validateInvoice(i).warnings.length);
  assert.equal(JSON.stringify(i), before);
});
test("odd paise follows existing regional rounding allocation", () =>
  assert.deepEqual(validateInvoice(invoice("37", "37", 5, 0.1)).components, {
    cgst: 0,
    sgst: 1,
    utgst: 0,
    igst: 0,
  }));
test("missing state does not infer jurisdiction; legacy totals explicitly uncertain", () => {
  const i = invoice(null, "36");
  i.totals_version = 1;
  const r = validateInvoice(i);
  assert.equal(r.components, null);
  assert.equal(r.warnings.length, 2);
});

test("stored taxable line subtotals are checked independently of header/tax amounts", () => {
  const i = invoice("37", "37");
  i.items[0].lineSubtotal = 90;
  assert.ok(
    validateInvoice(i).warnings.some((w) => w.includes("Stored line values")),
  );
});
test("mixed exempt and taxable lines retain deterministic document-discount allocation", () => {
  const i = {
    subtotal: 200,
    discount_amount: 20,
    tax_amount: 16.2,
    total_amount: 196.2,
    totals_version: 2,
    gst_seller_state_code: "37",
    gst_place_of_supply_code: "37",
    items: [{
      quantity: 1,
      unitPrice: 100,
      discountPercent: 0,
      taxRate: 18,
      lineSubtotal: 90,
      lineTax: 16.2,
      lineTotal: 106.2,
      documentDiscountShare: 10,
    }, {
      quantity: 1,
      unitPrice: 100,
      discountPercent: 0,
      taxRate: 0,
      lineSubtotal: 90,
      lineTax: 0,
      lineTotal: 90,
      documentDiscountShare: 10,
    }],
  };
  assert.deepEqual(validateInvoice(i).warnings, []);
});

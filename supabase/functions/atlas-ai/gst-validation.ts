import {
  calculateDocumentTotals,
  calculateLineItem,
  toPaise,
} from "../../../src/lib/money.ts";
import {
  splitGstPaise,
  UTGST_STATE_CODES,
} from "../../../src/lib/gst-components.ts";
import { INDIAN_GST_STATES } from "../../../src/lib/gst.ts";
interface Line {
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  taxRate: number;
  lineSubtotal: number;
  lineTax: number;
  lineTotal: number;
  documentDiscountShare: number;
}
interface Invoice {
  tax_amount: number;
  total_amount: number;
  subtotal: number;
  discount_amount: number;
  totals_version: number;
  gst_seller_state_code: string | null;
  gst_place_of_supply_code: string | null;
  items: Line[];
}
export function validateInvoice(invoice: Invoice) {
  const warnings: string[] = [];
  const storedTaxPaise = toPaise(invoice.tax_amount);
  if (!Number.isSafeInteger(storedTaxPaise) || storedTaxPaise < 0) {
    throw new Error("Invalid stored tax");
  }
  const seller = invoice.gst_seller_state_code,
    pos = invoice.gst_place_of_supply_code;
  const known = seller && pos && seller !== "99" && pos !== "99" &&
    Object.hasOwn(INDIAN_GST_STATES, seller) &&
    Object.hasOwn(INDIAN_GST_STATES, pos);
  const supply = known
    ? (seller !== pos
      ? "interstate"
      : UTGST_STATE_CODES.has(seller)
      ? "territory"
      : "state")
    : null;
  const components = supply ? splitGstPaise(storedTaxPaise, supply) : null;
  if (!known) {
    warnings.push(
      "Validated seller/place-of-supply state codes unavailable; components cannot be classified.",
    );
  }
  if (invoice.totals_version !== 2) {
    warnings.push(
      "Legacy totals version: automatic recalculation not asserted.",
    );
  } else if (!invoice.items.length) warnings.push("Invoice lines unavailable.");
  else {try {
      const lines = invoice.items.map((l) =>
        calculateLineItem(l.quantity, l.unitPrice, l.discountPercent, l.taxRate)
      );
      const lineDiscount = lines.reduce(
        (n, l) => n + toPaise(l.discountAmount),
        0,
      );
      const discount = (toPaise(invoice.discount_amount) - lineDiscount) / 100;
      const computed = calculateDocumentTotals(invoice.items, discount);
      if (
        toPaise(computed.grossSubtotal) !== toPaise(invoice.subtotal) ||
        toPaise(computed.taxAmount) !== storedTaxPaise ||
        toPaise(computed.totalAmount) !== toPaise(invoice.total_amount)
      ) {
        warnings.push(
          "Stored header totals differ from the Atlas deterministic calculation.",
        );
      }
      computed.items.forEach((line, i) => {
        const stored = invoice.items[i];
        if (
          toPaise(line.taxableAmount) !== toPaise(stored.lineSubtotal) ||
          toPaise(line.taxAmount) !== toPaise(stored.lineTax) ||
          toPaise(line.totalAmount) !== toPaise(stored.lineTotal) ||
          toPaise(line.documentDiscountShare ?? 0) !==
            toPaise(stored.documentDiscountShare)
        ) {
          warnings.push(
            "Stored line values differ from the Atlas deterministic calculation.",
          );
        }
      });
    } catch {
      warnings.push(
        "Deterministic validation could not complete; review inputs before compliance use.",
      );
    }}
  return {
    storedTaxPaise,
    supply,
    components,
    warnings: [...new Set(warnings)],
    basis:
      "Existing Atlas deterministic money and component allocation; no posted values changed.",
  };
}

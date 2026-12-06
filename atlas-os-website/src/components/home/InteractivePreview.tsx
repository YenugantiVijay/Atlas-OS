import { useState } from 'react';
import { Boxes, FileSpreadsheet, LayoutDashboard, Receipt, Users } from 'lucide-react';

const views = [
  { name: 'Executive Dashboard', title: 'Sales and collections', text: 'Review invoiced sales, payments received, and outstanding balances.', Icon: LayoutDashboard, steps: ['Choose a reporting period', 'Review sales and collections', 'Check outstanding balances'] },
  { name: 'Commercial Invoicing', title: 'GST invoice', text: 'Review item value, GST, and the total before issuing the invoice.', Icon: Receipt, steps: ['Select a customer and items', 'Confirm place of supply', 'Review tax and the invoice total'] },
  { name: 'Multi-UOM Inventory', title: 'Stock availability', text: 'Check stock in the selling unit before committing to an order.', Icon: Boxes, steps: ['Find the item', 'Check available and reserved stock', 'Confirm the selling unit'] },
  { name: 'Customer Receivables', title: 'Customer balances', text: 'Record payments against invoices and review the remaining balance.', Icon: Users, steps: ['Find the outstanding invoice', 'Record and allocate a payment', 'Review the balance due'] },
  { name: '1-Click Excel Exports', title: 'Report exports', text: 'Export supported reports to Excel for review.', Icon: FileSpreadsheet, steps: ['Choose the report', 'Select a reporting period', 'Export the workbook'] },
];

export default function InteractivePreview() {
  const [active, setActive] = useState(0);
  const view = views[active];

  return (
    <div className="atlas-workbench">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4 sm:px-6">
        <p className="font-heading text-base font-bold">Atlas OS workflow preview</p>
        <p className="text-sm font-medium text-content-secondary">Workflow guide</p>
      </header>
      <div className="grid md:grid-cols-[15rem_minmax(0,1fr)]">
        <div role="group" aria-label="Workspace views" className="grid gap-1 border-b border-border bg-surface-secondary p-3 sm:grid-cols-2 md:block md:space-y-1 md:border-b-0 md:border-r">
          {views.map(({ name, Icon }, index) => (
            <button key={name} type="button" aria-pressed={active === index}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-content-primary hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 aria-pressed:bg-brand-50 aria-pressed:text-brand-800"
              onClick={() => setActive(index)}>
              <Icon size={17} className="shrink-0" aria-hidden="true" />
              {name}
            </button>
          ))}
        </div>
        <div className="min-w-0 p-5 sm:p-7" aria-live="polite">
          <h3 className="font-heading text-xl font-bold">{view.title}</h3>
          <p className="mt-1 text-sm leading-relaxed text-content-secondary">{view.text}</p>
          <ol className="mt-5 list-decimal space-y-2 rounded-xl border border-border bg-surface-secondary py-4 pl-10 pr-4 text-sm text-content-primary">
            {view.steps.map(step => <li key={step}>{step}</li>)}
          </ol>
        </div>
      </div>
    </div>
  );
}

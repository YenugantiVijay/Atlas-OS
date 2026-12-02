export const INDUSTRY_TOOLS = {
  nursery: {"name": "Plant Nursery & Garden Centre", "headline": "Plant stock, garden supplies and customer collections", "description": "Keep plant species, varieties, pot sizes and manual growth stages with stock, supplier receipts and reviewed invoices.", "category": "nursery_trade", "primary": {"label": "Open Nursery Desk", "path": "/retail-desk"}, "tasks": [{"label": "Nursery stock desk", "detail": "Plant profiles, optional expiry for supplies and stock held from sale.", "path": "/retail-desk"}, {"label": "Supplier receiving", "detail": "Receive plants, pots, seeds and growing media by their actual selling unit.", "path": "/receiving"}, {"label": "Plant loss review", "detail": "Review whole-unit stock counts and record mortality differences before approval.", "path": "/stock-count"}, {"label": "Garden quotations", "detail": "Quote configured plant and garden-supply SKUs.", "path": "/quotations"}]},
  flowers: {"name": "Flower Business", "headline": "Fresh flower stock, sales and collections", "description": "Track flower lots by their selling unit, review freshness before billing and reconcile customer invoices and collections.", "category": "flower_trade", "primary": {"label": "Open Flower Desk", "path": "/retail-desk"}, "tasks": [{"label": "Flower freshness desk", "detail": "Lot profiles, sale cutoff dates and reviewed retail or wholesale invoices.", "path": "/retail-desk"}, {"label": "Receive flower stock", "detail": "Record supplier quantities and rates against the correct lot SKU.", "path": "/receiving"}, {"label": "Stock count & wastage", "detail": "Count usable flowers and review stock differences before approval.", "path": "/stock-count"}, {"label": "Event quotations", "detail": "Quote the actual flower SKUs, quantities and agreed prices.", "path": "/quotations"}]},
  company: {name:'Atlas People — Company Portal',headline:'Your company. One people workspace.',description:'One company portal with Owner/CEO, HR, Team Lead and Employee dashboards included in your company plan. Manage attendance, leave, daily reports, reviewed payroll and protected bank records.',category:'company_workforce',primary:{label:'Open Atlas People',path:'/people'},tasks:[{label:'People & attendance',detail:'Assigned teams, self-service shifts, breaks, leave and daily reports.',path:'/people'},{label:'Reviewed payroll',detail:'Draft and approve monthly pay, record completed payments and publish payslips.',path:'/payroll'},{label:'Protected bank records',detail:'Store reviewed account details and track payroll payment references.',path:'/bank-accounts'}]},
"stationery":{"name":"Stationery Shop","headline":"Stationery stock, school orders and collections","description":"Keep separate SKUs for stationery sizes and packs, receive supplier stock and track shop or institutional orders.","category":"stationery_trade","primary":{"label":"New Stationery Order","path":"/orders?action=create"},"tasks":[{"label":"Stationery catalogue","detail":"Find notebooks, pens and office supplies by SKU and selling unit.","path":"/products"},{"label":"School & office quotations","detail":"Prepare itemised quotes for institutional customers.","path":"/quotations"},{"label":"Customer collections","detail":"Allocate receipts to the correct invoices.","path":"/payments"}]},
"computer-hardware":{"name":"Computer Hardware","headline":"Computer hardware quotes, stock and trade orders","description":"Track computers, components and peripherals by specification-specific SKU, prepare quotations and follow orders through billing.","category":"computer_hardware_trade","primary":{"label":"New Hardware Quotation","path":"/quotations?action=create"},"tasks":[{"label":"Models & components","detail":"Keep each configuration and specification as a separate SKU.","path":"/products"},{"label":"Hardware quotations","detail":"Quote the actual components and agreed selling prices.","path":"/quotations"},{"label":"Supplier receiving","detail":"Record delivered quantities and purchase rates.","path":"/receiving"}]},
"furniture":{"name":"Furniture","headline":"Furniture quotations, orders and customer balances","description":"Create distinct furniture SKUs for models and finishes, prepare quotations, confirm available stock and track invoiced balances.","category":"furniture_trade","primary":{"label":"New Furniture Quotation","path":"/quotations?action=create"},"tasks":[{"label":"Furniture catalogue","detail":"Use separate SKUs for models, sizes and finishes.","path":"/products"},{"label":"Customer quotations","detail":"Prepare an itemised furniture quote before accepting the order.","path":"/quotations"},{"label":"Payments & advances","detail":"Record supported customer collections and review allocated balances.","path":"/payments"}]},
"fmcg":{"name":"FMCG Accounting Software","headline":"FMCG stock, wholesale billing and collections","description":"Receive fast-moving consumer goods, track stock by configured selling unit and manage wholesale orders, invoices and credit collections.","category":"fmcg_trade","primary":{"label":"New FMCG Order","path":"/orders?action=create"},"tasks":[{"label":"Receive FMCG stock","detail":"Record actual supplier quantities, purchase rates and available batch details.","path":"/receiving"},{"label":"Wholesale orders","detail":"Confirm available stock and customer quantities before invoicing.","path":"/orders"},{"label":"Credit collections","detail":"Allocate partial payments and review customer balances.","path":"/payments"}]},
  pharmacy:{name:'Pharmacy',headline:'Medicine Stock & Supply',description:'Review medicine batches, expiry and MRP, then prepare retail or licensed wholesale supplies.',category:'pharmacy_trade',primary:{label:'Open Pharmacy Desk',path:'/retail-desk'},tasks:[{label:'Pharmacy desk',detail:'Batch profiles, prescription review and wholesale supply records.',path:'/retail-desk'},{label:'Receive medicine stock',detail:'Record the supplier bill and matching batch details.',path:'/receiving'},{label:'Collections & credit',detail:'Review invoices and allocate customer payments.',path:'/payments'}]},
  grocery:{name:'Grocery',headline:'Grocery Retail & Distribution',description:'Manage packaged and loose stock, review expiry and MRP, and bill retail or wholesale customers.',category:'grocery_trade',primary:{label:'Open Grocery Desk',path:'/retail-desk'},tasks:[{label:'Grocery desk',detail:'Pack details, weighted invoices and bulk supplies.',path:'/retail-desk'},{label:'Stock & expiry',detail:'Review physical counts and goods nearing expiry.',path:'/stock-count'},{label:'Customer collections',detail:'Track credit invoices and payment allocations.',path:'/payments'}]},
  school: {
    name: 'School Management', headline: 'Students, attendance and school fees',
    description: 'Set up academic years and classes, manage admissions, mark attendance and record school fee receipts.',
    category: 'school', primary: { label: 'Open School', path: '/school' },
    tasks: [{ label: 'School workspace', detail: 'School setup, students, admissions, attendance and fee reports.', path: '/school' }],
  },
  electrical: {
    name: 'Electrical Distribution',
    headline: 'Sales & Inventory',
    description: 'Create quotes, check stock, and track payments.',
    category: 'electrical_wholesale_distributor',
    primary: { label: 'New Quotation', path: '/quotations?action=create' },
    tasks: [
      { label: 'Contractor quotes', detail: 'Prepare quotes and convert approved work into orders.', path: '/quotations' },
      { label: 'Available stock', detail: 'Check on-hand quantities and movement history.', path: '/inventory' },
      { label: 'Receivables', detail: 'Review outstanding balances and collections.', path: '/payments' },
    ],
  },
  electronics: {
    name: 'Electronics Wholesale',
    headline: 'Manage a parts catalogue and wholesale orders',
    description: 'Find components by SKU, confirm available quantities, and follow wholesale orders through billing.',
    category: 'electronics_trade',
    primary: { label: 'New Sales Order', path: '/orders?action=create' },
    tasks: [
      { label: 'Parts catalogue', detail: 'Find components by SKU and review pricing.', path: '/products' },
      { label: 'Wholesale orders', detail: 'Check order quantities before confirming stock.', path: '/orders' },
      { label: 'Goods receiving', detail: 'Record incoming cartons and loose units.', path: '/receiving' },
    ],
  },
  hardware: {
    name: 'Hardware & Tools',
    headline: 'Receive, track and quote hardware stock',
    description: 'Track fasteners, tools and building supplies with product-specific units, goods receipts and trade quotations.',
    category: 'hardware_trade',
    primary: { label: 'New Quotation', path: '/quotations?action=create' },
    tasks: [
      { label: 'Goods receiving', detail: 'Record incoming packs and loose quantities.', path: '/receiving' },
      { label: 'Stock movements', detail: 'Trace incoming stock, sales and adjustments.', path: '/inventory' },
      { label: 'Trade quotations', detail: 'Price materials for contractors and trade buyers.', path: '/quotations' },
    ],
  },
  'retail-wholesale': {
    name: 'Retail & Wholesale Counters',
    headline: 'Run counter sales and close the drawer',
    description: 'Use a billing worksheet for counter sales, record cash or UPI, and reconcile the drawer at the end of the shift.',
    category: 'general_wholesale',
    primary: { label: 'Open Retail Counter', path: '/pos' },
    tasks: [
      { label: 'Retail counter', detail: 'Find items and enter quantities at the till.', path: '/pos' },
      { label: 'Counter shift', detail: 'Open or close a drawer and reconcile collections.', path: '/counter-shift' },
      { label: 'Wholesale orders', detail: 'Prepare trade orders with customer and item details.', path: '/orders' },
    ],
  },
  'agricultural-inputs': {
    name: 'Fertilizers & Agri Inputs',
    headline: 'Track bag stock and supplier rates',
    description: 'Receive fertilizers and other inputs in bags, review supplier price changes, and follow customer balances.',
    category: 'agricultural_inputs',
    primary: { label: 'Open Goods Receiving', path: '/receiving' },
    tasks: [
      { label: 'Receive stock by bag', detail: 'Record delivered quantities and the rate paid.', path: '/receiving' },
      { label: 'Supplier rates', detail: 'Compare purchase rates across deliveries.', path: '/supplier-prices' },
      { label: 'Customer collections', detail: 'Check outstanding invoices and payments.', path: '/payments' },
    ],
  },
  ecommerce: {
    name: 'E-commerce Orders',
    headline: 'Track online orders from stock check to dispatch',
    description: 'Record website, marketplace or chat orders with their original references, then check stock and follow billing, tracking and collections.',
    category: 'ecommerce',
    primary: { label: 'New Online Order', path: '/ecommerce?action=create' },
    tasks: [
      { label: 'Online order queue', detail: 'Find orders by channel or external reference.', path: '/ecommerce' },
      { label: 'Catalogue stock', detail: 'Check SKU availability before confirming orders.', path: '/products' },
      { label: 'Online collections', detail: 'Review payments against your invoices.', path: '/payments' },
    ],
  },
  'small-business': {
    name: 'Small Shops',
    headline: 'Handle day-to-day billing and stock',
    description: 'Find prices and quantities quickly, prepare everyday sales, and keep customer invoices and payment receipts together.',
    category: 'general_retail',
    primary: { label: 'New Sales Order', path: '/orders?action=create' },
    tasks: [
      { label: 'Products & prices', detail: 'Find items, check prices and review availability.', path: '/products' },
      { label: 'Customer invoices', detail: 'Find bills and review what customers owe.', path: '/invoices' },
      { label: 'Payments & receipts', detail: 'Record collections and print receipts.', path: '/payments' },
    ],
  },
  'banner-print-studio': {
    name: 'Banner & Print Studio',
    headline: 'Move print jobs from quote to delivery',
    description: 'Price print jobs by piece or square foot, track artwork approval, and see which jobs are due.',
    category: 'banner_print_studio',
    primary: { label: 'New Print Job', path: '/studio-jobs' },
    tasks: [
      { label: 'Print job board', detail: 'Quote mixed units and track proof, printing, delivery and balance.', path: '/studio-jobs' },
    ],
  },
  'ice-cream-stalls': {
    name: 'Ice Cream Stalls',
    headline: 'Stall Stock & Cash',
    description: 'Receive stock, record sales, and track opening and closing cash by stall.',
    category: 'ice_cream_stalls',
    primary: { label: 'Open Stall Counter', path: '/ice-cream-counter' },
    tasks: [
      { label: 'Stall counter', detail: 'Record staff, opening cash, stock and closing cash.', path: '/ice-cream-counter' },
    ],
  },
  'ice-cream-distribution': {
    name: 'Ice Cream Distribution',
    headline: 'Plan bulk orders and track freezer stock',
    description: 'Receive factory cases by batch and freezer, compare promises with dispatched cases, and record returns and credits.',
    category: 'ice_cream_distribution',
    primary: { label: 'Open Distribution Desk', path: '/cold-chain' },
    tasks: [
      { label: 'Distribution desk', detail: 'Receive, commit, dispatch and reconcile case quantities in bulk.', path: '/cold-chain' },
    ],
  },
} as const;

export type IndustryToolId = keyof typeof INDUSTRY_TOOLS;
export type IndustryTool = (typeof INDUSTRY_TOOLS)[IndustryToolId];
export type IndustryTaskPath = IndustryTool['tasks'][number]['path'];

export function isIndustryToolId(value: string | null): value is IndustryToolId {
  return value !== null && Object.prototype.hasOwnProperty.call(INDUSTRY_TOOLS, value);
}

export const SPECIALTY_TOOL_ROUTES = {
  school: '/school',
  'banner-print-studio': '/studio-jobs',
  'ice-cream-stalls': '/ice-cream-counter',
  'ice-cream-distribution': '/cold-chain',
} as const;
export type SpecialtyToolId = keyof typeof SPECIALTY_TOOL_ROUTES;
export function isSpecialtyToolId(value: string | undefined): value is SpecialtyToolId {
  return value !== undefined && Object.prototype.hasOwnProperty.call(SPECIALTY_TOOL_ROUTES, value);
}

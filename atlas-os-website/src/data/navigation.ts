export interface NavLink {
  label: string;
  href: string;
  badge?: string;
  description?: string;
}

export interface NavDropdown {
  label: string;
  items: NavLink[];
}

export const industryHref = (id: string) => id === 'company' ? '/company/' : `/solutions/${id}/`;

export const FEATURED_INDUSTRIES = [
  {
    icon: 'retail',
    label: 'Retail & Wholesale Counters',
    href: industryHref('retail-wholesale'),
    description: 'Bill customers and reconcile cash and UPI collections.',
  },
  {
    icon: 'shop',
    label: 'Small Shops & General Trade',
    href: industryHref('small-business'),
    description: 'Track stock, everyday sales, invoices, and receipts.',
  },
  {
    icon: 'electrical',
    label: 'Electrical Distributors',
    href: industryHref('electrical'),
    description: 'Track wires, switchgear, and conduits, and manage contractor balances.',
  },
  {
    icon: 'hardware',
    label: 'Hardware & Tools',
    href: industryHref('hardware'),
    description: 'Manage fasteners, building supplies, and stock sold in different units.',
  },
  {
    icon: 'electronics',
    label: 'Electronics Wholesalers',
    href: industryHref('electronics'),
    description: 'Find component SKUs, check stock, and fulfil wholesale orders.',
  },
  {
    icon: 'ecommerce',
    label: 'E-commerce & Online Sellers',
    href: industryHref('ecommerce'),
    description: 'Record online orders and track stock, invoices, and collections.',
  },
] as const;

export const INDUSTRY_NAVIGATION = [
 {icon:'flower',label:'Flower Business',href:industryHref('flowers'),description:'Fresh flower lots, sale cutoff dates, reviewed billing and customer collections.'},
 {icon:'company',label:'Atlas People — Company Portal',href:industryHref('company'),description:'Standalone HR, team lead and employee workspace with attendance, leave, payroll and bank records.'},
{"icon":"stationery","label":"Stationery Shop","href":"/solutions/stationery/","description":"Keep separate SKUs for stationery sizes and packs, receive supplier stock and track shop or institutional orders."},
{"icon":"computer","label":"Computer Hardware","href":"/solutions/computer-hardware/","description":"Track computers, components and peripherals by specification-specific SKU, prepare quotations and follow orders through billing."},
{"icon":"furniture","label":"Furniture","href":"/solutions/furniture/","description":"Create distinct furniture SKUs for models and finishes, prepare quotations, confirm available stock and track invoiced balances."},
{"icon":"fmcg","label":"FMCG Accounting Software","href":"/solutions/fmcg/","description":"Receive fast-moving consumer goods, track stock by configured selling unit and manage wholesale orders, invoices and credit collections."},
  {icon:'pharmacy',label:'Pharmacy',href:industryHref('pharmacy'),description:'Medicine batches, expiry, retail prescriptions and wholesale supply review.'},
  {icon:'grocery',label:'Grocery',href:industryHref('grocery'),description:'Packaged and loose stock, expiry review and retail or bulk billing.'},
  {icon:'school',label:'School Management',href:industryHref('school'),description:'School administration, attendance and fee records.'},
  FEATURED_INDUSTRIES[2], FEATURED_INDUSTRIES[4], FEATURED_INDUSTRIES[3], FEATURED_INDUSTRIES[0],
  { icon: 'agriculture', label: 'Fertilizers & Agri Inputs', href: industryHref('agricultural-inputs'), description: 'Receive stock by bag and review supplier rates and customer balances.' },
  { ...FEATURED_INDUSTRIES[5], label: 'E-commerce' }, { ...FEATURED_INDUSTRIES[1], label: 'Small Shops' },
  { icon: 'printer', label: 'Banner & Print Studio', href: industryHref('banner-print-studio'), description: 'Record quotes, artwork references and job stages.' },
  { icon: 'icecreamcone', label: 'Ice Cream Stalls', href: industryHref('ice-cream-stalls'), description: 'Record packaged items, estimated scoops and daily stall cash.' },
  { icon: 'snowflake', label: 'Ice Cream Distribution', href: industryHref('ice-cream-distribution'), description: 'Record bulk cases, dispatch commitments, returns and batch expiry.' },
] as const;

export const MAIN_NAVIGATION = [
  {
    label: 'Products',
    href: '/product',
  },
  { label: 'Industries', href: '/solutions' },
  {
    label: 'Features',
    href: '/features',
    dropdown: [
      {
        label: 'Precision Inventory',
        href: '/features#inventory',
        description: 'Multi-UOM tracking with complete stock movement auditing.',
      },
      {
        label: 'Commercial Invoicing',
        href: '/features#invoicing',
        description: 'Decimal-safe tax totals with supply classification requiring review.',
      },
      {
        label: 'Customer Receivables',
        href: '/features#customers',
        description: 'Recorded contractor credit limits and aging balances.',
      },
      {
        label: 'Payment Allocations',
        href: '/features#payments',
        description: 'Multi-invoice settlement against RTGS/NEFT receipts.',
      },
      { label: 'Receipt Templates', href: '/receipt-templates', description: 'Preview a customer receipt with your own branding.' },
      {
        label: 'Excel Reporting Engine',
        href: '/features#reports',
        description: 'Review-ready multi-tab .xlsx workbooks in one click.',
      },
      {
        label: 'Multi-Tenant Security',
        href: '/features#security',
        description: 'PostgreSQL Row Level Security and 6-tier role access.',
      },
    ],
  },
  {
    label: 'Pricing',
    href: '/pricing',
  },
  { label: 'GST', href: '/gst-calculator' },
  { label: 'Resources', href: '/resources' },
];

export const FOOTER_SECTIONS = [
  { title: 'Product', links: [
    { label: 'Product overview', href: '/product' },
    { label: 'Feature directory', href: '/features' },
    { label: 'Inventory control', href: '/features#inventory' },
    { label: 'GST invoicing', href: '/features#invoicing' },
    { label: 'Pricing plans', href: '/pricing' },
    { label: 'Online access', href: '/online' },
  ] },
  { title: 'Industries', links: INDUSTRY_NAVIGATION.map(({ label, href }) => ({ label, href })) },
  { title: 'Resources', links: [
    { label: 'Resource directory', href: '/resources/' },
    { label: 'Atlas Calculators', href: '/calculators/' },
    { label: 'GST Calculator', href: '/gst-calculator/' },
    { label: 'Invoice Formats', href: '/invoice-formats/' },
    { label: 'Receipt templates', href: '/receipt-templates' },
    { label: 'E-way bill worksheet', href: '/calculators/eway-bill-template/' },
  ] },
  { title: 'Company & support', links: [
    { label: 'About Atlas OS', href: '/about' },
    { label: 'Security architecture', href: '/security' },
    { label: 'Help center & FAQs', href: '/support' },
    { label: 'Contact us', href: '/contact' },
    { label: 'Request a demo', href: '/request-demo' },
  ] },
];

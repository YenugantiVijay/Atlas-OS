import type { FaqItem } from '../types';

export const FAQS: FaqItem[] = [
  {
    id: 'what-is-atlas-os',
    question: 'What is Atlas OS?',
    answer: 'Atlas OS brings inventory, sales orders, GST invoices, customer balances, payments, and reporting into one workspace for retailers, wholesalers, and distributors.',
    category: 'General',
  },
  {
    id: 'target-audience',
    question: 'Who is Atlas OS designed for?',
    answer: 'Atlas OS supports common inventory, sales, and collection workflows for small shops, general wholesalers, agri-input distributors, hardware suppliers, and electrical and electronics businesses.',
    category: 'General',
  },
  {
    id: 'wholesale-and-retail',
    question: 'Can I use Atlas OS for both wholesale and retail operations?',
    answer: 'Yes. Retail Counter creates draft orders from your catalog for existing customers. Invoices and collections have dedicated screens. Open a recorded payment to print its receipt, then review collections by payment method at the end of the day.',
    category: 'Product & Features',
  },
  {
    id: 'multi-org-support',
    question: 'Does Atlas OS support multiple business organizations?',
    answer: 'Yes. Sign in with your own account and switch between organizations assigned to you. Each organization has separate products, customer balances and permissions. A subscription covers only its agreed organization and industry.',
    category: 'Product & Features',
  },
  {
    id: 'gst-compliance',
    question: 'How does Atlas OS handle statutory Indian GST compliance?',
    answer: 'Atlas OS calculates invoice tax totals using decimal-safe arithmetic. The GST calculator shows CGST plus SGST/UTGST for a selected local supply, or IGST for an inter-state supply. Correct classification depends on the actual transaction and place of supply; SEZ, import/export and other special cases need separate review. Historical records do not always contain separate component snapshots, and a GSTIN format match is not GST-portal verification. Atlas OS does not currently file GST returns or register live e-invoices/e-way bills.',
    category: 'Product & Features',
  },
  {
    id: 'download-desktop-app',
    question: 'Do I need to install Atlas OS?',
    answer: 'No. Atlas OS currently runs online in your browser. This keeps setup and maintenance costs lower while we focus on the core workflows. Internet is required; no software download is offered.',
    category: 'Download & Deployment',
  },
  {
    id: 'system-requirements',
    question: 'What are the system requirements for Atlas OS?',
    answer: 'Use a current browser with JavaScript, browser storage and an internet connection. Atlas OS currently runs online; no software installation is required.',
    category: 'Download & Deployment',
  },
  {
    id: 'data-security',
    question: 'How is business and financial data protected?',
    answer: 'Atlas OS is built on PostgreSQL with Row Level Security (RLS) policies enforced directly at the database engine level. The app uses organization-scoped policies and role checks for business data. Audit events cover supported workflows. See the Security page for details on access controls and deployment settings.',
    category: 'Security & Compliance',
  },
  {
    id: 'trial-availability',
    question: 'Is a free trial available?',
    answer: 'Request a walkthrough to ask about trial availability and the receipt features included in each plan.',
    category: 'Pricing & Trials',
  },
  {
    id: 'pricing-structure',
    question: 'How will Atlas OS be priced?',
    answer: 'Sprout starts at ₹499 monthly or ₹4,990 yearly. Stride is ₹999 monthly or ₹9,990 yearly and adds purchasing, receiving and supplier rates. Prices exclude applicable taxes. Summit is planned; confirm your industry setup and terms in a quotation.',
    category: 'Pricing & Trials',
  },
];

export type InvoiceAccentId =
  | 'navy-blue'
  | 'navy'
  | 'sky-blue'
  | 'light-green'
  | 'dark-green'
  | 'emerald'
  | 'crimson'
  | 'maroon'
  | 'purple'
  | 'amber'
  | 'slate';

export interface InvoiceAccentPalette {
  id: InvoiceAccentId;
  name: string;
  primary: string;
  softBg: string;
  border: string;
  rgb: [number, number, number];
}

export const INVOICE_ACCENT_PALETTES: InvoiceAccentPalette[] = [
  {
    id: 'navy-blue',
    name: 'Navy Blue',
    primary: '#1E3A8A',
    softBg: '#EEF2FF',
    border: '#172554',
    rgb: [30, 58, 138],
  },
  {
    id: 'navy',
    name: 'Classic Blue',
    primary: '#2563EB',
    softBg: '#EFF6FF',
    border: '#1D4ED8',
    rgb: [37, 99, 235],
  },
  {
    id: 'sky-blue',
    name: 'Light Blue (Sky Blue)',
    primary: '#0284C7',
    softBg: '#F0F9FF',
    border: '#0369A1',
    rgb: [2, 132, 199],
  },
  {
    id: 'light-green',
    name: 'Light Green',
    primary: '#1E8E5A',
    softBg: '#ECFDF5',
    border: '#157347',
    rgb: [30, 142, 90],
  },
  {
    id: 'dark-green',
    name: 'Deep Dark Green',
    primary: '#14532D',
    softBg: '#ECFDF5',
    border: '#052E16',
    rgb: [20, 83, 45],
  },
  {
    id: 'emerald',
    name: 'Emerald Green',
    primary: '#047857',
    softBg: '#ECFDF5',
    border: '#065F46',
    rgb: [4, 120, 87],
  },
  {
    id: 'crimson',
    name: 'Crimson Red',
    primary: '#DC2626',
    softBg: '#FEF2F2',
    border: '#B91C1C',
    rgb: [220, 38, 38],
  },
  {
    id: 'maroon',
    name: 'Deep Maroon',
    primary: '#7F1D1D',
    softBg: '#FFF1F2',
    border: '#691717',
    rgb: [127, 29, 29],
  },
  {
    id: 'purple',
    name: 'Royal Purple',
    primary: '#6D28D9',
    softBg: '#F5F3FF',
    border: '#5B21B6',
    rgb: [109, 40, 217],
  },
  {
    id: 'amber',
    name: 'Warm Amber',
    primary: '#B45309',
    softBg: '#FFFBEB',
    border: '#92400E',
    rgb: [180, 83, 9],
  },
  {
    id: 'slate',
    name: 'Slate Black',
    primary: '#1E293B',
    softBg: '#F1F5F9',
    border: '#0F172A',
    rgb: [30, 41, 59],
  },
];

export type InvoiceHeaderLayout =
  | 'banner-solid'
  | 'boxed-grid'
  | 'centered-crest'
  | 'left-stripe'
  | 'split-minimal'
  | 'double-border'
  | 'corner-badge'
  | 'thermal-compact';

export type InvoiceTableStyle =
  | 'solid-header'
  | 'grid-bordered'
  | 'tinted-header'
  | 'minimal-lines'
  | 'striped-zebra'
  | 'ruled-ledger';

export type InvoiceFrameStyle =
  | 'sharp-box'
  | 'double-frame'
  | 'rounded-card'
  | 'top-bar-only'
  | 'left-accent-bar'
  | 'borderless-clean';

export interface InvoiceTemplateSpec {
  id: string;
  name: string;
  category: 'Pharmacy & Wholesale' | 'Tally / ERP Classic' | 'Modern Executive' | 'Compact / A5 & Retail';
  badge: string;
  description: string;
  headerLayout: InvoiceHeaderLayout;
  tableStyle: InvoiceTableStyle;
  frameStyle: InvoiceFrameStyle;
  fontFamily: 'sans' | 'serif' | 'mono';
  paperTint: string;
  compact?: boolean;
  defaultAccent?: InvoiceAccentId;
}

export const INVOICE_TEMPLATES: InvoiceTemplateSpec[] = [
  // --- Pharmacy & Wholesale (8 distinct structures) ---
  {
    id: 'classic-pharma',
    name: '1. Classic Pharma Ledger',
    category: 'Pharmacy & Wholesale',
    badge: 'Popular',
    description: 'Full-width solid header band with sharp boxed GST grid',
    headerLayout: 'banner-solid',
    tableStyle: 'solid-header',
    frameStyle: 'sharp-box',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'marg-wholesale',
    name: '2. Marg Wholesale Grid',
    category: 'Pharmacy & Wholesale',
    badge: 'Distributor',
    description: 'Traditional Indian distributor double-border boxed matrix',
    headerLayout: 'double-border',
    tableStyle: 'grid-bordered',
    frameStyle: 'double-frame',
    fontFamily: 'mono',
    paperTint: '#FFFFFF',
  },
  {
    id: 'medstore-card',
    name: '3. MedStore Rounded Card',
    category: 'Pharmacy & Wholesale',
    badge: 'Modern',
    description: 'Rounded invoice container with soft tinted column headers',
    headerLayout: 'corner-badge',
    tableStyle: 'tinted-header',
    frameStyle: 'rounded-card',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'hospital-formal',
    name: '4. Hospital Crest Formal',
    category: 'Pharmacy & Wholesale',
    badge: 'Clinical',
    description: 'Centered formal letterhead with institutional serif title',
    headerLayout: 'centered-crest',
    tableStyle: 'ruled-ledger',
    frameStyle: 'sharp-box',
    fontFamily: 'serif',
    paperTint: '#FFFFFF',
  },
  {
    id: 'stockist-stripe',
    name: '5. Stockist Left-Ribbon',
    category: 'Pharmacy & Wholesale',
    badge: 'Wholesale',
    description: 'Bold vertical left accent bar with striped item rows',
    headerLayout: 'left-stripe',
    tableStyle: 'striped-zebra',
    frameStyle: 'left-accent-bar',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'rx-clean-slip',
    name: '6. Rx Clean Pharmacy Slip',
    category: 'Pharmacy & Wholesale',
    badge: 'Retail Rx',
    description: 'Ultra-legible minimalist split header for fast counter prints',
    headerLayout: 'split-minimal',
    tableStyle: 'minimal-lines',
    frameStyle: 'top-bar-only',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'surgical-boxed',
    name: '7. Surgical Supply Boxed',
    category: 'Pharmacy & Wholesale',
    badge: 'Hospital',
    description: 'High-density 4-quadrant metadata box & full cell borders',
    headerLayout: 'boxed-grid',
    tableStyle: 'grid-bordered',
    frameStyle: 'sharp-box',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'chemist-cream',
    name: '8. Heritage Chemist Sheet',
    category: 'Pharmacy & Wholesale',
    badge: 'Classic',
    description: 'Warm ivory paper tint with ruled ledger lines & serif type',
    headerLayout: 'centered-crest',
    tableStyle: 'ruled-ledger',
    frameStyle: 'double-frame',
    fontFamily: 'serif',
    paperTint: '#FCFBF7',
  },

  // --- Tally / ERP Classic (8 distinct structures) ---
  {
    id: 'tally-prime-gst',
    name: '9. Tally Prime GST Box',
    category: 'Tally / ERP Classic',
    badge: 'Tally Style',
    description: 'Standard Tally-style outer box with crisp internal table grid',
    headerLayout: 'boxed-grid',
    tableStyle: 'grid-bordered',
    frameStyle: 'sharp-box',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'vyapar-double-frame',
    name: '10. Vyapar Double-Border',
    category: 'Tally / ERP Classic',
    badge: 'Trade',
    description: 'Classic Indian double-line frame with bold corner TAX INVOICE tag',
    headerLayout: 'double-border',
    tableStyle: 'solid-header',
    frameStyle: 'double-frame',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'busy-erp-matrix',
    name: '11. Busy ERP Tabular',
    category: 'Tally / ERP Classic',
    badge: 'Accounting',
    description: 'Monospace columnar clarity for auditors & CA reconciliation',
    headerLayout: 'boxed-grid',
    tableStyle: 'striped-zebra',
    frameStyle: 'sharp-box',
    fontFamily: 'mono',
    paperTint: '#FFFFFF',
  },
  {
    id: 'ca-audit-ledger',
    name: '12. CA Audit Statement',
    category: 'Tally / ERP Classic',
    badge: 'Audit Ready',
    description: 'Zero-clutter ruled ledger with centered statutory header',
    headerLayout: 'centered-crest',
    tableStyle: 'grid-bordered',
    frameStyle: 'sharp-box',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'gst-tax-challan',
    name: '13. GST Tax Register',
    category: 'Tally / ERP Classic',
    badge: 'B2B GST',
    description: 'Strong solid banner with high-contrast zebra rows',
    headerLayout: 'banner-solid',
    tableStyle: 'striped-zebra',
    frameStyle: 'double-frame',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'industrial-supply',
    name: '14. Industrial Supply Memo',
    category: 'Tally / ERP Classic',
    badge: 'B2B',
    description: 'Left accent stripe with monospace invoice codes & boxed grid',
    headerLayout: 'left-stripe',
    tableStyle: 'grid-bordered',
    frameStyle: 'left-accent-bar',
    fontFamily: 'mono',
    paperTint: '#FFFFFF',
  },
  {
    id: 'autoparts-pro',
    name: '15. Auto Parts Pro Sheet',
    category: 'Tally / ERP Classic',
    badge: 'Spares',
    description: 'Heavy top accent strip, corner badge, and bold numeric table',
    headerLayout: 'corner-badge',
    tableStyle: 'solid-header',
    frameStyle: 'top-bar-only',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'classic-vyapari',
    name: '16. Classic Vyapari Bill Book',
    category: 'Tally / ERP Classic',
    badge: 'Traditional',
    description: 'Traditional Indian bill-book double frame on warm paper',
    headerLayout: 'double-border',
    tableStyle: 'ruled-ledger',
    frameStyle: 'double-frame',
    fontFamily: 'serif',
    paperTint: '#FAF8F2',
  },

  // --- Modern Executive (8 distinct structures) ---
  {
    id: 'executive-banner',
    name: '17. Executive Hero Banner',
    category: 'Modern Executive',
    badge: 'Executive',
    description: 'Full-bleed colored hero header with clean minimal row dividers',
    headerLayout: 'banner-solid',
    tableStyle: 'minimal-lines',
    frameStyle: 'rounded-card',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'studio-minimal',
    name: '18. Studio Pure Minimal',
    category: 'Modern Executive',
    badge: 'Minimal',
    description: 'Borderless Swiss editorial layout with crisp typographic rules',
    headerLayout: 'split-minimal',
    tableStyle: 'minimal-lines',
    frameStyle: 'borderless-clean',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'corporate-crest',
    name: '19. Corporate Crest Luxe',
    category: 'Modern Executive',
    badge: 'Premium',
    description: 'Centered corporate seal header with soft tinted summary strip',
    headerLayout: 'centered-crest',
    tableStyle: 'tinted-header',
    frameStyle: 'rounded-card',
    fontFamily: 'serif',
    paperTint: '#FFFFFF',
  },
  {
    id: 'metro-sideband',
    name: '20. Metro Side-Stripe',
    category: 'Modern Executive',
    badge: 'Sleek',
    description: 'Vertical architectural accent stripe with airy card layout',
    headerLayout: 'left-stripe',
    tableStyle: 'tinted-header',
    frameStyle: 'left-accent-bar',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'corner-tag-modern',
    name: '21. Modern Corner Badge',
    category: 'Modern Executive',
    badge: 'Stylish',
    description: 'Bold right-corner TAX INVOICE pill badge & striped line items',
    headerLayout: 'corner-badge',
    tableStyle: 'striped-zebra',
    frameStyle: 'rounded-card',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'top-accent-clean',
    name: '22. Top-Rule Clean Sheet',
    category: 'Modern Executive',
    badge: 'Clean',
    description: 'Thick top color rule with borderless minimalist table',
    headerLayout: 'split-minimal',
    tableStyle: 'tinted-header',
    frameStyle: 'top-bar-only',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
  },
  {
    id: 'enterprise-slate',
    name: '23. Enterprise Boardroom',
    category: 'Modern Executive',
    badge: 'Corporate',
    description: 'Solid header banner paired with sharp institutional ledger rows',
    headerLayout: 'banner-solid',
    tableStyle: 'ruled-ledger',
    frameStyle: 'sharp-box',
    fontFamily: 'serif',
    paperTint: '#FFFFFF',
  },
  {
    id: 'fintech-card',
    name: '24. FinTech Crisp Card',
    category: 'Modern Executive',
    badge: 'Digital',
    description: 'Rounded outer card, subtle tinted background, monospace figures',
    headerLayout: 'corner-badge',
    tableStyle: 'minimal-lines',
    frameStyle: 'rounded-card',
    fontFamily: 'mono',
    paperTint: '#F9FBFD',
  },

  // --- Compact / A5 & Retail (8 distinct structures) ---
  {
    id: 'a5-half-page',
    name: '25. A5 Half-Page Compact',
    category: 'Compact / A5 & Retail',
    badge: 'A5 Saver',
    description: 'Tight vertical density engineered to fit cleanly on A5 half-sheets',
    headerLayout: 'boxed-grid',
    tableStyle: 'grid-bordered',
    frameStyle: 'sharp-box',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
    compact: true,
  },
  {
    id: 'a5-modern-slip',
    name: '26. A5 Modern Retail Slip',
    category: 'Compact / A5 & Retail',
    badge: 'A5 Clean',
    description: 'Compact top-bar layout with tinted table header for half-page print',
    headerLayout: 'split-minimal',
    tableStyle: 'tinted-header',
    frameStyle: 'top-bar-only',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
    compact: true,
  },
  {
    id: 'thermal-pos-80',
    name: '27. Thermal 80mm Counter',
    category: 'Compact / A5 & Retail',
    badge: 'Thermal',
    description: 'High-legibility monochrome monospace counter receipt layout',
    headerLayout: 'thermal-compact',
    tableStyle: 'minimal-lines',
    frameStyle: 'borderless-clean',
    fontFamily: 'mono',
    paperTint: '#FFFFFF',
    compact: true,
  },
  {
    id: 'dot-matrix-draft',
    name: '28. Dot-Matrix Fast Draft',
    category: 'Compact / A5 & Retail',
    badge: 'Ink Saver',
    description: 'Zero solid ink fills — crisp thin grid for continuous paper printers',
    headerLayout: 'thermal-compact',
    tableStyle: 'grid-bordered',
    frameStyle: 'sharp-box',
    fontFamily: 'mono',
    paperTint: '#FFFFFF',
    compact: true,
  },
  {
    id: 'counter-express',
    name: '29. Express Counter Bill',
    category: 'Compact / A5 & Retail',
    badge: 'Fast Print',
    description: 'Compact banner header with zebra rows for quick counter checkouts',
    headerLayout: 'banner-solid',
    tableStyle: 'striped-zebra',
    frameStyle: 'sharp-box',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
    compact: true,
  },
  {
    id: 'mini-corner-voucher',
    name: '30. Compact Corner Voucher',
    category: 'Compact / A5 & Retail',
    badge: 'Compact',
    description: 'Corner TAX badge with rounded compact card for WhatsApp PDFs',
    headerLayout: 'corner-badge',
    tableStyle: 'tinted-header',
    frameStyle: 'rounded-card',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
    compact: true,
  },
  {
    id: 'classic-cash-memo',
    name: '31. Classic Cash Memo',
    category: 'Compact / A5 & Retail',
    badge: 'Retail',
    description: 'Compact double-frame centered bill ideal for retail counters',
    headerLayout: 'double-border',
    tableStyle: 'ruled-ledger',
    frameStyle: 'double-frame',
    fontFamily: 'serif',
    paperTint: '#FDFCF8',
    compact: true,
  },
  {
    id: 'eco-ink-saver',
    name: '32. Eco Ink-Saver Crisp',
    category: 'Compact / A5 & Retail',
    badge: 'Eco Print',
    description: 'Ultra-low ink usage with left-stripe accent and hairline dividers',
    headerLayout: 'left-stripe',
    tableStyle: 'minimal-lines',
    frameStyle: 'left-accent-bar',
    fontFamily: 'sans',
    paperTint: '#FFFFFF',
    compact: true,
  },
];

export function getInvoiceTemplateById(id?: string): InvoiceTemplateSpec {
  return INVOICE_TEMPLATES.find((t) => t.id === id) || INVOICE_TEMPLATES[0];
}

export function getInvoiceAccentById(id?: string): InvoiceAccentPalette {
  const normalized = id === 'parrot-green' ? 'light-green' : id;
  return INVOICE_ACCENT_PALETTES.find((a) => a.id === normalized) || INVOICE_ACCENT_PALETTES[0];
}

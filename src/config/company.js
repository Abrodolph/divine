/**
 * Fallback for printed documents while a company hasn't filled in Admin
 * Control → Company details (table org_settings, which always wins). Kept
 * deliberately generic: this app serves many companies, so nothing here may
 * name one of them. The challan footer defaults to "For <company name>"
 * (see AppDataContext).
 */
export const COMPANY = {
  name: '',
  tagline: '',
  address: '',
  phone: '',
  email: '',
  gstin: '',
  challan_terms: [
    'E. & O.E',
    'Goods Once Sold will not be taken back',
  ].join('\n'),
  challan_jurisdiction: '',
  challan_tools_note: '',
  challan_footer: '',
};

/**
 * Printed and exported documents carry this line so nobody treats an unsigned
 * copy — a draft payslip, a half-finished attendance register — as final.
 */
export const SAMPLE_NOTICE =
  'NOTE: ABOVE DATA IS SAMPLE ONLY AND NOT FINAL UNTILL SIGNED BY OWNER / AUTHORISED SIGNATORY';

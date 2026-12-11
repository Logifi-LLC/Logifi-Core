/** Pricing page FAQ copy (also used for FAQPage JSON-LD). */
export const PRICING_PAGE_FAQ = [
  {
    question: 'Is Logifi free?',
    answer:
      'Yes. The core logbook is free: logging flights, totals, history, currency tracking, and export. Autofi, the schedule import for Republic pilots, is included and free while it is in public beta. The only paid piece is Digifi, which uses credits to scan paper logbook pages.',
  },
  {
    question: 'How do Digifi credits work?',
    answer:
      'Every account starts with 10 free Digifi pages, granted once. One credit covers one page (the left and right sides of the paper book). The credit is charged when the right-page scan is saved. The left page alone is not charged. A single-page scan uses one credit when that scan is saved. Re-scanning a page that was already charged is always free. If a scan fails, no credit is used. A credit is used once the scan result is saved, even if you do not import it.',
  },
  {
    question: 'What logbooks can I import?',
    answer:
      'You can bring in a ForeFlight Logbook CSV, a LogTen Pro export, a MyFlightbook UTF-8 CSV, or a spreadsheet saved as CSV with a header row. Logifi shows a preview so you can review the entries before they go into your book.',
  },
  {
    question: 'Is there an iPhone app?',
    answer:
      'Both. The web app is at www.logifi.io. The iOS app has been on the App Store since September 2026. You can log, scan, and edit offline; changes sync when you are back online.',
  },
] as const
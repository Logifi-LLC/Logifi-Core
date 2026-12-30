/**
 * In-app product changelog. Add a new entry (newest first) when shipping features.
 * Dashboard teaser and Settings → Updates both read from this list.
 */
export type ProductUpdate = {
  id: string
  date: string
  title: string
  /** Short line under the title (e.g. "Paper logbook scanning") */
  tagline?: string
  summary: string
  bullets: string[]
}

export const PRODUCT_UPDATES: ProductUpdate[] = [
  {
    id: '2026-12-flight-map-1-2-0',
    date: '2026-12-30',
    title: 'Flight Map and a big cleanup',
    tagline: "See every route you've flown",
    summary: 'A new Flight Map, sharper ACARS scans, and a long list of fixes.',
    bullets: [
      'New Flight Map shows your flights on a globe, colored like your logbook entries.',
      'ACARS Scan now reads the flight number and date from the right line.',
      'Instrument currency counts your recent approaches correctly, and an instrument checkride restores it.',
      "FLICA imports keep the right year across New Year's.",
      'Times from imports and LogTen stay exact to the minute.',
      'If you edit a flight on two devices, Logifi asks before overwriting.',
    ],
  },
  {
    id: '2026-12-exact-minute-times',
    date: '2026-12-15',
    title: 'Exact minute times',
    tagline: '1:56 stays 1:56',
    summary: 'ACARS scans and typed times save to the minute without a rounding warning.',
    bullets: [
      'Fixed a warning that asked you to round scanned ACARS times to a tenth. 1:26 stays 1:26.',
      'Quick edits on the logbook now save total time to the exact minute too.',
    ],
  },
  {
    id: '2026-12-acars-scan',
    date: '2026-12-13',
    title: 'ACARS Scan',
    tagline: 'Snap the ACARS page, get the flight',
    summary: 'On iPhone, scan the ACARS OOOI page and Logifi fills in your new entry.',
    bullets: [
      'Tap Scan ACARS on a new entry and take a photo of the MCDU. The text is read on your phone, even offline.',
      'Logifi fills in the times and flight details it can read, then adds the tail and type when you are online.',
      'Set Default flight role in Settings to prefill PIC or SIC time.',
      'Typed and OOOI times now save exactly to the minute, so 1:57 stays 1:57.',
      'Check every scanned entry before you save.',
    ],
  },
  {
    id: '2026-12-connections',
    date: '2026-12-08',
    title: 'Connections and cleaner backups',
    tagline: 'See everything you are connected to',
    summary:
      'A new Connections tab shows what Logifi is linked to, and Data and sync is simpler.',
    bullets: [
      'New Connections tab in Settings shows FLICA, Claude, and ChatGPT with a Connected or Not connected badge. Tap one that is not connected for setup steps.',
      'Data and sync is reorganized into Sync, Import, Backup and export, and Reports. One Download backup button, with an option to include images and files.',
      'OOOI hours show as H:MM, and totals add up exactly.',
    ],
  },
  {
    id: '2026-11-autofi-airlines',
    date: '2026-11-24',
    title: 'Autofi for more FLICA airlines',
    tagline: 'Same import, more airlines',
    summary:
      'Autofi can connect to other FLICA airlines. Republic stays verified. The rest are beta until a pilot confirms the schedule page.',
    bullets: [
      'Pick your airline when you connect FLICA.',
      'Republic (RJET) is unchanged.',
      'Other airlines are beta. Review every leg before import.',
    ],
  },
  {
    id: '2026-11-print-backup',
    date: '2026-11-15',
    title: 'Print, backup, and smarter time tracking',
    tagline: 'Print, back up, and watch your limits',
    summary:
      'Print your logbook, back up everything, and keep a closer eye on your limits.',
    bullets: [
      'Print your logbook or download it as a PDF, plus an 8710 PDF.',
      'Full backup ZIP with your entries, signatures, and any Digifi photos still on file, and you can restore from it.',
      'FAR 117 flight-time lookbacks show as a quiet dot by the UTC clock. Turn it on in Settings.',
      'Currency is now tracked separately by category, class, and type.',
      'OOOI times are stored in Zulu, and the Local/Zulu button converts the times for you.',
      'UI updates.',
      'Also since August: Logbook check for whole-logbook errors, a totals report with calendar windows, a Full or Quick entry form, landing counts, correct night time across UTC midnight, Digifi scan upgrades and referrals, and Autofi actual block times from FlightAware.',
    ],
  },
  {
    id: '2026-08-autofi',
    date: '2026-08-17',
    title: 'Autofi',
    tagline: 'Airline schedule → logbook',
    summary:
      'Public beta with Republic (RJET). Connect FLICA and import scheduled legs into your logbook. Preview before import; duplicates are skipped.',
    bullets: [
      'Republic (RJET) FLICA only for now.',
      'Connect FLICA in Settings.',
      'Pick a date range, preview legs, then import.',
      'Included free with the core logbook.',
    ],
  },
  {
    id: '2026-06-welcome-credits',
    date: '2026-06-25',
    title: 'Welcome Digifi spreads',
    tagline: 'Your first 10 spreads are on us',
    summary:
      'Every new account includes 10 free Digifi spreads so you can try paper scanning, build your aircraft catalog, and see Digifi improve as you import.',
    bullets: [
      'Your first 10 spreads are on us—no purchase required to get started.',
      'Corrections you make before import help future scans recognize your tails and aircraft.',
      'Re-scanning the same spread never uses another credit.',
    ],
  },
  {
    id: '2026-06-digifi',
    date: '2026-06-03',
    title: 'Digifi',
    tagline: 'Paper logbook scanning',
    summary: 'Scan handwritten logbook spreads with your phone or camera and import into your digital logbook.',
    bullets: [
      'Upload photos of left and right logbook pages; AI transcribes entries for you to review and edit.',
      'Pay-per-spread credits—1 credit covers one full spread (left + right pages).',
      'Mobile capture link lets you photograph pages on your phone and finish on desktop.',
    ],
  },
  {
    id: '2026-05-add-pages',
    date: '2026-05-15',
    title: 'Add pages — multi-page logbook spreads',
    summary: 'Build custom logbook pages with flexible layouts for printing and import.',
    bullets: [
      'Add rows, choose columns, and use two-page layout for left/right printing.',
      'Import scanned or typed entries into your main logbook when ready.',
    ],
  },
  {
    id: '2026-04-dashboard-ui',
    date: '2026-04-01',
    title: 'Upgraded dashboard UI',
    summary: 'Refined dashboard experience across light and dark mode.',
    bullets: [
      'Cleaner totals overview and logbook section styling.',
      'Improved readability and contrast in both themes.',
    ],
  },
]

export function formatProductUpdateDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

/**
 * Crawlable text for marketing pages whose Vue templates stay as designed.
 * The document hook injects this into the empty SPA shell. Client JS then
 * replaces #__nuxt, so the visible page is unchanged.
 * Wording matches the page templates. Do not add claims that are not on the page.
 */
export const MARKETING_SHELL_BODIES: Record<string, string> = {
  '/': `# The airline pilot logbook.

Free · Open source

Built for 121 CA and FO flying: pairings, legs, and hours that match the job.

Built by a Republic captain who got tired of the alternatives.

Start your free logbook

## How hours get in

## Autofi

Pulls your pairings into the book so you're not typing after a trip. Free while in beta.

[Airline pilot logbook app](https://www.logifi.io/airline-pilot-logbook-app)

[See Autofi](https://www.logifi.io/integrations)

## Digifi

Photograph your own paper logbook pages, review the entries, and import them into Logifi. Credits for scans.

[See how Digifi works](https://www.logifi.io/digifi)

[How to digitize a paper logbook](https://www.logifi.io/how-to-digitize-a-paper-pilot-logbook)

[Paper logbook conversion](https://www.logifi.io/paper-logbook-conversion)

## Import

Bring an existing digital logbook with you.

[Import ForeFlight or LogTen](https://www.logifi.io/import-foreflight-logten-logbook)

## Your hours, the moment you open the app.

TOTALS

All time, PIC, night, instrument, and landings sit on the first screen, with 90 day, night, and IFR currency right underneath. Customize which totals you see.

## Every entry is color coded by where it came from.

ENTRIES

Each entry's time is colored by source: typed in, imported, scanned from paper with Digifi, or auto logged by Autofi or a connected app.

- Blue: typed in by hand
- Red: imported from another logbook
- Green: scanned from paper with Digifi
- Amber: auto logged by Autofi or a connected app

Autofi is in public beta for Republic pilots.

## Totals for any stretch you need.

TOTALS REPORT

Choose last 30 days through all time. See grand total, category and class, and aircraft type. Copy or export CSV when you need the numbers with you.

## Your aircraft, airports, and crew, kept for you.

CATALOG

The catalog grows from saved entries and Digifi imports, so you stop retyping the same things.

## Built around AC 120-78B and Part 61.

RECORDKEEPING

Revision history, tamper protection, signer identity, electronic signatures, and secured archival, on one screen. Part 61 recordkeeping is right beside it.

## What the book is

One professional logbook for airline flying. Totals, history, export when you need it. Questions about pricing, imports, or Digifi? [See the FAQ](https://www.logifi.io/faq).
`,

  '/pricing': `# The logbook is free.

Pricing

Autofi is included while it is in public beta. Digifi uses credits if you are coming off a paper book.

## Logifi

The airline pilot logbook, at no charge.

$0

No charge for the core logbook.

- Logging, totals, history, currency tracking, and export
- Autofi schedule import included during public beta, for Republic pilots via FLICA
- Import ForeFlight, LogTen, MyFlightbook, or CSV
- iPhone and web, with offline editing that syncs later
- Form 8710 PDF, plus CSV and PDF export

Start free

[Get it on the App Store](https://apps.apple.com/us/app/logifi-pilot-logbook/id6786842277)

## Digifi

10 pages free

Scan paper pages, then review before they go into your book.

$0.50

per page after 10 free

or $0.40 with Bitcoin Lightning

~$50 per 1,000 hours

- First 10 pages free
- Then $0.50 a page by card, or $0.40 with Bitcoin Lightning
- You review every cell before anything is imported
- Re-scanning a page that was already charged is free
- Works on iPhone and the web

[See how Digifi works](https://www.logifi.io/digifi)

## New here?

## Is Logifi free?

Yes. The core logbook is free: logging flights, totals, history, currency tracking, and export. Autofi, the schedule import for Republic pilots, is included and free while it is in public beta. The only paid piece is Digifi, which uses credits to scan paper logbook pages.

## How do Digifi credits work?

Every account starts with 10 free Digifi pages, granted once. One credit covers one page (the left and right sides of the paper book). The credit is charged when the right-page scan is saved. The left page alone is not charged. A single-page scan uses one credit when that scan is saved. Re-scanning a page that was already charged is always free. If a scan fails, no credit is used. A credit is used once the scan result is saved, even if you do not import it.

## What logbooks can I import?

You can bring in a ForeFlight Logbook CSV, a LogTen Pro export, a MyFlightbook UTF-8 CSV, or a spreadsheet saved as CSV with a header row. Logifi shows a preview so you can review the entries before they go into your book.

## Is there an iPhone app?

Both. The web app is at www.logifi.io. The iOS app has been on the App Store since September 2026. You can log, scan, and edit offline; changes sync when you are back online.

[Read the FAQ](https://www.logifi.io/faq)
`,

  '/digifi': `# Scan your paper logbook

First 10 pages free

Photograph your logbook pages. Digifi transcribes them for you to review and send to the logbook you already use.

LogTen, ForeFlight, MyFlightbook, Logifi

Start Scanning

[How to digitize a paper logbook](https://www.logifi.io/how-to-digitize-a-paper-pilot-logbook)

## What it costs to digitize a paper logbook

A 1,000 hour paper logbook is about 100 pages.

## Digifi

about $50

Done on your phone, and your logbook never leaves your hands.

Your first 10 pages are free. After that it's 50 cents a page, and you review every entry before it saves.

[Paper logbook conversion](https://www.logifi.io/paper-logbook-conversion)

## How Digifi Works

Photograph, transcribe, review

## Photograph Pages

Take photos of your paper logbook pages. Flat, bright, and in frame work best.

## AI Transcription

Digifi extracts flight entries from the photos.

## Review & Send

Check every cell, then send the flights to your logbook.

Credits are 10 pages free, then $0.50 per page. [See Pricing](https://www.logifi.io/pricing).
`,

  '/plat': `# Your paper logbook, handled

Done-for-you digitization

Plat is done-for-you paper logbook digitization on top of Digifi. I digitize your pages with Digifi, check them against your page totals, and you get a clean Logifi book plus exports.

$2.50 / page. One logbook page (left and right sides).

## How to send your pages

Upload photos from your phone or computer in the Plat Portal. Follow live status as each page is digitized and verified. Your physical logbook stays with you.

## What you get

Done-for-you paper logbook digitization using Digifi with page-total checks, Logifi digital logbook access, a guide for connecting your logbook to AI plus a prompt library, structured data export, and a quick feedback check-in once your book is delivered.

## Request Plat

Name, email, and estimated pages. I reply with Plat Portal access and a target date. Prefer email? info@logifi.io.

## Common questions

How long does Plat take? About a week for most books once I have your pages, with a clear target date before work starts.

Unreadable lines are flagged; I can send you a quick photo of a line to confirm before it hits your totals.

Upload photos from your phone or computer in the Plat Portal. Follow live status as each page is digitized and verified.
`,

  '/integrations': `# Integrations

Logifi connects to external services for logbook import and paper-to-digital scanning.

[Airline schedule](https://www.logifi.io/integrations#schedule)

[Google Gemini (Digifi)](https://www.logifi.io/integrations#gemini)

## Airline schedule import

Public beta

Republic pilots via FLICA.

Connect FLICA in Settings, pick a date range, and review the legs before they import.

For record-keeping only, not flight planning or dispatch.

## Google Gemini

Powers Digifi paper logbook scanning.

Gemini reads your page photos; you review every entry before import.

Scan images are deleted within 48 hours, and airline credentials are never sent to any AI provider.

10 free pages, then see [Pricing](https://www.logifi.io/pricing).

[How to digitize a paper logbook](https://www.logifi.io/how-to-digitize-a-paper-pilot-logbook)

[Privacy Policy](https://www.logifi.io/privacy)

[Data sources](https://www.logifi.io/data-sources)
`,

  '/developers': `# Open Source

Logifi-Core is open source. View the repo, report issues, or contribute.

## GitHub Repository

View source code, report issues, and submit pull requests.

[GitHub Repository](https://github.com/Logifi-LLC/Logifi-Core)

## Contributing Guide

Learn how to contribute to the project and what we accept.

[Contributing Guide](https://github.com/Logifi-LLC/Logifi-Core/blob/main/CONTRIBUTING.md)

## License

Apache 2.0 License - free to use, modify, and distribute.

[License](https://github.com/Logifi-LLC/Logifi-Core/blob/main/LICENSE)

## Code of Conduct

Our community guidelines for a welcoming environment.

[Code of Conduct](https://github.com/Logifi-LLC/Logifi-Core/blob/main/CODE_OF_CONDUCT.md)

## Contributor License Agreement

Review and sign the CLA to contribute.

[Contributor License Agreement](https://www.logifi.io/images/ICLA.pdf)

## Built With

Nuxt 4, Vue 3, TypeScript, Tailwind CSS
`,

  '/feedback': `# Feedback

Report bugs, suggest features, or share feedback.

Type: Bug, Feature request, or Other.

Subject. Message. Email (optional).

Send feedback

[Join Community](https://discord.gg/hBaDkNt2ev)
`,

  '/data-sources': `# Data sources & third-party APIs

How Logifi uses external services for schedule import and Digifi scanning.

## Airline schedule (FLICA)

Autofi is in public beta. Republic is verified. Other FLICA airlines are beta.

If you choose to connect FLICA, you provide your airline portal credentials in Logifi. Our server stores an encrypted copy associated with your Logifi user account and uses it only to fetch your schedule for logbook import. Credentials are not exposed to the browser after connect.

Schedule enrichment may use third-party flight data APIs. We do not send your FLICA password to AI or LLM providers.

To remove imported flights, use Logifi’s logbook tools. To revoke the FLICA connection and delete stored credentials, you can disconnect your account below.

[Airline pilot logbook app](https://www.logifi.io/airline-pilot-logbook-app)

Sign in to manage your FLICA connection.

## Digifi (paper logbook scanning)

If you use Digifi on Start Scanning ([/logbook-builder](https://www.logifi.io/logbook-builder)), you upload photos of your paper logbook. Our server sends those images and extracted text to Google Gemini to transcribe entries into the builder grid. You review and edit before importing into your digital logbook.

Scan images are kept in private storage and deleted within 48 hours. We do not send airline portal credentials to Gemini or any other AI provider.

[How to digitize a paper logbook](https://www.logifi.io/how-to-digitize-a-paper-pilot-logbook)

## Other services

Authentication and primary database storage use Supabase. Hosting and analytics may use Vercel. See our [Privacy Policy](https://www.logifi.io/privacy) for details.
`,

  '/privacy': `# Privacy Policy

Effective: April 16, 2026 · Last updated: October 8, 2026

This policy describes how Logifi collects, uses, and protects your information.

## 1. Who We Are

Logifi is operated by Logifi LLC. For privacy questions, contact us at info@logifi.io.

## 2. What We Collect

We collect information you provide when you create an account (such as email address and, if you choose, name), and the flight log and related data you enter into the Service (flights, aircraft, times, etc.). We may also collect device and usage information (e.g., browser type, how you use the app) to operate and improve the Service.

We use Supabase for authentication and to store your account and logbook data in the cloud. Supabase's handling of data is governed by their own privacy and security practices.

When you use our website, we collect analytics data (e.g., page views, performance metrics) through our hosting provider Vercel (Vercel Analytics). This helps us understand how the Service is used and improve it. See Section 9 for more on cookies and analytics.

## 3. How We Use It

We use your information to provide, secure, and improve the Service; to communicate with you about your account or the Service; and as described below regarding aggregated and de-identified data.

## 4. Aggregated and De-Identified Data

We may create aggregated and de-identified data from logbook and usage data (e.g., flight hours, aircraft types, routes, dates, patterns). This data does not include names, email addresses, or other direct identifiers and is not reasonably capable of identifying you.

We may use and share this aggregated, de-identified data to help other companies (e.g., insurers, training providers, industry analysts) make informed decisions and for industry insights. By using the Service, you consent to this use.

## 5. Who We Share Data With

We share data with Supabase (and their subprocessors) as necessary to provide the Service. We use Vercel for hosting and analytics; analytics data (e.g., page views, performance metrics) is processed by Vercel in accordance with their privacy policy. We may share aggregated, de-identified data as described in Section 4. We do not sell your personal information. We may disclose information if required by law or to protect our rights, safety, or property.

## 6. Optional airline schedule connection

If you connect FLICA, our servers store encrypted portal credentials associated with your Logifi account and use them only to retrieve your schedule for logbook import. We do not send those credentials to third-party AI providers.

To remove stored credentials, disconnect FLICA in Settings or on the Data sources page.

See also [Data sources & third-party APIs](https://www.logifi.io/data-sources).

## 6a. Digifi (paper logbook scanning)

If you use Digifi on Start Scanning, you upload photos of your paper logbook. Our servers send those images to Google Gemini to transcribe entries into the builder grid. You review and edit before importing. Scan images are retained in private storage, then deleted within 48 hours. Airline portal credentials are not sent to AI providers.

## 7. Retention

We retain your account and logbook data for as long as your account is active and as needed to provide the Service and comply with legal obligations. If you delete your account, we will delete or anonymize your personal data in accordance with our internal policies. Aggregated, de-identified data may be retained for longer periods.

## 8. Security

We use reasonable technical and organizational measures to protect your data against unauthorized access, loss, or alteration. No method of transmission or storage is 100% secure; we cannot guarantee absolute security.

## 9. Your Rights

Depending on where you live, you may have the right to access, correct, delete, or export your personal data, or to object to or restrict certain processing. To permanently delete your Logifi account and associated personal data, open the app or website, go to Settings → Account → Delete account, and confirm. Deletion is self-serve and does not require contacting support. For other privacy requests, contact us at info@logifi.io.

If you are in the European Economic Area or the UK, you may have additional rights under applicable data protection laws, including the right to lodge a complaint with a supervisory authority.

## 10. Cookies and Similar Technologies

We use essential and session-related cookies and similar technologies necessary to operate the Service (e.g., authentication). We also use Vercel Analytics to collect usage data (e.g., page views, Web Vitals) to understand how the Service is used and to improve performance. Vercel Analytics is designed to be privacy-friendly and may use first-party cookies or similar technologies; you can learn more at Vercel's privacy documentation. If we add additional analytics or non-essential technologies in the future, we will update this policy and, where required by law, obtain your consent.

## 11. Changes

We may update this Privacy Policy from time to time. We will post the updated policy on this page and update the "Last updated" date. Your continued use of the Service after changes constitutes acceptance of the revised policy.

For material changes that affect how we use your personal data, we will notify you by email or through the Service where reasonably possible.

## 12. Contact

Questions about privacy or this policy? Contact us at info@logifi.io.
`,

  '/terms': `# Terms of Service

Effective: February 21, 2025 · Last updated: 2026-10-08

Please read these terms carefully before using Logifi.

## 1. Acceptance

By accessing or using Logifi ("Service"), you agree to be bound by these Terms of Service and our [Privacy Policy](https://www.logifi.io/privacy). If you do not agree, do not use the Service.

## 2. Description of Service

Logifi is a digital flight logbook and related features designed to help pilots maintain FAA-compliant records. We may add, change, or discontinue features with notice where appropriate.

## 3. Account and Eligibility

You must provide accurate information when creating an account. You are responsible for keeping your account credentials secure and for all activity under your account.

You must be at least 13 years of age (or the minimum age in your jurisdiction) to use the Service.

## 4. Use of Service

You agree to use the Service only for lawful purposes and in accordance with these Terms. You may not misuse the Service, attempt to gain unauthorized access to our systems or other users' data, or use the Service in any way that could harm us or others.

## 5. Data and Analytics

We may use aggregated, de-identified data (as described in our [Privacy Policy](https://www.logifi.io/privacy)) for product improvement and to provide industry insights to partners and other companies. By using the Service, you accept this use.

## 6. Fees and Payment

The logbook is free. Digifi scanning is a paid feature, bought as credits. Prices are on the [Pricing](https://www.logifi.io/pricing) page. By purchasing, you agree to the price and payment terms shown at checkout.

## 7. Digifi credits

Digifi credits are a one-time purchase. They are not a subscription and do not auto-renew.

One credit covers one two-page spread: the left page and the right page. That credit is charged once, after the right-page scan is saved. The left page alone is not charged. A single-page scan uses one credit when that scan is saved. Scanning a spread that was already charged does not use another credit. If a scan fails, or the result is not saved, no credit is charged.

Credits have no cash value and are not transferable.

Digifi uses AI to read your pages. You must review the results before you import them.

Each account is granted 10 Digifi credits once, at no charge.

**DRAFT:** Apple purchases are refunded through Apple. For card or Lightning purchases, contact info@logifi.io.

## 8. Termination

You may stop using the Service at any time. We may suspend or terminate your access if you breach these Terms or for other operational or legal reasons.

Upon termination, you may export your data as provided in the Service. We may retain data as described in our Privacy Policy.

## 9. Disclaimers

THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED. WE DO NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED, ERROR-FREE, OR FREE OF HARMFUL COMPONENTS. YOU USE THE SERVICE AT YOUR OWN RISK.

## 10. Limitation of Liability

TO THE MAXIMUM EXTENT PERMITTED BY LAW, LOGIFI (AND ITS AFFILIATES, OFFICERS, EMPLOYEES, AND AGENTS) SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS, DATA, OR GOODWILL, ARISING FROM YOUR USE OF THE SERVICE. OUR TOTAL LIABILITY SHALL NOT EXCEED THE AMOUNT YOU PAID US IN THE TWELVE (12) MONTHS BEFORE THE CLAIM AROSE, OR ONE HUNDRED DOLLARS ($100), WHICHEVER IS GREATER.

## 11. Governing Law and Disputes

These Terms are governed by the laws of the United States and the State of Delaware, without regard to conflict of law principles. Any dispute arising from these Terms or the Service shall be resolved in the courts located in Delaware.

## 12. Changes

We may update these Terms from time to time. We will post the updated Terms on this page and update the "Last updated" date. Your continued use of the Service after changes constitutes acceptance of the revised Terms.

For material changes, we will notify you by email or through the Service where reasonably possible.

## 13. Third-party logbook import (airline schedule)

Logifi may offer an optional connection to your airline schedule portal (FLICA) so you can preview and import flights into your logbook. This connection is in public beta. Republic is verified. Other FLICA airlines are beta. Imported schedule data is for logbook record-keeping only and is not used for flight planning, dispatch, or operational decision-making.

Additional detail: [Data sources & third-party APIs](https://www.logifi.io/data-sources).

## 14. Contact

Questions about these Terms? Contact us at info@logifi.io.
`,
}

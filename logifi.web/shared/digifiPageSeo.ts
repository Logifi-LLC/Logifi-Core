/** Digifi marketing page HowTo steps (wording matches /digifi). */
export const DIGIFI_HOW_TO_STEPS = [
  {
    name: 'Photograph Pages',
    text: 'Take photos of your paper logbook pages. Flat, bright, and in frame work best.',
  },
  {
    name: 'AI Transcription',
    text: 'Digifi extracts flight entries from the photos.',
  },
  {
    name: 'Review & Import',
    text: 'Check every cell before importing to your digital logbook or exporting.',
  },
] as const

/** How-to digitize guide HowTo steps (wording matches the article). */
export const DIGITIZE_GUIDE_HOW_TO_STEPS = [
  {
    name: 'Photograph the pages',
    text: 'Lay the book flat. Get the whole page in frame. Bright, even light works better than a fancy camera. Shadows, curled bindings, and cropped columns are where entries get missed or split.',
  },
  {
    name: 'Transcription',
    text: 'Digifi sends the scan images to Google Gemini to pull flight entries into a review grid. Before your first scan, Logifi asks you to confirm that the photos will be sent for that step. Airline portal credentials and schedule tokens are not sent to Gemini or any other AI provider. Scan images are kept in private storage and deleted within 48 hours.',
  },
  {
    name: 'Review, then import',
    text: 'Check every cell before the flights go into your digital logbook. You can also export from that review instead of importing right away. This is the step that makes the book yours. Do not skip it.',
  },
] as const
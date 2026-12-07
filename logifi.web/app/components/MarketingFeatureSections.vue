<template>
  <div>
    <section
      v-for="feature in features"
      :key="feature.id"
      :aria-labelledby="`feature-${feature.id}`"
      class="relative bg-[#0a0e1a] py-[72px] font-quicksand lg:py-28"
    >
      <div class="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
        <div :class="feature.phoneOnLeft ? 'lg:order-2' : undefined" class="w-full max-w-[520px]">
          <p class="text-xs font-bold uppercase tracking-[0.18em] text-[#93c5fd] lg:text-[13px]">
            {{ feature.eyebrow }}
          </p>
          <h2
            :id="`feature-${feature.id}`"
            class="mt-3 text-[28px] font-bold leading-[1.15] text-[#f3f4f6] lg:text-[44px]"
          >
            {{ feature.headline }}
          </h2>
          <p class="mt-4 text-base font-medium leading-[1.55] text-[#9fb0cc] lg:text-[18px]">
            {{ feature.body }}
          </p>
          <ul v-if="feature.key" class="mt-6 space-y-2">
            <li
              v-for="item in feature.key"
              :key="item.label"
              class="flex items-center gap-3 text-base font-medium leading-[1.55] text-[#9fb0cc] lg:text-[18px]"
            >
              <span class="size-3 shrink-0 rounded-full" :class="item.dotClass" aria-hidden="true" />
              {{ item.label }}
            </li>
          </ul>
          <p v-if="feature.note" class="mt-4 text-sm leading-[1.55] text-[#7f8fab]">
            {{ feature.note }}
          </p>
        </div>
        <div
          class="flex justify-center"
          :class="feature.phoneOnLeft ? 'lg:order-1 lg:justify-start' : 'lg:justify-end'"
        >
          <picture class="block w-[280px] max-w-full lg:w-[420px]">
            <source :srcset="feature.webp" type="image/webp" />
            <img
              :src="feature.png"
              :alt="feature.alt"
              width="976"
              height="1982"
              loading="lazy"
              decoding="async"
              class="h-auto w-full"
            />
          </picture>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
type ColorKeyItem = {
  label: string
  dotClass: string
}

type FeatureSection = {
  id: string
  eyebrow: string
  headline: string
  body: string
  webp: string
  png: string
  alt: string
  phoneOnLeft: boolean
  key?: ColorKeyItem[]
  note?: string
}

const entryKey: ColorKeyItem[] = [
  { label: 'Blue: typed in by hand', dotClass: 'bg-blue-400' },
  { label: 'Red: imported from another logbook', dotClass: 'bg-red-400' },
  { label: 'Green: scanned from paper with Digifi', dotClass: 'bg-green-400' },
  { label: 'Amber: auto logged by Autofi or a connected app', dotClass: 'bg-amber-400' },
]

const features: FeatureSection[] = [
  {
    id: 'totals',
    eyebrow: 'TOTALS',
    headline: 'Your hours, the moment you open the app.',
    body: 'All time, PIC, night, instrument, and landings sit on the first screen, with 90 day, night, and IFR currency right underneath. Customize which totals you see.',
    webp: '/images/section-totals.webp',
    png: '/images/section-totals.png',
    alt: 'iPhone showing the Logifi Totals Overview: 3411.4 total hours, 2183.1 PIC, 432.0 night, 239.7 instrument, 1230 landings, with 90 day, night and IFR currency chips below.',
    phoneOnLeft: false,
  },
  {
    id: 'entries',
    eyebrow: 'ENTRIES',
    headline: 'Every entry is color coded by where it came from.',
    body: "Each entry's time is colored by source: typed in, imported, scanned from paper with Digifi, or auto logged by Autofi or a connected app.",
    webp: '/images/section-entries.webp',
    png: '/images/section-entries.png',
    alt: 'iPhone showing a Logifi logbook entry list with PIC legs on ERJ-170/175. Flight times are shown in blue, which means those entries were typed in by hand.',
    phoneOnLeft: true,
    key: entryKey,
    note: 'Autofi is in public beta for Republic pilots.',
  },
  {
    id: 'report',
    eyebrow: 'TOTALS REPORT',
    headline: 'Totals for any stretch you need.',
    body: 'Choose last 30 days through all time. See grand total, category and class, and aircraft type. Copy or export CSV when you need the numbers with you.',
    webp: '/images/section-report.webp',
    png: '/images/section-report.png',
    alt: 'iPhone showing a Logifi Totals report for the last 90 days, with Grand total, Airplane MEL, and ERJ-170/175 breakdowns, plus Copy and CSV buttons.',
    phoneOnLeft: false,
  },
  {
    id: 'catalog',
    eyebrow: 'CATALOG',
    headline: 'Your aircraft, airports, and crew, kept for you.',
    body: 'The catalog grows from saved entries and Digifi imports, so you stop retyping the same things.',
    webp: '/images/section-catalog.webp',
    png: '/images/section-catalog.png',
    alt: 'iPhone showing the Logifi Logbook Catalog, with an Aircraft Library, Airports Visited, and a Crew and Instructors section.',
    phoneOnLeft: true,
  },
  {
    id: 'compliance',
    eyebrow: 'RECORDKEEPING',
    headline: 'Built around AC 120-78B and Part 61.',
    body: 'Revision history, tamper protection, signer identity, electronic signatures, and secured archival, on one screen. Part 61 recordkeeping is right beside it.',
    webp: '/images/section-compliance.webp',
    png: '/images/section-compliance.png',
    alt: 'iPhone showing the Logifi Compliance screen with the AC 120-78B tab, six items marked complete, and 6/6 Complete.',
    phoneOnLeft: false,
  },
]
</script>

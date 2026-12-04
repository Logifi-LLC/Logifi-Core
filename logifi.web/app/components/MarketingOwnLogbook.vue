<template>
  <section
    aria-labelledby="own-logbook-heading"
    class="relative z-10 bg-[#0a0e1a] py-16 font-quicksand lg:py-28"
  >
    <div class="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
      <div class="text-center">
        <p class="text-xs font-semibold uppercase tracking-[0.2em] text-[#93c5fd]">
          FROM MY OWN LOGBOOK
        </p>
        <h2
          id="own-logbook-heading"
          class="mt-4 text-4xl font-bold leading-tight text-gray-100 lg:text-[56px] lg:leading-[1.1]"
        >
          This is my actual logbook
        </h2>
        <p class="mx-auto mt-6 max-w-[700px] text-[21px] leading-relaxed text-[#aebbd4]">
          These are screens from my own book, not a demo. Your totals, every entry, and the recordkeeping behind it.
        </p>
      </div>

      <ul class="mt-12 grid grid-cols-1 gap-12 sm:mt-16 sm:grid-cols-3 sm:gap-6 lg:gap-14">
        <li v-for="screen in screens" :key="screen.png" class="min-w-0 text-center sm:text-left">
          <picture class="mx-auto block w-full max-w-[320px] sm:mx-0 sm:max-w-[413px]">
            <source :srcset="screen.webp" type="image/webp" />
            <img
              :src="screen.png"
              :alt="screen.alt"
              width="827"
              height="1399"
              loading="lazy"
              decoding="async"
              class="h-auto w-full"
            />
          </picture>
          <h3 class="mt-4 text-[22px] font-bold text-gray-100">
            {{ screen.title }}
          </h3>
          <p class="mt-2 text-base leading-relaxed text-gray-300">
            {{ screen.text }}
          </p>
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
type LogbookScreen = {
  title: string
  text: string
  webp: string
  png: string
  alt: string
}

const screens: LogbookScreen[] = [
  {
    title: 'Totals, up front',
    text: 'All time totals the moment you open the app, with 90 day, night and IFR currency right underneath.',
    webp: '/images/logifi-totals-framed.webp',
    png: '/images/logifi-totals-framed.png',
    alt: 'iPhone showing the Logifi Totals Overview: 3411.4 total hours, 2183.1 PIC, 432.0 night, 239.7 instrument, 1230 landings, with 90 day, night and IFR currency chips below.',
  },
  {
    title: 'Every entry, color coded',
    text: "Each entry's time is colored by where it came from: typed in, imported, scanned from paper with Digifi, or auto logged with Autofi.",
    webp: '/images/logifi-entries-framed.webp',
    png: '/images/logifi-entries-framed.png',
    alt: 'iPhone showing a Logifi logbook entry list with PIC legs on ERJ-170/175. Flight times are shown in blue, which means those entries were typed in by hand.',
  },
  {
    title: 'Compliance on one screen',
    text: 'Built around AC 120-78B and Part 61 recordkeeping.',
    webp: '/images/logifi-compliance-framed.webp',
    png: '/images/logifi-compliance-framed.png',
    alt: 'iPhone showing the Logifi Compliance screen with the AC 120-78B tab, six items marked complete, and 6/6 Complete.',
  },
]
</script>

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MarketingFeatureSections from '../../app/components/MarketingFeatureSections.vue'

const features = [
  {
    eyebrow: 'TOTALS',
    headline: 'Your hours, the moment you open the app.',
    body: 'All time, PIC, night, instrument, and landings sit on the first screen, with 90 day, night, and IFR currency right underneath. Customize which totals you see.',
    webp: '/images/section-totals.webp',
    png: '/images/section-totals.png',
    alt: 'iPhone showing the Logifi Totals Overview: 3411.4 total hours, 2183.1 PIC, 432.0 night, 239.7 instrument, 1230 landings, with 90 day, night and IFR currency chips below.',
    phoneOnLeft: false,
  },
  {
    eyebrow: 'ENTRIES',
    headline: 'Every entry is color coded by where it came from.',
    body: "Each entry's time is colored by source: typed in, imported, scanned from paper with Digifi, or auto logged by Autofi or a connected app.",
    webp: '/images/section-entries.webp',
    png: '/images/section-entries.png',
    alt: 'iPhone showing a Logifi logbook entry list with PIC legs on ERJ-170/175. Flight times are shown in blue, which means those entries were typed in by hand.',
    phoneOnLeft: true,
    key: [
      'Blue: typed in by hand',
      'Red: imported from another logbook',
      'Green: scanned from paper with Digifi',
      'Amber: auto logged by Autofi or a connected app',
    ],
    note: 'Autofi is in public beta for Republic pilots.',
  },
  {
    eyebrow: 'TOTALS REPORT',
    headline: 'Totals for any stretch you need.',
    body: 'Choose last 30 days through all time. See grand total, category and class, and aircraft type. Copy or export CSV when you need the numbers with you.',
    webp: '/images/section-report.webp',
    png: '/images/section-report.png',
    alt: 'iPhone showing a Logifi Totals report for the last 90 days, with Grand total, Airplane MEL, and ERJ-170/175 breakdowns, plus Copy and CSV buttons.',
    phoneOnLeft: false,
  },
  {
    eyebrow: 'CATALOG',
    headline: 'Your aircraft, airports, and crew, kept for you.',
    body: 'The catalog grows from saved entries and Digifi imports, so you stop retyping the same things.',
    webp: '/images/section-catalog.webp',
    png: '/images/section-catalog.png',
    alt: 'iPhone showing the Logifi Logbook Catalog, with an Aircraft Library, Airports Visited, and a Crew and Instructors section.',
    phoneOnLeft: true,
  },
  {
    eyebrow: 'RECORDKEEPING',
    headline: 'Built around AC 120-78B and Part 61.',
    body: 'Revision history, tamper protection, signer identity, electronic signatures, and secured archival, on one screen. Part 61 recordkeeping is right beside it.',
    webp: '/images/section-compliance.webp',
    png: '/images/section-compliance.png',
    alt: 'iPhone showing the Logifi Compliance screen with the AC 120-78B tab, six items marked complete, and 6/6 Complete.',
    phoneOnLeft: false,
  },
]

describe('MarketingFeatureSections', () => {
  it('renders five stacked features with the approved copy and framed screenshots', () => {
    const wrapper = mount(MarketingFeatureSections)
    const text = wrapper.text()
    const sections = wrapper.findAll('section')

    expect(sections).toHaveLength(5)
    expect(wrapper.findAll('h1')).toHaveLength(0)
    expect(wrapper.findAll('h2').map((node) => node.text())).toEqual(features.map((feature) => feature.headline))
    expect(wrapper.find('a').exists()).toBe(false)
    expect(text).not.toMatch(/FAA approved|FAA certified|certified/i)
    expect(text).not.toMatch(/pricing/i)
    expect(text).not.toContain('\u2014')
    expect(text).not.toContain('This is my actual logbook')
    expect(wrapper.html()).not.toContain('drop-shadow')
    expect(wrapper.html()).not.toContain('radial-gradient')

    sections.forEach((section, index) => {
      const feature = features[index]
      const columns = section.findAll(':scope > div > div')
      expect(columns).toHaveLength(2)
      expect(columns[0].text()).toContain(feature.eyebrow)
      expect(columns[0].text()).toContain(feature.headline)
      expect(columns[0].text()).toContain(feature.body)
      expect(columns[0].html().indexOf('<picture')).toBe(-1)
      expect(columns[1].find('picture').exists()).toBe(true)

      if (feature.phoneOnLeft) {
        expect(columns[0].classes()).toContain('lg:order-2')
        expect(columns[1].classes()).toContain('lg:order-1')
        expect(columns[1].classes()).toContain('lg:justify-start')
      } else {
        expect(columns[0].classes()).not.toContain('lg:order-2')
        expect(columns[1].classes()).not.toContain('lg:order-1')
        expect(columns[1].classes()).toContain('lg:justify-end')
      }

      const picture = columns[1].get('picture')
      const html = picture.html()
      expect(html.indexOf('<source')).toBeLessThan(html.indexOf('<img'))
      expect(picture.get('source').attributes('type')).toBe('image/webp')
      expect(picture.get('source').attributes('srcset')).toBe(feature.webp)
      const img = picture.get('img')
      expect(img.attributes('src')).toBe(feature.png)
      expect(img.attributes('alt')).toBe(feature.alt)
      expect(img.attributes('width')).toBe('976')
      expect(img.attributes('height')).toBe('1982')
      expect(img.attributes('loading')).toBe('lazy')
    })

    const entries = sections[1]
    expect(entries.findAll('li').map((item) => item.text())).toEqual(features[1].key)
    expect(entries.text()).toContain(features[1].note)
    expect(entries.findAll('li span').map((dot) => dot.classes().find((name) => name.startsWith('bg-')))).toEqual([
      'bg-blue-400',
      'bg-red-400',
      'bg-green-400',
      'bg-amber-400',
    ])
  })

  it('sits after How hours get in and before What the book is', () => {
    const index = readFileSync(resolve(__dirname, '../../app/pages/index.vue'), 'utf8')
    const hours = index.indexOf('How hours get in')
    const section = index.indexOf('<MarketingFeatureSections')
    const book = index.indexOf('What the book is')
    const footer = index.indexOf('<MarketingFooter')

    expect(hours).toBeGreaterThan(-1)
    expect(section).toBeGreaterThan(hours)
    expect(book).toBeGreaterThan(section)
    expect(footer).toBeGreaterThan(book)
    expect(index).not.toContain('MarketingOwnLogbook')
    expect(index).not.toContain('This is my actual logbook')
    expect(index).toContain('>Autofi<')
    expect(index).toContain('>Digifi<')
    expect(index).toContain('>Import<')
  })
})

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MarketingOwnLogbook from '../../app/components/MarketingOwnLogbook.vue'

const copy = {
  eyebrow: 'FROM MY OWN LOGBOOK',
  heading: 'This is my actual logbook',
  lead: 'These are screens from my own book, not a demo. Your totals, every entry, and the recordkeeping behind it.',
  cards: [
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
  ],
}

describe('MarketingOwnLogbook', () => {
  it('renders the approved copy, framed screenshots, and heading order', () => {
    const wrapper = mount(MarketingOwnLogbook)
    const text = wrapper.text()

    expect(text).toContain(copy.eyebrow)
    expect(wrapper.get('h2').text()).toBe(copy.heading)
    expect(text).toContain(copy.lead)
    expect(wrapper.findAll('h1')).toHaveLength(0)
    expect(wrapper.findAll('h3').map((node) => node.text())).toEqual(copy.cards.map((card) => card.title))
    expect(wrapper.find('a').exists()).toBe(false)
    expect(text).not.toMatch(/FAA approved|FAA certified|certified/i)
    expect(text).not.toMatch(/pricing/i)
    expect(text).not.toContain('\u2014')

    const pictures = wrapper.findAll('picture')
    expect(pictures).toHaveLength(3)
    pictures.forEach((picture, index) => {
      const card = copy.cards[index]
      const html = picture.html()
      expect(html.indexOf('<source')).toBeLessThan(html.indexOf('<img'))
      const source = picture.get('source')
      expect(source.attributes('type')).toBe('image/webp')
      expect(source.attributes('srcset')).toBe(card.webp)
      const img = picture.get('img')
      expect(img.attributes('src')).toBe(card.png)
      expect(img.attributes('alt')).toBe(card.alt)
      expect(img.attributes('width')).toBe('827')
      expect(img.attributes('height')).toBe('1399')
      expect(img.attributes('loading')).toBe('lazy')
      expect(text).toContain(card.text)
    })
  })

  it('sits after What the book is and above the footer, and leaves the other home sections in place', () => {
    const index = readFileSync(resolve(__dirname, '../../app/pages/index.vue'), 'utf8')
    const book = index.indexOf('What the book is')
    const section = index.indexOf('<MarketingOwnLogbook')
    const footer = index.indexOf('<MarketingFooter')

    expect(book).toBeGreaterThan(-1)
    expect(section).toBeGreaterThan(book)
    expect(footer).toBeGreaterThan(section)
    expect(index.indexOf('<MarketingOwnLogbook')).toBe(index.lastIndexOf('<MarketingOwnLogbook'))
    expect(index).toContain('How hours get in')
    expect(index).toContain('>Autofi<')
    expect(index).toContain('>Digifi<')
    expect(index).toContain('>Import<')
    expect(index).not.toContain('radial-gradient(900px')
  })
})

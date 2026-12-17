import { describe, expect, it } from 'vitest'
import { flightMapShareSourceSize, snapshotShareCanvas } from '../flightMapShare'

describe('flightMapShareSourceSize', () => {
  it('uses SVG viewBox when width/height attributes are missing', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 1280 720')
    const size = flightMapShareSourceSize(svg)
    expect(size.width).toBe(1280)
    expect(size.height).toBe(720)
  })

  it('uses canvas backing-store pixels', () => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 600
    const size = flightMapShareSourceSize(canvas)
    expect(size).toEqual({ width: 800, height: 600 })
  })
})

describe('snapshotShareCanvas', () => {
  it('copies backing-store size so share can await other assets after capture', () => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 48
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = (() => ({
      drawImage() {},
    })) as typeof HTMLCanvasElement.prototype.getContext
    try {
      const snap = snapshotShareCanvas(canvas)
      expect(snap).not.toBe(canvas)
      expect(snap.width).toBe(64)
      expect(snap.height).toBe(48)
    } finally {
      HTMLCanvasElement.prototype.getContext = original
    }
  })
})

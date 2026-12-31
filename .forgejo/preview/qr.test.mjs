import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import jsQR from 'jsqr'
import { DESIGN, qrSvg } from './qr.mjs'

// What a scanner reads from the code, drawn this many pixels wide on this page colour.
const scan = (link, width, page) => {
  const image = new Resvg(qrSvg(link), { fitTo: { mode: 'width', value: width }, background: page }).render()
  return jsQR(new Uint8ClampedArray(image.pixels), image.width, image.height)?.data
}

describe('QR code', () => {
  for (const link of [
    'https://trevorforen.dev',
    'https://preview-qr--trevor4n-sutton.netlify.app/',
    `https://${'a'.repeat(37)}--trevor4n-sutton.netlify.app/`,
    'https://trevorforen.dev/resume?utm_source=resume&utm_medium=qr&utm_campaign=a-longer-link-than-any-preview-has',
  ]) test('scans at the size it is shown, on light and dark pages: ' + link, () => {
    for (const page of ['#ffffff', '#171a1d']) {
      assert.equal(scan(link, DESIGN.width, page), link)
      assert.equal(scan(link, DESIGN.width * 2, page), link) // a high-density screen
    }
  })

  test('has no metadata in the file', () => {
    assert.doesNotMatch(qrSvg('https://trevorforen.dev'), /<(metadata|title|desc|!--|\?xml)/)
  })
})

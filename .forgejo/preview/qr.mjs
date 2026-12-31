// Draws a QR code for any link, as an SVG that stays crisp at every size.
//
//   node .forgejo/preview/qr.mjs <link> <file.svg>
//
// To change how the codes look, edit DESIGN and run npm test in this folder: qr.test.mjs scans codes for
// short and long links at the size they are shown, so a look that won't scan fails there.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { encode } from 'uqr'

// Lengths are in modules (one module is one small square of the code), except `width`.
export const DESIGN = {
  ink: '#15120c', // the modules and the corner squares' rings
  centre: '#15120c', // the middles of the corner squares. Lighter colours can stop short links scanning
  tile: '#f7f0df', // the background, so the code reads on a light or a dark page
  moduleRadius: 0.35, // modules join their neighbours, and only free corners are rounded
  ringRadius: 1.2, // corner squares: much rounder and some scanners fail
  centreRadius: 0.6,
  tileRadius: 3,
  quietZone: 4, // the blank edge. Scanners need 4
  errorCorrection: 'L', // the lowest, which keeps the modules biggest
  width: 150, // pixels on screen
}

export const qrSvg = (link, design = DESIGN) => {
  const { ink, centre, tile, moduleRadius: r, ringRadius, centreRadius, tileRadius, quietZone: q, errorCorrection, width } = design
  const rows = encode(link, { ecc: errorCorrection, border: 0 }).data
  const n = rows.length
  const size = n + q * 2
  const inCorner = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)
  const on = (x, y) => Boolean(rows[y]?.[x]) && !inCorner(x, y)

  let path = ''
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!on(x, y)) continue
      const [up, right, down, left] = [on(x, y - 1), on(x + 1, y), on(x, y + 1), on(x - 1, y)]
      const [tl, tr, br, bl] = [up || left, up || right, down || right, down || left].map((joined) => (joined ? 0 : r))
      const arc = (c, dx, dy) => (c ? `a${c} ${c} 0 0 1 ${dx * c} ${dy * c}` : '')
      path += `M${x + q + tl} ${y + q}h${1 - tl - tr}${arc(tr, 1, 1)}v${1 - tr - br}${arc(br, -1, 1)}`
        + `h${-(1 - br - bl)}${arc(bl, -1, -1)}v${-(1 - bl - tl)}${arc(tl, 1, -1)}z`
    }
  }
  const corners = [[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y]) => (
    `<rect x="${x + q + 0.5}" y="${y + q + 0.5}" width="6" height="6" rx="${ringRadius}" fill="none" stroke="${ink}"/>`
    + `<rect x="${x + q + 2}" y="${y + q + 2}" width="3" height="3" rx="${centreRadius}" fill="${centre}"/>`)).join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${width}" height="${width}">`
    + `<rect width="${size}" height="${size}" rx="${tileRadius}" fill="${tile}"/><path fill="${ink}" d="${path}"/>${corners}</svg>\n`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [link, file] = process.argv.slice(2)
  if (!link || !file) {
    console.error('usage: node .forgejo/preview/qr.mjs <link> <file.svg>')
    process.exit(1)
  }
  writeFileSync(file, qrSvg(link))
}

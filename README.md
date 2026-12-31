# Sutton

A Simon-style memory game played on fruit photos. Sutton flashes a pattern of pads, you repeat it, and the pattern grows by one each round.

**[Play it in your browser](https://trevor4n-sutton.netlify.app/)**. It works on phones and desktops, with nothing to install.

<p>
  <img src="docs/desktop.jpg" alt="Sutton on a desktop: twelve pads in the middle, the controls on the left, the scores on the right" width="72%">
  <img src="docs/phone.jpg" alt="Sutton on a phone: sixteen pads under the controls" width="24%">
</p>

| | |
|---|---|
| Stack | HTML, CSS and JavaScript. No framework and no bundler. |
| Hosting | Netlify, with one serverless function and one edge function |
| Photos | An [Unsplash collection](https://unsplash.com/collections/9660118) of fruit, credited in the game |
| Grid sizes | 4, 6, 8, 9, 12 or 16 pads |
| Status | Finished and live. Built in 2021, reworked in 2026. |

## What is worth reading

### The photo proxy

[`functions/token-hider/token-hider.mjs`](functions/token-hider/token-hider.mjs)

The game needs an Unsplash API key, and a key in browser code is public. So the browser asks a Netlify Function, and the function asks Unsplash.

- The key travels in a request header on the server. It is never in a URL, a log line or the page.
- The function serves one collection only. Any other ID gets a 400, so it cannot be used as a free proxy to Unsplash.
- It returns only the three fields the game uses.
- Netlify's CDN keeps a good answer for an hour and shares it across its edge servers. Unsplash sees about one request an hour, not one per visitor.

### When the proxy fails

If the function errors, or returns too few photos for the largest grid, the game loads a saved list of 30 photos from [`fallback-photos.json`](fallback-photos.json). A rate limit or a missing key does not stop play.

### Layout

[`style.css`](style.css)

The page is one CSS grid with two arrangements and no layout code in JavaScript.

- **Upright screens** stack the controls, the pads and the credits.
- **Landscape screens**, from a phone on its side to a wide monitor, put the pads in one block in the middle with the controls on the left and the scores on the right. The pads are sized from the screen: as large as the height allows, smaller when a grid needs more rows.
- The middle column is always as wide as the widest grid, so the plus and minus buttons do not move when they change the number of pads.
- Each round button's click area is exactly what is drawn, hover ring included. A press does not shrink the button, because a shrinking button loses clicks made near its edge.
- Turning a phone during a game keeps the same pads and the pattern in play, and sets them out again for the new shape.

### Timing

[`script.js`](script.js)

- The game is a small state machine: `gathering`, `landing`, `game-sequence`, `input-phase`, `game-over`, `play-again`. Pads take input in one state only.
- Each flash is a promise: 0.6 seconds lit, then 0.3 seconds dark. Sutton's pattern awaits each flash in turn, so flashes never overlap.
- The page appears only once the fonts and every pad photo have loaded, with a 4 second cap.
- Photos are reshuffled before every game.

### Security headers

[`netlify.toml`](netlify.toml)

The site enforces a Content-Security-Policy.

- Scripts load only from the site itself and Google's tag server.
- Images load only from the site, Unsplash's image server and Google Analytics.
- Inline styles are refused, except one style block inside the monogram component, which is allowed by the fingerprint of its text. The build fails if that fingerprint and the component ever disagree.
- No other site can embed the game in a frame.

The fonts are self-hosted.

### Visitor measurement

[`analytics.js`](analytics.js)

Google Analytics counts visits on the live address only, so local runs and previews are not counted. Opening the game once with `?me` keeps that browser's visits out too, and `?me=off` counts them again. One event per visit records which arrangement was shown and the size of the window, and three more record a game starting, a new best streak and a game ending.

### AI crawlers

[`netlify/edge-functions/block-ai-crawlers.js`](netlify/edge-functions/block-ai-crawlers.js) and [`robots.txt`](robots.txt)

Crawlers that collect pages for AI training are asked to stay out in `robots.txt`, and the ones that name themselves are refused at Netlify's edge. Search engines are not affected.

## Run it locally

```bash
git clone https://github.com/trevor4n/Sutton.git
cd Sutton
python3 -m http.server 8000
```

Open `http://localhost:8000`. With no API key, the game plays from the saved photo list.

To run the function too, get a free key from [Unsplash Developers](https://unsplash.com/developers), copy `.env_sample` to `.env` and put the key in it:

```
UNSPLASH_URL=https://api.unsplash.com/collections/
UNSPLASH_TOKEN=your_access_key
```

```bash
npm run netlify -- dev
```

The Netlify CLI then serves the site and the function together.

The monogram in the corner and the browser tab icon come from a private repository when the site is published. A fresh clone runs without them. The larger home screen icons are in this repository.

## Publishing

[`.forgejo/workflows/deploy.yml`](.forgejo/workflows/deploy.yml)

My own Forgejo server tests every push, then uploads the site to Netlify: `main` to the live address, any other branch to a preview. Each pull request gets a comment with its preview's link and QR code. The upload tool is pinned in [`tools/netlify`](tools/netlify).

[`.forgejo/workflows/test-game.yml`](.forgejo/workflows/test-game.yml)

When a branch changes something visitors load, a second workflow plays whole games on it in Chrome, Edge, Firefox and Safari's engine, at desktop and phone sizes, and has Lighthouse score it. Every Monday it plays on the live site. A stand-in answers for Unsplash, so the tests need no key. To run them yourself, see [`.forgejo/checks`](.forgejo/checks).

## Known limits

- Safari is tested with its engine on Linux, not on a real iPhone.
- Start, plus, minus and the pads cannot be reached with a keyboard.
- The high score lasts until the page is reloaded.

## History

Sutton was my first project at General Assembly's Software Engineering Immersive, presented on May 15, 2021. The [original write-up](https://github.com/trevor4n/Sutton/blob/ca86674/README.md) has the user stories, wireframes and schedule.

In November and December 2026 I reworked it: the hardened function, the photo fallback, the security policy, self-hosted fonts, the two layouts, and visitor measurement.

## Credits

Photos are by Unsplash photographers, each credited in the game. The fonts are Bebas Neue and Roboto, both under the SIL Open Font License.

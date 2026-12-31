# Ben Shamloufard

The portfolio at [b3n.ai](https://b3n.ai/): one screen and one silk ribbon. Scrolling goes back in time, and at every stop the ribbon takes the shape of the work.

It is plain HTML, CSS and JavaScript with its own WebGL renderer. Visitors download no framework, no library, no analytics, and nothing from another server.

Render origin: [ben-shamloufard.onrender.com](https://ben-shamloufard.onrender.com/).

## The design

| Stop | What the ribbon does | What a visitor can do |
| --- | --- | --- |
| Now | Writes “b3n” | Point at a name to see its stripe alone |
| Thrustify | Hangs from a real `<button>` that a neural network keeps in the air | Throw the button, or click it to cut its power |
| Valkai | Winds into a coil that takes on more dye with every turn, the way an agent’s memory builds up | Drag to wind it |
| Ramp | Twists into a helix | Drag to twist it |
| Amazon | Passes through a prism and comes out as four | Drag to turn the glass |
| UC Berkeley | Opens into a cloth with the lab’s pictures woven into it | Drag to look around, or pick a highlighted phrase to change the picture |
| Games | Folds into a snake that plays itself | Take over; four pieces bring the stripes back |
| Contact | Writes “@” | |

The rules everything follows:

- **Colour means something.** Madder red is Valkai, weld yellow is Ramp, saffron is Amazon, indigo is Berkeley. Undyed silk is Ben’s own work.
- **The timeline is a second length of the same ribbon.** A stripe stops where that place joined the story. Click it, drag it, or use the left and right arrow keys, and its opening travels to the stop you pick.
- **One typeface, few sizes.** On wide screens the words start on the timeline’s eight columns, and the game’s board is ruled by them too.
- **Words move because the ribbon moves.** They are uncovered from left to right as it arrives.
- **Motion is optional.** The wave in the header pauses everything and the choice is remembered. The system’s reduced-motion setting does the same. Then every stop shows its finished state, and only what a visitor sets off, such as a throw or the game, still moves.
- **Light and dark** follow the system. The other switch overrides that, and choosing the system’s own theme goes back to following it.

## Develop

Requires Node.js 22 or newer.

```sh
npm ci
npm run dev
```

Open http://localhost:4173. There is nothing to compile while you work: edit a file and reload.

`npm run phone` builds the site and prints an address to open on a phone on the same Wi-Fi. Most visitors are on iPhones, so try changes there before they go live.

| File | What is in it |
| --- | --- |
| `public/index.html` | All the words, in order. Each stop is a `<section class="scene">` |
| `public/styles.css` | Colours, type and layout |
| `public/theme.js` | Saved preferences, applied before the first paint |
| `public/app/main.js` | Scroll position, the frame loop, hands and keys |
| `public/app/scenes.js` | How the ribbon lies, is dyed and responds at each stop |
| `public/app/poses.js` | The shapes: lettering, coil, helix, prism, cloth, folds |
| `public/app/silk.js` | The renderer: threads, light, shadow, weave and glass |
| `public/app/strand.js`, `ripple.js` | How the ribbon hangs, and the waves a hand sends along it |
| `public/app/flight.js` | The flying button. `flight.wasm` and `pilot.bin` are the physics and the trained network from the Thrustify page, byte for byte |
| `public/app/dial.js`, `snake.js` | The timeline and the game |

### Change the words or the résumé

Edit `public/index.html`. Replace `public/resume.pdf` to update the download. A name in its own dye is `<a class="dyed" href="#ramp" data-dye="weld">Ramp</a>`.

### Add a project with its own page

Put it at `public/<name>/index.html` and it is served at `b3n.ai/<name>`, like [Thrustify](https://b3n.ai/thrustify/). Link to it from a stop with `<li><a class="go" href="/<name>/">Open it</a> What there is to do.</li>`, first in the list: a phone shows the first item, and the others are a swipe away.

### Add a stop

1. Add a `<section class="scene" id="name">` to `index.html`, where it belongs in time.
2. Add `<li><a href="#name">Name</a></li>` at the same place in the timeline list.

The build stops if the two lists disagree. The ribbon lies in one long wave there until you describe a shape for it in `scenes.js`.

### Show pictures or a video

Give the section a `<div class="prints">` holding `<img>` or `<video>` elements, each with a `width` and `height`. They are woven into the ribbon, which opens out to carry them. No other code is needed.

- Pictures load only when their stop is near. Videos are silent, repeat, and play only while they are on screen. Use H.264 in an `.mp4` so iPhones can play them.
- With more than one, wrap a phrase in the text with `<span data-picture="1">`. It becomes the button that weaves in the second picture; the first is `0`.
- `data-dye="madder"` on the section changes the colour of the weave.
- `VIEWS` in `scenes.js` sets the crop and exposure of a picture that needs it.

### Redraw the artwork

`npm run stills` draws the link preview, the icons and the plain page’s ribbon with the site’s own renderer. Run it after changing the colours or the lettering, look at the results, and commit them. `npm run stills -- card` draws only the preview, and `icons` and `ribbon` work the same way. It needs Chromium, installed as described below; normal builds do not. Sharing apps remember previews, so give a changed card a new file name in `scripts/stills.mjs` and `index.html`.

## The plain page

The same HTML is an ordinary page with every word, link and picture when the stage cannot be used: without JavaScript or WebGL 2, in high-contrast mode, in print, with very large text or in a very small window, or if the browser takes the graphics away and never gives them back.

## Build

```sh
npm run build
npm run preview
```

The build checks that every local file the page refers to exists, bundles and minifies the script with esbuild, puts the styles and theme script inside the page, and names every asset after its contents in `dist/static/`. Only `dist/` is deployed. esbuild runs at build time and never reaches a visitor.

## Check

```sh
npx playwright install chromium firefox webkit   # once
npm run build
npm run qa
```

`npm run qa` opens the built site in Chromium, Firefox and WebKit on a virtual clock, so every run sees the same animation. It walks through every stop at five screen sizes in both themes and checks that the ribbon is drawn and that no words are cut off or covered. It also checks:

- finding your way by timeline, links, addresses and keyboard, and turning a phone
- that whatever has the keyboard’s focus is in sight, with the whole ring around it
- that the first screen on a phone, which looks complete, says that there is more
- the flight, dragging, changing pictures, and the game, whose last key or swipe must not change the screen
- saved preferences, paused motion, lost and restored graphics, and a device that cannot keep up
- every version of the plain page
- accessibility, with axe, in Chromium

Screenshots and a report are saved in `qa/latest/`. Look at the pictures too. A few options:

```sh
QA_ONLY=phone,theme npm run qa          # only checks whose name contains one of these words
TEST_BROWSERS=chromium npm run qa       # only one browser
npm run qa -- https://b3n.ai            # the same checks against a live address
```

`npm run qa:refresh` runs the site at 60, 120, 144 and 240 Hz, at a changing rate, and with uneven frames, and compares where the ribbon is. It must be in the same place at the same moment on all of them.

`npm run performance` measures loading and what each frame of motion costs. See [PERFORMANCE.md](PERFORMANCE.md) for results and options.

GitHub Actions runs the first two on Linux (Chromium, Firefox, WebKit) and Windows (Chromium, Firefox) for every pull request and every push to `main`, and keeps the screenshots. Browser engines at phone sizes do not replace trying it on a real phone.

## Deploy on Render

A **Static Site** connected to this repository with:

- Branch: `main`
- Build command: `npm ci --include=dev && npm run build`
- Publish directory: `dist`
- Auto-deploy: enabled

No secrets or environment variables are needed. The Headers setting is `/static/*` → `Cache-Control: public, max-age=31536000, immutable`. Only files named after their contents are kept that long; the page and the résumé are revalidated as usual.

Render's GitHub installation currently lacks access to this repository, so pushes have not triggered deploys automatically despite that setting being enabled. Until its repository access is updated, check for a new deploy after pushing and trigger one manually if absent.

## Credits

Content is adapted from Ben's résumé. BAIR imagery is supplied project and reference material. No employer endorsement is implied.

The typeface is [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), reduced to the characters the site uses, under the SIL Open Font License in `public/assets/schibsted-grotesk-OFL.txt`.

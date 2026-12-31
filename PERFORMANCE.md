# Performance

What the site costs to open and to keep moving, how to measure it again, and what has not been measured yet.

Last measured on December 31, 2026. The figures published here before then, including the 120 Hz MacBook Pro recordings, were for the previous design and no longer apply.

## Opening it

Three files are needed before the ribbon appears: the page with its styles inside, one script and one font. That is 112 KB, or about 60 KB from a host that compresses text.

| | Laptop profile | Phone profile, processor slowed 4× |
| --- | ---: | ---: |
| Largest text painted, the middle of nine openings | 224 ms | 168 ms |
| Layout shift | 0 | 0 |

The pages came from the same computer, so these times leave out the network.

The flight code (136 KB) is fetched when the browser is idle, or after two seconds if it never is. The two lab pictures (about 430 KB each) wait until their stop is near, or a few seconds after opening for the first one unless the visitor saves data. Seeing everything downloads 1.1 MB.

Everything in `/static/` is named after its contents and kept for a year, so a returning visitor downloads only the page.

## Keeping it moving

Script time for each frame, on average and for the slowest twentieth. A frame lasts 16.7 ms at 60 Hz and 8.3 ms at 120 Hz.

| | Laptop profile | Phone profile, processor slowed 4× |
| --- | ---: | ---: |
| Opening screen, at rest | 0.9 ms, slowest 2.3 ms | 2.4 ms, slowest 6.4 ms |
| Scrolling through everything | 3.5 ms, slowest 6.1 ms | 9.8 ms, slowest 16 ms |
| Motion paused | nothing is drawn | nothing is drawn |

This is the script alone, on a virtual clock and without drawing, once the browser has had time to optimise it. The first moments of a visit cost more. The report also watches each state on the real clock, where a frame of scrolling took 6 ms on the laptop profile and 15 ms on the phone profile, plus 0.7 ms and 5 ms for styles and layout.

All of it was taken in Chromium on a four-core Linux computer **without a graphics card**, where the processor also has to draw every pixel. That leaves 7 to 14 frames a second, so the frame rates in the report say nothing about a real phone or laptop. The computer is shared as well: the same code ran up to a third faster or slower at different hours. To judge a change, measure both builds one after the other.

## How the work is kept small

- The script only works out where nine stripes lie: 400 points along each on a phone, 640 on larger screens. The graphics card lays the 120 or 168 threads and draws a smooth curve between the points.
- At rest the ribbon only sways, so it is drawn 30 times a second. Paused, or in a hidden tab, nothing runs at all.
- The drawing has at most about five megapixels on a large screen, and three pixels to the point on a phone.
- A device that stays under 24 frames a second for a second or two gets fewer pixels and plainer curves, up to three times over. This profile triggers it, because the processor does the drawing.
- The words are painted first. The graphics start two frames later.
- Words are uncovered with a mask and never reflow.
- The renderer avoids three things that are slow on Apple’s graphics chips. Shaders compile side by side, nothing uses flat interpolation ([browsers rewrite indices for it on Metal](https://chromium.googlesource.com/angle/angle/+/adaa3da39715972f740be97c7fbd70d0e35e4b5d)), and the screen is drawn in one go once everything off the screen is done. Only the prism has to stop and copy what lies behind it.

## Refresh rates

Motion follows elapsed time and not the number of frames. `npm run qa:refresh` compares the ribbon at 60, 120, 144 and 240 Hz, at a changing rate and with uneven frames: at rest it is in the same place to within 0.01 of a pixel, and halfway through a scroll to within 3.

The browser and the operating system choose the actual rate. [WebKit’s frame-rate explainer](https://webkit.github.io/explainers/animation-frame-rate/) describes what Safari does with page animation and what may change.

## Not measured yet

- **A real iPhone, iPad or Mac, or any graphics card.** On a Mac, run `PERF_HEADED=1 npm run performance`: it opens a visible window that uses the graphics card and the display’s own refresh rate, so its frame rates do mean something. For an iPhone, turn on Web Inspector in its Safari settings, connect it to a Mac, and record a Timeline from Safari’s Develop menu.
- **Battery use and heat.**

## Measure it again

```sh
npm run build
npm run performance
```

The report is saved in `qa/performance/report.json`. Close other programs first; a busy computer gives slower numbers.

| Option | What it does |
| --- | --- |
| `PERF_HEADED=1` | Uses a visible window, the graphics card and the real display |
| `PERF_SECONDS=3` | How long to watch each state |
| `PERF_REPEATS=2` | How often to repeat everything |
| `PERF_NAME=before` | Saves to `qa/before/`, to keep a result for comparison |

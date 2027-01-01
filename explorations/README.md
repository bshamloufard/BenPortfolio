# Explorations

Opening screens for the new main page. Nothing in here ships: the site is served from `public/`, and the builds land in
`out/`, which git ignores.

## Second round: quiet until you touch it

Each one grows out of something today's page already has.

| Folder | Comes from | Idea | Day | Night | Touch |
| --- | --- | --- | --- | --- | --- |
| `daylight/` | The light/dark switch | The words stand on the page and the light is real. The dot in the corner is the sun. | Blue shadows on a white wall | The sun has set, and there are lamps behind the name | Carry the sun and every shadow follows. Tap it and it sets. Scrolling moves it down the margin; on a phone it comes to the picture you open. |
| `still/` | The name and the few words under it | At rest there is only type, and the type is ink lying in still water. | Black ink on paper | White ink in deep water | Stir it and the letters run. Let go and the water runs backwards until every letter is back. The photo is ink too, and a finger is a clear drop you can see it through. |
| `period/` | The blue period after the name | One dot, made of thousands of grains, is always at the end of whatever you are looking at. | Blue ink | An amber lamp | Pick it up and write. Point at a link and it unfolds into an icon. Open a job and it pours into a picture. |

`rubbing/` (a sheet of paper lying on cast iron) lost the blind critique of this round and made way for `still/`.

## First round: rejected, too loud

`tower/`, `ground/`, `flock/`, and `lamp/`, which had already lost the first blind critique.

## Running them

`RULES.md` holds the five rules every screen is checked against. `kit/` is the little that the directions share.

```bash
node build.mjs            # every direction, each as one self-contained out/<name>/index.html
node build.mjs daylight   # one of them
```

Handy in the address bar: `?look=light`, `?look=dark`, `?still` for the picture people get with reduced motion, and `?nogl`
for the one they get without WebGL.

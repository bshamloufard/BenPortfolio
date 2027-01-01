# Explorations

Opening screens for the new main page. Nothing in here ships: the site is served from `public/`, and the builds land in
`out/`, which git ignores.

| Folder | Idea | Day | Night | Touch |
| --- | --- | --- | --- | --- |
| `tower/` | Every dot is a room with somebody at work in it. Together the rooms draw one giant. | Mirror glass, the giant is made of open windows | Lanterns | He comes to your finger, bends, runs. When fingertips meet, a wave goes through the building. |
| `ground/` | The page is land. Rain carves it while you watch, and the words are the sea around it. | Blue rivers in pale rock | Lava in basalt | Press and a mountain rises. It cools, and rain takes it down again. |
| `flock/` | A murmuration bursts out of the name. Nobody leads, each bird only feels its neighbours. | Dusk | A full moon | Swipe and you are a hawk. Hold still and they gather around your finger. |
| `lamp/` | A spare. It lost the first blind critique and was replaced by `tower/`. | | | |

`RULES.md` holds the five rules every screen is checked against. `kit/` is the little that the directions share.

```bash
node build.mjs            # every direction, each as one self-contained out/<name>/index.html
node build.mjs tower      # one of them
```

Handy in the address bar: `?look=light`, `?look=dark`, and `?still` for the picture people get with reduced motion.

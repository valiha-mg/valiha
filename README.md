<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="app/brand/horizontal-dark.svg">
    <img src="app/brand/horizontal.svg" alt="valiha.mg" width="360">
  </picture>
</p>

# Valiha

Learn the valiha, the bamboo tube zither of Madagascar, in a web browser.

Status: first version of the learner app (10 lessons, touch, keyboard, MIDI,
offline). Online: https://valiha-mg.github.io/valiha/. See `docs/TASKS.md`.

## What it is

- **Learner app** (free, no account): the ring view of the tube that you play
  with a finger, falling notes, lessons, paths, streaks and levels. It works
  offline after the first visit.
- **Teacher studio**: a piano roll editor, MIDI import, lessons and paths.
  Free for personal use. Classes, assignments and student progress are the
  paid service.
- **Library**: sounds, tunings, songs and lessons in an open format. It is a
  separate repository, `valiha-library`, under CC BY-SA 4.0.

## Input

Touch screen, computer keyboard, MIDI keyboard (Web MIDI), and later a
microphone on a real valiha.

## Visual identity

The logo shows a valiha player in front of the sun. The files are in
`app/brand/`:

- `emblem.svg`: the round logo, with "VALIHA.MG" on the arc.
- `horizontal.svg` and `horizontal-dark.svg`: the disc and "valiha.mg", for
  light and dark backgrounds.
- `og.png`: the image of a shared link (1200 x 630).

The app icon is `app/icon.svg`, with its PNG sizes `app/icon-192.png`,
`app/icon-512.png` and `app/apple-touch-icon.png`.

In each SVG, the group `id="wordmark"` holds the text. A hand calligraphy
replaces this group later.

## Licence

Code: GNU AGPL 3.0 only (`LICENSE`). Content of the library: CC BY-SA 4.0.
Logo and icons (`app/brand/`, `app/icon.svg`, `app/icon-*.png`,
`app/apple-touch-icon.png`): copyright Donovan Ratefison, all rights reserved.
The AGPL does not apply to them. A fork must use a different logo.

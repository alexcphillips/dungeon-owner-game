# Art

The chosen look is [demo/style-test-mix.html](../demo/style-test-mix.html) *(user's call)*. Open it before drawing anything. It sits between a dark storybook and a cartoon.

### The look
- Dark and moody, but readable. Muted color, deep shadow, warm light against cool stone.
- Bold ink outlines and mostly flat color, with clear light and dark sides on every character.
- Bodies close to normal proportions, with slightly big heads.
- Faces show feeling. Even a closed helmet shows the eyes.
- Seen from the side.

### What the other tests taught
- [Realistic](../demo/style-test.html): too dark and slow to load. Bare skin looked weak.
- [Storybook](../demo/style-test-storybook.html): the right mood, with faces a little hard to read.
- [Cartoon](../demo/style-test-cartoon.html): faces read best, but "too cartoon" *(user's call)*. Bright greens, goofy features and very big heads are out.

### How it's made
- Everything is SVG shapes written in code *(user's call)*. No image files and no sprite sheets.
- Characters are jointed puppets: each body part is its own group of shapes with its joint at the origin, and code moves it.
- Gear is a separate part, so a monster can wear what an adventurer dropped. Stolen and looted gear must show on whoever has it.
- When the page loads, each shape becomes a small picture plus the direction its surface faces, so torches and lanterns really light it.

### Light
- Light is part of play. Darkness hides traps and monsters, and a party carries its own light.
- Zoomed out, the lighting has to get brighter, or fights can't be followed.

### Speed
- Keep surface detail simple. Fine noise was most of the loading time in the realistic test.
- Not yet measured: how smoothly this runs on a phone, and with many lit places on screen at once.

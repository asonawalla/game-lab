# Third-party material

Everything not listed here was made for this project.

## Font (embedded in `src/ui/fonts.css` as subset WOFF2)

| Name in the game | Font | Copyright | Licence | Source |
|---|---|---|---|---|
| WS Sans | Archivo (variable, limited to weight 400-800 and width 75-100 %) | Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo) | SIL Open Font License 1.1 | https://github.com/google/fonts/tree/main/ofl/archivo |

It declares no Reserved Font Name. The subset is renamed in CSS only; the name table inside the file still carries the
original copyright and licence notice. The OFL permits embedding, subsetting and bundling with software of any licence, as long as the
font is not sold by itself and stays under the OFL. Full text: https://openfontlicense.org/open-font-license-official-text/

One glyph was modified: Archivo's open figure 4 is redrawn closed, because a large open one in a score reads as a mistake (`src/ui/fonts.build.py`).

How the subset was made (fonttools 4, brotli):

```
fonttools varLib.instancer Archivo[wdth,wght].ttf wght=400:800 wdth=75:100 -o Archivo-part.ttf
python src/ui/fonts.build.py Archivo-part.ttf Archivo-closed.ttf
pyftsubset Archivo-closed.ttf --unicodes="U+20-7E,U+A0,U+A9,U+AE,U+B0,U+B1,U+B7,U+BD,U+D7,U+E9,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026,U+2190-2193,U+2122,U+221A,U+2212,U+2248,U+2264,U+2265,U+394" \
  --name-IDs="0,1,2,3,4,5,6,13,14" --layout-features=kern,tnum,case,ccmp,liga,mark --flavor=woff2 --no-hinting --desubroutinize
```

## Code

- three.js, MIT License, Copyright (c) 2010-2026 three.js authors, https://github.com/mrdoob/three.js

## Look and wording

The cue cards painted in the 3D cockpit borrow their layout from the Space Shuttle Flight Data File (NASA documents JSC-48019 and JSC-48013,
works of the US government). No page of it is reproduced. No NASA insignia are used and no affiliation is claimed.

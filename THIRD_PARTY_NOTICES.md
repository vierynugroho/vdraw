# Third-party notices

vdraw is built on open-source software. All of it may be used, modified and
redistributed for free, including commercially, under the licenses below.

## Excalidraw (`@excalidraw/excalidraw`) — MIT

The drawing canvas and editor UI come from the Excalidraw library.
vdraw is an independent project and is not affiliated with or endorsed by
Excalidraw. Source: https://github.com/excalidraw/excalidraw

```
MIT License

Copyright (c) 2020 Excalidraw

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Fonts (copied to `public/fonts` on install)

Shipped inside the Excalidraw package. Fonts under the SIL Open Font License
may be bundled and redistributed with software free of charge; they may not be
sold on their own.

| Font | License |
| --- | --- |
| Excalifont, Virgil | SIL OFL 1.1 |
| Nunito, Lilita One, Assistant | SIL OFL 1.1 |
| Cascadia Code | SIL OFL 1.1 |
| Liberation Sans | SIL OFL 1.1 |
| Xiaolai | SIL OFL 1.1 |
| Comic Shanns | MIT |

## Other dependencies

- Next.js, React — MIT
- idb-keyval — Apache-2.0
- pdfjs-dist (Mozilla PDF.js, reads PDFs; worker copied to `public/`) — Apache-2.0
- pdf-lib (writes PDFs) — MIT
- sharp (optional Next.js image tool, server side only) — Apache-2.0 / LGPL-3.0

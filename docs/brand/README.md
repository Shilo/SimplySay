# SimplySay logo and icons

![SimplySay logo and home screen icon. Less to read, everything you need.](preview.png)

[Download the full kit](https://github.com/Shilo/SimplySay/raw/refs/heads/main/docs/brand/downloads/SimplySay-brand.zip) · [Download PWA icons and favicons](https://github.com/Shilo/SimplySay/raw/refs/heads/main/docs/brand/downloads/SimplySay-web-icons.zip)

The S joins three lines of text into a reply. The orange full stop sits on the first line because SimplySay puts the answer first.

Open [the gallery](index.html) locally to download individual files or see [six examples](applications.png). The wordmark uses custom outlines and needs no installed font.

| Use | Light background | Dark background | One ink | Minimum width |
| --- | --- | --- | --- | --- |
| Header | [Horizontal](artwork/logo.svg) | [Reversed](artwork/logo-dark.svg) | [Black](artwork/logo-black.svg) · [White](artwork/logo-white.svg) | 120 px or 28 mm |
| Narrow space | [Stacked](artwork/stacked.svg) | [Reversed](artwork/stacked-dark.svg) | [Black](artwork/stacked-black.svg) · [White](artwork/stacked-white.svg) | 96 px or 23 mm |
| Avatar | [Symbol](artwork/symbol.svg) | [Reversed](artwork/symbol-dark.svg) | [Black](artwork/symbol-black.svg) · [White](artwork/symbol-white.svg) | 16 px or 5 mm |
| Name only | [Wordmark](artwork/wordmark.svg) | [White](artwork/wordmark-white.svg) | [Black](artwork/wordmark-black.svg) | 96 px or 23 mm |

Keep one full stop’s diameter clear on each side. Preserve the spacing and proportions. Place the logo on a quiet background. Use the supplied white artwork on dark surfaces, where thinner strokes help the gaps stay open.

**Transparent PNGs** are available for the [horizontal logo](artwork/logo.png), [dark backgrounds](artwork/logo-dark.png), [stacked logo](artwork/stacked.png) and [symbol](artwork/symbol.png). The [social image](preview.png) is 1280 × 640.

## Color and print

| Color | Hex | RGB | CMYK starting values (%) |
| --- | --- | --- | --- |
| Pine | `#122E2B` | 18, 46, 43 | 83, 58, 67, 65 |
| Orange | `#F45124` | 244, 81, 36 | 0, 84, 96, 0 |

Use orange for the full stop. The [vector PDF](output/pdf/SimplySay-print.pdf) contains the horizontal logo, symbol, stacked logo and wordmark in that order. Pages 1–4 use process color. Pages 5–8 use black ink. Proof the colors on the intended stock and match any Pantone ink against a physical guide.

## Web and home screens

The [gallery](index.html) uses the [manifest](site.webmanifest) and icons in this folder. Its launch URL and scope are relative to the manifest. For an existing app, copy the [icons](icons/), [favicon](favicon.svg), [ICO](favicon.ico) and [Apple touch icon](apple-touch-icon.png) to its public directory. Merge the [icon entries](site.webmanifest) into the app’s manifest and keep its existing ID, launch URL and scope.

For a page next to these files, use the following markup in `<head>`. Adjust paths if the page lives elsewhere.

```html
<link rel="icon" href="favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="favicon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="apple-touch-icon.png" sizes="180x180">
<link rel="mask-icon" href="icons/pinned-tab.svg" color="#122E2B">
<link rel="manifest" href="site.webmanifest">
<meta name="theme-color" content="#122E2B">
```

| Use | Files |
| --- | --- |
| Browser tabs | [SVG](favicon.svg) · [ICO](favicon.ico) · [16 px](icons/favicon-16.png) · [32 px](icons/favicon-32.png) · [48 px](icons/favicon-48.png) |
| Pinned tabs and monochrome icons | [Black SVG](icons/pinned-tab.svg) on transparency |
| Apple home screen | [180 px](apple-touch-icon.png) |
| Standard app icon | [SVG](icons/icon.svg) · [192 px](icons/icon-192.png) · [512 px](icons/icon-512.png) · [1024 px](icons/icon-1024.png) |
| Maskable app icon | [SVG](icons/maskable.svg) · [192 px](icons/maskable-192.png) · [512 px](icons/maskable-512.png) |

The favicon has a larger dot for small tabs. The pinned tab uses [one black layer](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/pinnedTabs/pinnedTabs.html). The maskable versions keep the full design inside the [central safe circle](https://web.dev/articles/maskable-icon).

To regenerate the logo PNGs, icons, ICO and both ZIP downloads, run `python tools/export-brand.py` from the repository root with Python 3.9+ and ImageMagick 7 with librsvg. The portable skill stays a single Markdown file.

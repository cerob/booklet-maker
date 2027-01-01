# Booklet Maker

Booklet Maker is an Obsidian plugin that turns any PDF into a print-ready booklet. It is designed to be simple and reliable: Right-click a PDF, choose your paper, and create the booklet.

The plugin arranges the pages in the correct order for you. Print the result on both sides, fold the stack in half, and staple it along the fold.

![Eight PDF pages in order on the left. On the right, the booklet: sheet 1 has pages 8 and 1 on the front, and 2 and 7 on the back. Sheet 2 has 6 and 3, then 4 and 5.](images/page-order.webp)

## Create a booklet

1. Export your note with Obsidian's **Export to PDF** command, or use any PDF you already have.
2. Right-click the PDF in Obsidian and choose **Create booklet**. You can also run **Booklet Maker: Create booklet from PDF** from the command palette.
3. Choose your paper and select **Create booklet**.

The booklet is saved as a new PDF in your attachment folder. Your original PDF is not changed.

### Why export to PDF first?

Exporting a note to PDF first is the better and safer approach:

- You can check the PDF before you make the booklet.
- Your pages look exactly as Obsidian exported them, including your theme.
- It works with any PDF, not only your notes.
- Obsidian has no official way for plugins to export a note to PDF. Workarounds can break when Obsidian updates.

## Options

![The Create booklet dialog](images/dialog.webp)

| Option                | What it does                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| Pages                 | Which pages to include, such as `1-8, 12` or `3-`. Empty means all pages.                                  |
| Paper                 | The sheet you will print the booklet on. A4 pages keep their full size on A3, and Letter pages on Tabloid. |
| Fold                  | Fold the whole document as one, or as separate signatures of 4 to 32 pages.                                |
| Double-sided printing | Long edge is the usual printer setting. For short edge, every sheet is upright on screen.                  |
| Binding               | Left edge, or right edge for languages read from right to left.                                            |
| Scale                 | 100% makes each page fill its half of the sheet.                                                           |
| Page numbers          | None, on every page, or on every page except the cover. Blank pages are not numbered.                      |

If the page count does not divide evenly, blank pages are added at the end. The dialog tells you how many before you create the booklet. It remembers your choices for next time.

A stack of more than about 10 sheets is hard to fold. For a longer document, choose 16-page signatures, fold each group of 4 sheets on its own, and bind the groups together.

## Additional notes

- Links, comments, highlights added in a PDF app, and form fields are not copied to the booklet.
- Password-protected PDFs can't be used. Save a copy without the password first.
- **From device** reads only the file you pick, so you can use a PDF that is outside your vault.
- PDFs that mix page sizes can look different. This plugin fits every page to its own half of the sheet.
- Page numbers need an empty bottom margin. When you export a note, keep **Margin** on **Default**, and keep **Scale** at 100% or lower.

## Install by hand

Copy `main.js` and `manifest.json` into `.obsidian/plugins/booklet-maker` in your vault. Restart Obsidian, then turn on **Booklet Maker** in **Settings -> Community plugins**.

## Develop

```sh
npm install
npm run dev    # rebuild on every change
npm run build  # check types and build main.js
npm run lint   # check against Obsidian's plugin rules
```

The page layout is in `src/booklet.ts` and the dialog is in `src/modal.ts`.

## License

This plugin is under the MIT License.

It bundles [pdf-lib](https://github.com/cantoo-scribe/pdf-lib) and its open source library dependencies, whose licenses require their texts to be included with every copy. Obsidian installs only `manifest.json` and the built `main.js`, so the build adds [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) to the top of `main.js`.

Booklet Maker plugin makes no network requests.

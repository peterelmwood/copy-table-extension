# Copy Table

Copy Table is a Firefox-first WebExtension that copies the semantic table a
user directly right-clicks as HTML, Markdown, plain text, CSV, or JSON. Each copy is
an explicit context-menu action; table data is processed locally for that one
operation, written once to the clipboard on success, and then discarded.

## Prerequisites

- Node.js 24 or later
- Bun 1.3.14 or later
- Firefox desktop for the manual temporary-install check
- Firefox and [geckodriver](https://github.com/mozilla/geckodriver) 0.36 or
  later for the optional end-to-end tests

## Install and verify

From a clean checkout:

```powershell
bun install
bun run verify
```

`verify` removes generated output, type-checks, lints, checks formatting, runs
the automated tests, builds `dist/`, runs Mozilla's Firefox manifest lint, and
creates one release archive in `web-ext-artifacts/`. It is safe to repeat: the
build test compares the generated file set and file contents across two builds.

## Continuous verification

Every pull request and push to `main` runs the same locked install and complete
`bun run verify` pipeline on GitHub Actions. A successful run retains the
unsigned Firefox ZIP as the `copy-table-firefox-unsigned` workflow artifact for
exactly 30 days. This verification workflow has read-only repository access and
cannot reach the Firefox publishing environment or AMO credentials.

A separate `e2e` job in the same workflow packages the extension and runs the
Firefox end-to-end tests described below. On failure it retains screenshots and
the geckodriver log as the `copy-table-e2e-diagnostics` artifact.

## End-to-end tests

The end-to-end suite installs the packaged extension in headless Firefox,
right-clicks a table in a fixture page, chooses an item from Firefox's own
**Copy table as** menu, and checks the clipboard and the in-page message. The
message lives in a closed shadow root that page scripts can't reach; the tests
read it through WebDriver's Get Element Shadow Root command, which geckodriver
answers for closed roots too. It is not part of `verify` because it needs a
browser:

```powershell
bun run package
bun run test:e2e
```

Firefox is taken from `FIREFOX_BIN`, or `firefox` on `PATH`. geckodriver is
taken from `GECKODRIVER_BIN`, then `$GECKOWEBDRIVER/geckodriver`, then
`geckodriver` on `PATH`. Failure screenshots and the geckodriver log are written
to `.copy-table-test-output/e2e/`.

## Load temporarily in Firefox

```powershell
bun run start:firefox
```

The command first creates a fresh `dist/` directory and then invokes Firefox
through `web-ext`. Alternatively, open `about:debugging#/runtime/this-firefox`,
choose **Load Temporary Add-on**, and select `dist/manifest.json` after
`bun run build`.

On a normal top-level page or same-origin embedded document containing a semantic `<table>`, right-click a cell, expand
**Copy table as**, then select **Rich text**, **HTML code**, **Markdown**, **Plain text**, **CSV**, or **JSON**.
The closest table containing the clicked element is copied. ARIA tables and
grids built from other elements (`role="table"`, `"grid"` or `"treegrid"`) are
copied the same way: whichever `<table>` or ARIA root is closest to the clicked
element wins. Virtualized grids, which keep only the visible rows in the page,
are copied as rendered: rows that have scrolled out of the page are not
included, and Copy Table does not scroll to load them. A short in-page
message confirms success and reports the copied table's size, for example
"Copied 42 rows × 5 columns as CSV." (every row counts, header and footer rows
included). The message is drawn inside a closed shadow root, so
the page's own CSS can't hide or restyle it. **Rich text** copies are written as HTML rich text, so they
paste as a real table into spreadsheets, documents and email; plain-text paste
targets such as terminals receive the tab-separated plain-text rendering
instead. (Firefox releases without the async `ClipboardItem` API fall back to
copying the HTML markup as text.) **HTML code** copies the same HTML markup as
plain text instead, for pasting into code editors such as VS Code. **JSON** copies an array of objects keyed by the header row (or an array of arrays when the table has no header row), with every value kept as the displayed text. Outside a table or after a clipboard rejection, an
in-page message explains the failure. If Firefox blocks page injection, a fixed
extension notification explains that the protected page cannot be accessed. If
the page or frame disappears after injection and the extraction response or
outcome cannot be delivered, a different fixed payload-free notification
reports that delivery failed after any payload reference is released. In every
failure case, the existing clipboard is left unchanged.

### Keyboard shortcut

Press **Alt+Shift+C** (**Control+Shift+C** on macOS) to copy the table you are
working in as **CSV** without opening a menu. Copy Table uses, in order:

1. the selected text, if you have selected some;
2. otherwise the focused element, such as a link or form control reached with
   Tab;
3. otherwise the caret a click leaves behind, so clicking a cell and pressing
   the shortcut copies that cell's table.

If focus is inside a same-origin embedded frame, the frame's selection or focus
is used; cross-origin frames are never read. The closest containing table is
copied, as with the context menu, and the same in-page message reports the
result, including "No table found at the selected location." when the
selection or focus is not in a table. The shortcut uses the same permissions as
the menu: Firefox grants `activeTab` for the current tab when you press it.

Firefox reserves Ctrl+Shift+Y and many other combinations for itself, so the
default avoids them. To change or remove the shortcut, open `about:addons`,
click the gear (⚙) menu, choose **Manage Extension Shortcuts**, and edit
**Copy the table at the selection or focus as CSV** under Copy Table. The
toolbar popup shows the combination currently bound (or says none is set) and
has a **Change shortcut** button that opens the same page.

The [end-to-end tests](#end-to-end-tests) cover this flow in real Firefox on
every pull request: every format on every reviewed fixture, nested tables,
right-clicks outside any table, tables in same-origin frames, and a page whose
CSS tries to hide the in-page message. A separate suite presses the keyboard
shortcut through Firefox's own key handling and checks a selected cell, a
clicked cell, a focused link, a selection outside any table, and a focused
same-origin frame. Cases that
need a protected page, a cross-origin frame, a frame removed mid-copy, or
keyboard-only menu navigation are still checked by hand; record them in
[`specs/002-copy-as-formats/validation-record.md`](specs/002-copy-as-formats/validation-record.md)
before release.

## Package and inspect

```powershell
bun run package
```

The command rebuilds before packaging and writes exactly one unsigned Firefox
archive (currently a `.zip`) to `web-ext-artifacts/`. The archive contains only
`manifest.json`, `background.js`, `content/content-handler.js`,
`popup/index.html`, `popup/popup.js`, `popup/popup.css`, `icons/table.svg`, and
`icons/table-16.svg`. Both generated directories are ignored by Git and must not
be edited by hand.

Each archive is generated with a fixed entry order, timestamp, file mode, and
compression settings. Packaging the same committed input twice produces the
same archive SHA-256 hash.

## Dry-run and publish a Firefox release

Before creating a tag, reproduce the complete release candidate without AMO
credentials:

```powershell
bun run release:dry-run v1.1.0
```

The stable tag must exactly match both package and manifest versions. The dry
run executes every local gate and writes both the unsigned extension ZIP and
`copy-table-source-1.1.0.zip`, printing a SHA-256 digest for each without
contacting AMO.

Public submission is handled only by `.github/workflows/publish-firefox.yml`
for a pushed `vX.Y.Z` tag. The repository owner must create a protected
`firefox-production` GitHub environment with environment secrets
`AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, plus a tag ruleset matching `v*.*.*`
that blocks tag updates and deletions. The workflow also rejects deleted,
forced, or non-new tag events. The first successful listed-channel submission
registers the permanent `copy-table@peterelmwood.com` identity and listing
metadata with AMO; later tags submit new versions of the same listing.

A green publish workflow means submitted to AMO and pending review, not
publicly available. The run summary records the exact revision and SHA-256
digests, and the unsigned extension and reviewer-source archives are retained
for 30 days. A known AMO validation or API rejection is reported as a failed
gate. If the submission times out, loses its response, or otherwise has an
uncertain result, treat the outcome as ambiguous: inspect the AMO Developer Hub
before rerunning the same version to avoid a duplicate submission.

## Troubleshooting

- **`web-ext` cannot find Firefox:** Confirm `node --version` reports Node 24
  or later and that Firefox desktop is installed. Use the manual
  `about:debugging#/runtime/this-firefox` fallback after `bun run build`.
- **Firefox reports a startup error or the menu does not appear:** Open
  `about:debugging#/runtime/this-firefox`, select Copy Table, and inspect its
  error details. Rebuild with `bun run clean` followed by `bun run build` before
  loading `dist/manifest.json` again.
- **Copy reports no table:** Right-click a cell inside a semantic `<table>` or
  an ARIA table or grid (an element with `role="table"`, `"grid"` or
  `"treegrid"` whose rows have `role="row"`); visually table-like `<div>`
  layouts without these roles are not supported. With the keyboard shortcut,
  first select some text in the table or click one of its cells.
- **A copied grid is missing rows:** Virtualized grids only keep the rows on
  screen in the page, so only those rows are copied. Scroll to the rows you
  need, or use the site's own export, then copy again.
- **The keyboard shortcut does nothing:** Another extension or your desktop
  environment may own Alt+Shift+C. Pick another combination under
  `about:addons` → ⚙ → **Manage Extension Shortcuts**.
- **Copy reports that the page cannot be accessed:** Browser-protected pages
  and tables inside cross-origin embedded documents cannot be inspected under
  the approved permission set. Try the same action on a normal top-level HTTPS
  page or a same-origin frame.
- **Copy reports that the result could not be delivered:** The page navigated,
  the frame disappeared, or access changed while the operation was in progress.
  Retry from the current page; Copy Table does not retry automatically.
- **Clipboard access fails:** Confirm Firefox is allowed to write to the
  clipboard, then retry the explicit menu action. Copy Table never reads the
  clipboard and does not retry a rejected write.
- **A generated file seems stale:** Run `bun run clean` before `bun run verify`
  or `bun run package`. A failed verification removes `dist/` and the release
  archive rather than leaving it as a candidate.
- **Mozilla lint warning:** `BACKGROUND_SERVICE_WORKER_IGNORED` is an expected
  non-blocking Firefox compatibility warning; lint errors are failures and must
  be resolved before packaging.
- **Release tag is rejected:** Use an exact stable tag such as `v1.0.0`, and
  confirm it matches `package.json` and `src/manifest.json` before retrying.
- **Firefox submission outcome is unclear:** Inspect the version in the AMO
  Developer Hub first. Do not rerun the same version until you know the prior
  upload was not accepted.

## Privacy, permissions, and boundaries

The manifest declares exactly `activeTab`, `clipboardWrite`, `menus`,
`notifications`, and `scripting`. The notification capability is limited to
fixed protected-page feedback after injection rejection and one fixed
payload-free fallback if a started extraction/outcome message cannot be
delivered; it receives no page data. The manifest declares no host permissions, optional permissions,
content scripts, clipboard-read authority, storage, telemetry, or network
destinations. The keyboard shortcut is a manifest `commands` entry, which needs
no permission of its own. Access is scoped to the user-selected menu action or
shortcut and supported
top-level or same-origin document in its active tab. Cross-origin embedded
documents are explicitly out of scope rather than covered by broader host
authority. Firefox Manifest V3 is the only supported runtime; Chromium
packaging and validation are intentionally deferred.

The toolbar icon is two SVG files under `src/icons/`: `table.svg` carries the
full drawing for 32px and above, and `table-16.svg` is a separately drawn
16px cut rather than the same artwork scaled down. Both adapt to the active
theme through a `prefers-color-scheme` media query inside the SVG, so no
`theme_icons` pair is required, and neither file paints a background — the
duplicate plate is masked rather than covered, so the icon carries no assumption
about the toolbar color. The icons contain no script, no event handlers, and no
remote references; `tests/unit/manifest.test.ts` enforces all three.

Browser-facing code is isolated in `src/background.ts`, the clipboard,
context-menu, message, and runtime adapters under `src/browser/`, and
`src/content/`; extraction and serializers live under `src/table/`. The
deterministic package gate rejects unexpected files, source maps, remote-code
markers, and likely embedded secrets.

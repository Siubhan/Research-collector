# Research Collector

A Firefox desktop extension for collecting quotes and source links across research projects.
The interface follows Firefox's language (Russian or English, with English as fallback).

## Start collecting

1. Select text on a web page or a PDF with a text layer. Open the context menu and choose Research Collector.
2. Save directly, add a comment or send a quote to a different project without switching. A check mark on the toolbar confirms a quick save. Repeated text in the same project prompts for confirmation.
3. Open the sidebar, click the project name to search or pin a project, and use **All projects** to search across collections. Select multiple results to move them or export JSON, TXT or Markdown.
4. Open a quote to read it, copy the text and source, or edit notes and tags. Web references use the saved title, URL and capture date. Verify bibliographic details against the original.

Use **+ Note** to write without a source in the active project. In the editor, enter a section name or choose an existing one. Drag an entry onto a section above the list to move it. Empty sections disappear. For quotes, enter the page or range manually. In reading mode, click a tag to filter or mark an entry as used.

Edit **Source details** on a quote to set the author, publication title, publisher and year for the same URL in this project. Sort by source to group quotes. **Sources** lists the active project’s references using a GOST-style web template. Verify the dates and publication details. **Word** exports the project or selection by section with numbered citations and references. All processing is local.

Open **Library ↗** from the sidebar or popup for a dedicated tab. At 840 pixels and wider, select an entry on the left to read on the right. Press Esc to close it. Settings control list density and entry text size in all open views. Counts cover only the main text, including spaces in the character count.

In the sidebar, press `/` to search and `Esc` to close an editor or leave selection mode. Save edits or a new quote with Ctrl+Enter (Command+Enter on macOS). The gear opens theme settings.

## Data and recovery

**Data** shows project totals, JSON backup and import. Open **Trash** directly from the header to restore or permanently delete items. Restore wanted items before making a backup. Trash is excluded and remains in local storage until purged. Import creates separate projects with new IDs and accepts a backup or single-project JSON. TXT and Markdown exports are also available. See [privacy](PRIVACY.md).

## Development and release

- In Firefox desktop 131+, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json`. Use a separate profile to test updates.
- Run `node --test tests/*.test.cjs` with Node.js 22. Run `bash scripts/package.sh` with Node.js, zip and unzip installed.
- GitHub Actions runs tests and uploads the unsigned ZIP as an artifact. Signed distribution requires a separate Mozilla Add-ons submission. The data collection declaration is recognized on desktop Firefox 140 and later.
- Release materials are in [store](store/). The ZIP excludes tests, store assets and development files.

## License

Apache License 2.0

## Opera desktop preview

Run `bash scripts/package.sh --opera` from the repository root to build both
packages, then `node --test tests/*.test.cjs`. The Opera test reads the resulting ZIP.
The Opera package uses Manifest V3 and opens the library in a dedicated window.
Firefox keeps its native sidebar. Each browser has separate local storage.

For a local test, extract `web-ext-artifacts/research-collector-opera-3.2.0.zip`,
open `opera://extensions`, enable developer mode and load the extracted folder.
Check the selection menu on an ordinary HTTPS page, quick comments, duplicate
detection, library window reuse, saving after a minute of inactivity, and all
export formats. Import a test JSON backup to verify the transfer from Firefox.
Use the original Opera ZIP for a store submission, without repacking the folder.

# Research Collector

A Firefox desktop extension for collecting quotes and source links across research projects.
The interface follows Firefox's language (Russian or English, with English as fallback).

## Start collecting

1. Select text on a web page or a PDF with a text layer. Open the context menu and choose Research Collector.
2. Save directly, add a comment or send a quote to a different project without switching. A check mark on the toolbar confirms a quick save. Repeated text in the same project prompts for confirmation.
3. Open the sidebar, click the project name to search or pin a project, and use **All projects** to search across collections. Select multiple results to move them or export JSON.
4. Open a quote to read it, copy the text and source, or edit notes and tags. Web references use the saved title, URL and capture date. Verify bibliographic details against the original.

In the sidebar, press `/` to search and `Esc` to close an editor or leave selection mode. Save edits or a new quote with Ctrl+Enter (Command+Enter on macOS). The gear opens theme settings.

## Data and recovery

**Data** shows project totals, JSON backup, import and trash. Restore wanted items before making a backup. Trash is excluded and remains in local storage until purged. Import creates separate projects with new IDs and accepts a backup or single-project JSON. TXT and Markdown exports are also available. See [privacy](PRIVACY.md).

## Development and release

- In Firefox desktop 131+, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `manifest.json`. Use a separate profile to test updates.
- Run `node --test tests/*.test.cjs` with Node.js 22. Run `bash scripts/package.sh` with Node.js, zip and unzip installed.
- GitHub Actions runs tests and uploads the unsigned ZIP as an artifact. Signed distribution requires a separate Mozilla Add-ons submission. The data collection declaration is recognized on desktop Firefox 140 and later.
- Release materials are in [store](store/). The ZIP excludes tests, store assets and development files.

## License

Apache License 2.0

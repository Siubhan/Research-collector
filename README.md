# Research Collector

Firefox extension for saving quotes and sources while writing research papers and essays.

## Features

- Save quotes via right-click context menu
- Optional title and comment for each quote
- Sessions (projects) with color coding
- Sidebar with search and preview
- Text Fragment links — clicking a source jumps to the exact quote on the page
- Export to JSON and TXT
- All data stored locally, no network requests

## License

Apache License 2.0

## Data and recovery

Use **Данные** in the sidebar to download a JSON backup of all current works.
Restore any wanted items from the trash first. Import accepts this backup or a
single exported work and creates separate works with new IDs. It does not load
favicons from imported files. Deleted items remain in local storage until purged.

The web reference template uses the saved page title, URL and date of capture.
Verify publication details against the source before submitting a bibliography.

Run storage tests from the project root with `node --test tests/storage.test.cjs`.

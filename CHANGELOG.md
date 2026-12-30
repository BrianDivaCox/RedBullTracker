# Red Bull Master Tracker - Changelog

## [v5.2.4] - 2026-12-30
### Automation
- Upgraded Flavor Radar workflow runner to Node 24.
- Configured GitHub repository secret for authenticated flavor writes.

## [v5.2.3] - 2026-12-26
### Security
- Unified GitHub Pages staging with secure public stage script.
- Added spreadsheet formula escaping for flavor and country fields.
- Enforced fail-closed OAuth audience check and 16-char secret minimum.

## [v5.2.2] - 2026-12-26
### Installable App (PWA)
- Added in-page PWA Install App button in header.
- Added manifest, service worker, and custom app icons.
- Added iOS Safari Add to Home Screen dialog.

## [v5.2.1] - 2026-12-26
### Hosting & Deployment
- Deployed dedicated Firebase Hosting at redbulltracker.web.app.
- Isolated public web builds with predeploy security checks.
- Added no-cache headers for instant update reloads.

## [v5.2.0] - 2026-12-26
### Security & Fixes
- Secured backend writes with OAuth and secret authentication.
- Escaped all flavor cards to block XSS injections.
- Isolated public GitHub Pages builds from backend files.
- Fixed manual sync button and preserved local checkboxes.
- Paused background polling automatically on hidden browser tabs.
- Added stale-tab auto-reload and tightened database counter rules.
- Hardened flavor crawler against restaurant and duplicate listings.
### UI Remodel
- Compact mobile header reveals 4+ cards above fold.
- Added edition-colored can accents and slim progress bar.

## [v5.1.1] - 2026-12-03
### Fixed
- Added write permissions and 30-day heartbeat to flavor_radar workflow.

## [v5.1.0] - 2026-10-10
### Added
- Added The Apple Edition (Fuji Apple and Ginger).
- Synchronized live Google Sheet catalog to 72 flavors.

## [v5.0.0] - 2026-10-10
### Added
- Master catalog expanded to 71 flavors through 2026.
- Purged all duplicate, foreign, and clutter listings.
- Fully preserved all your previously logged flavors.
- Added upcoming 2025 and 2026 limited editions.
- Added Organics collection and Japanese regional exclusives.
- Enhanced sugar free and seasonal filter accuracy.

## [v4.9.0] - 2026-08-13
### Added
- Added automated daily crawler for uncataloged flavor discovery.
- Expanded backend API for automated ingestion and deduplication.

## [v4.8.2] - 2026-08-13
### Added
- Added live auto-sync polling and tab-focus refresh.
- Added interactive sync status indicator in bottom bar.

## [v4.8.1] - 2026-08-13
### Added
- Added comprehensive repository guardrails and security ignore patterns.

## [v4.8.0] - 2026-08-13
### Added
- Added real-time micro-pill badge counts on all filters.

## [v4.7.0] - 2026-08-13
### Added
- Moved site telemetry counters to bottom status bar.
- Expanded tracker board to high-focus 3-column metric layout.

## [v4.6.0] - 2026-08-13
### Added
- Added hide discontinued toggle to recalibrate active stats.
- Added dedicated seasonal filter for limited editions.
- Saved user toggle preference in local storage.

## [v4.5.3] - 2026-08-13
### Added
- Connected live spreadsheet synchronization engine to pull checklists.

## [v4.5.2] - 2026-08-13
### Added
- Configured direct spreadsheet data service with error handling.

## [v4.5.1] - 2026-08-13
### Added
- Deployed real-time database validation security policies.

## [v4.5.0] - 2026-08-13
### Added
- Connected view counters and concurrent online presence listeners.
- Added local caching layer for offline resilience.
- Real-time progress percentage recalculations on card interaction.
- Added quick filter options for category management.

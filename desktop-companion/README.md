# RaidPlanner Gargul Sync (Desktop Companion)

Bidirectional Windows system-tray companion app connecting **RaidPlanner** (`gargul-sync` Edge Function) and **Gargul v8.1.9** (`SavedVariables\Gargul.lua`).

## Features

- **Website → Gargul**: Pulls the active week's soft reserves, hard reserves, and BLP bonus rolls, compresses them into the exact Gargul v8.1.9 import string (`zlib.deflateSync` level 9 + base64), and copies it straight to your clipboard.
- **Gargul → Website**: Watches `Gargul.lua` for `/reload` or logout changes (debounced 2s), parses `GargulDB["AwardHistory"]`, enriches items with all Forever raid metadata from `src/catalog.json`, and uploads new awards automatically.
- **Finalize Week**: One-click button to lock a week and apply BLP bonus roll adjustments.
- **System Tray**: Closing the window hides it to the Windows tray with quick actions (**Copy Active SR String**, **Upload Loot History Now**, **Quit**).

## Setup (3 Steps)

1. Install dependencies:
   ```powershell
   cd desktop-companion
   npm install
   ```
2. Launch the companion app:
   ```powershell
   npm start
   ```
   (Enter your **Guild Sync Token**, verify the auto-detected `Gargul.lua` path, and click **Save Config**.)
3. Build the Windows NSIS installer (optional):
   ```powershell
   npm run build:win
   ```
   The installer is written to `desktop-companion/dist/`.

## Useful Scripts

- `npm run test:parser` — Runs synthetic edge-case tests, exporter round-trip verification, and parses your local `Gargul.lua` if present.
- `npm run sync:catalog` — Regenerates `src/catalog.json` from `../src/data/foreverLootCatalog.ts`.

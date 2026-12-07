# WoW: Forever — Raid Planner & Buff Matrix

A raid split drafting and class/spec buff coverage planner for **World of Warcraft: Forever** (Level 60 Classic+).

## Features
- **Raider Roster & Guild View**: Add, search, filter, bulk-import, and organize raiders across all 9 classes and specs (`By Class`, `By Role`, and `Table` views).
- **Size-Aware Flex Roles**: Configure optional off-specs per raider (e.g., Warrior playing `Protection` in `10-Man` and `Fury` in `20-Man` / `40-Man`) with automatic switching and 1-click toggles inside raid slots.
- **Flexible Raid Splits**: Plan `10-Man`, `20-Man`, or `40-Man` raids across 1–8 separate raid groups (e.g., `(2) × 10-Man`), with drag-and-drop drafting and **Auto-Balance**.
- **Live Buff & Utility Matrix**: Tracks *WoW: Forever* raid-wide buffs, core stat buffs/blessings, 5-player party-only utilities, and raid debuffs independently for each raid group.
- **Persistence & JSON Backup**: Automatically saves to `localStorage` with JSON import/export.

## Development
```bash
npm install
npm run dev
```

## Production Build & Cloudflare Pages
- **Build command**: `npm run build`
- **Build output directory**: `dist`

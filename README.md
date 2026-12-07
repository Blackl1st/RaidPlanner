# WoW: Forever — Raid Planner & Buff Matrix

A raid split drafting and class/spec buff coverage planner for **World of Warcraft: Forever** (Level 60 Classic+).

## Features
- **Raider Roster & Guild View**: Add, search, filter, bulk-import, and organize raiders across all 9 classes and specs (`By Class`, `By Role`, and `Table` views).
- **Size-Aware Flex Roles**: Configure optional off-specs per raider (e.g., Warrior playing `Protection` in `10-Man` and `Fury` in `20-Man` / `40-Man`) with automatic switching and 1-click toggles inside raid slots.
- **Flexible Raid Splits**: Plan `10-Man`, `20-Man`, or `40-Man` raids across 1–8 separate raid groups (e.g., `(2) × 10-Man`), with drag-and-drop drafting and **Auto-Balance**.
- **Live Buff & Utility Matrix**: Tracks *WoW: Forever* raid-wide buffs, core stat buffs/blessings, 5-player party-only utilities, and raid debuffs independently for each raid group.
- **Persistence & JSON Backup**: Automatically saves to `localStorage` with JSON import/export.
- **Multi-Officer Live Sync & Officer Lock (Optional via Supabase)**: Raiders get a live read-only view while officers unlock editing with a guild passcode; changes sync across tabs in real time.

## Development
```bash
npm install
npm run dev
```

## Optional: Supabase Live Sync & Officer Lock
1. Create a free project at [supabase.com](https://supabase.com).
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase **SQL Editor** (update `'ChangeMe123!'` to your guild's officer passcode).
3. Add these environment variables in `.env.local` (for local dev) and in **Cloudflare Pages → Settings → Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Redeploy on Cloudflare Pages.

## Production Build & Cloudflare Pages
- **Build command**: `npm run build`
- **Build output directory**: `dist`

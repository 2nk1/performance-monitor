# Performance Monitor

Scouting-Tool zur Leistungs- und Wachstumsentwicklung von Spielern.
Statische React-SPA mit Supabase als Backend. Das Projekt nutzt **kein** Next.js.

## Stack

- Vite 7, React 19, TypeScript 5, React Router 7 (`createBrowserRouter` in `src/App.tsx`)
- TanStack Query für Datenzugriff, Supabase (Auth + Postgres)
- Tailwind CSS 4, Recharts 3 für Diagramme
- Vitest 4, ESLint 9, Prettier 3
- Deployment über GitHub Pages (`.github/workflows/deploy-pages.yml`), Basis-Pfad `/performance-monitor/`

## Befehle

- `npm run dev` – Entwicklungsserver
- `npm test`, `npm run lint`, `npx tsc -b`, `npm run format`, `npm run build` – vor jedem PR ausführen
- `npm run format:write` – formatieren; nur geänderte Dateien, nicht ungefragt das ganze Repo
- `npm run supabase:types` – Typen aus der lokalen Supabase-Instanz generieren (`--local`)

## Struktur

- `src/pages` – eine Datei pro Route (`*-page.tsx`), `src/components` – wiederverwendbare Komponenten
- `src/lib/data.ts` – Abfragen, `src/lib/mutations.ts` – Schreibzugriffe, `src/lib/types.ts` – Typen
- `src/lib/growth` – Wachstumsauswertung: KiGGS-Perzentilen (`percentiles.ts`, Tabelle in `reference/`),
  Khamis-Roche, Mirwald/Sherar, Wachstumsrate
- `src/lib/supabase/database.types.ts` – generierte Typen, nicht von Hand ändern
- `supabase/migrations` – SQL-Migrationen (Format `YYYYMMDDHHMMSS_name.sql`)
- Import-Alias `@/` zeigt auf `src/`

## Konventionen

- UI-Texte, Code-Kommentare, Commit-Messages und PR-Beschreibungen auf Deutsch.
- Fachlogik gehört nach `src/lib/`, Komponenten bleiben möglichst frei davon.
- Tests liegen neben dem Code (`*.test.ts`) und decken vor allem die Logik in `src/lib/` ab.
- Wachstumsreferenz ist ausschließlich KiGGS (RKI). Keine anderen Referenzen (CDC, WHO) einmischen.
- Secrets nur in `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), nie committen.

## Datenbankänderungen

Die App wird per GitHub Pages ausgeliefert, die Datenbank separat. Beide ändern sich nie gleichzeitig. Deshalb bei Spalten und Tabellen in zwei Schritten arbeiten (expand/contract):

1. Neue Spalte anlegen und Daten übernehmen, App-Version ausrollen.
2. Erst danach die alte Spalte in einer eigenen Migration entfernen.

Nie Spalten entfernen, die die live App noch liest. Nach dem Merge den Deploy-Workflow abwarten, bevor der zweite Schritt folgt. Zwei Merges kurz hintereinander können sich im Deploy überholen: dann den Workflow manuell neu starten.

# Performance Monitor – Hinweise für Agents

Scouting-Tool für die Entwicklung von Spielern: Leistungstests, Vergleiche und Wachstumsanalyse.

## Stack

- **Kein Next.js.** Das ist eine statische React-SPA mit Vite 7, React 19, React Router 7 und TanStack Query 5.
- **Backend:** Supabase (`@supabase/supabase-js`). Der Client liegt in `src/lib/supabase/client.ts`, die generierten Typen in `src/lib/supabase/database.types.ts`.
- **UI:** Tailwind CSS 4 und Recharts 3 für alle Diagramme.
- **Tests:** Vitest 4.
- **Deployment:** GitHub Pages über `.github/workflows/deploy-pages.yml`.

## Struktur

- `src/pages/`: Seiten (Routen)
- `src/components/`: UI-Komponenten und Diagramme
- `src/lib/`: Logik ohne UI (Berechnungen, Datenzugriff, Formulare), Tests liegen daneben als `*.test.ts`
- `src/lib/growth/`: Wachstumsanalyse, darin unter anderem:
  - KiGGS-Perzentilen (`percentiles.ts`, Daten in `reference/kiggs-height.ts`)
  - Khamis-Roche
  - Mirwald/Sherar
  - Bayes-SITAR (`bayes-sitar.ts`, Kurve abgeleitet aus KiGGS mit `scripts/fit-bayes-sitar.py`)
  - Wachstumsrate und PHV
  - Verläufe
- `supabase/migrations/`: SQL-Migrationen, benannt als `YYYYMMDDHHMMSS_beschreibung.sql`
- Imports über den Alias `@/` (zeigt auf `src/`)

## Befehle

```bash
npm run dev            # Entwicklungsserver
npm test               # Vitest
npm run lint           # ESLint
npm run format         # Prettier-Check
npm run format:write   # Prettier anwenden
npm run build          # Produktions-Build
npm run supabase:types # DB-Typen aus lokalem Supabase neu erzeugen
```

Vor einem PR müssen `npm test`, `npm run lint` und `npx tsc -b` fehlerfrei laufen. Geänderte Dateien müssen Prettier-konform sein.

## Konventionen

- **Sprache:** UI-Texte, Code-Kommentare und Commit-Nachrichten auf Deutsch. Bezeichner im Code auf Englisch.
- **Logik vom UI trennen:** Berechnungen gehören nach `src/lib/` und brauchen Tests. Komponenten bleiben schlank.
- **DB-Typen:** Aus `database.types.ts` ableiten, siehe `src/lib/types.ts`. Bei Schemaänderungen eine Migration anlegen und die Typen neu erzeugen.

## Wachstumsreferenz (KiGGS)

- **Datenbasis:** Die KiGGS-Tabelle (P3, P50, P97) reicht von 0 bis 18 Jahren. Zwischen den Tabellenwerten wird monoton kubisch interpoliert (PCHIP).
- **Fortschreibung:** Von 18 bis 21 Jahren (`REFERENCE_MAX_AGE`) wird jede Perzentile mit ihrer Steigung bei 18 fortgeschrieben, und das Wachstum läuft exponentiell aus (`EXTENSION_TAU`).
- **Darstellung:** Fortgeschriebene Werte sind keine Messdaten. Das Wachstumsdiagramm zeigt das Band ab 18 heller, ohne eigenen Legendeneintrag. `isExtrapolatedReference` sagt, ob ein Wert fortgeschrieben ist.
- **Keine fremden Kurven:** Keine CDC- oder WHO-Daten mit KiGGS mischen.

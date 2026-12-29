type SvgExportButtonProps = {
  onClick: () => void;
  /** Vollständige Beschreibung für Screenreader. */
  description: string;
};

export function SvgExportButton({ onClick, description }: SvgExportButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Aktuelle Ansicht als SVG-Datei herunterladen"
      aria-label={description}
      className="min-h-10 rounded-lg border border-card-border px-3 text-sm font-medium hover:bg-sage/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      SVG
    </button>
  );
}

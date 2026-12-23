import { CUSTOMER_BOOK_STYLES } from "@shared/bookStyles";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function StylePicker({
  selectedStyle,
  onSelect,
  compact = false,
}: {
  selectedStyle: string | null;
  onSelect: (styleId: string) => void;
  compact?: boolean;
}) {
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.2em] text-primary font-bold mb-3">Compare styles</p>
      <div className="flex gap-3 overflow-x-auto pb-3 mb-5" data-testid="style-thumbnail-strip">
        {CUSTOMER_BOOK_STYLES.map((style) => (
          <button
            key={style.key}
            type="button"
            onClick={() => onSelect(style.key)}
            className={cn(
              "shrink-0 w-24 rounded-xl border-2 overflow-hidden bg-white text-left",
              selectedStyle === style.key ? "border-primary ring-2 ring-primary/20" : "border-slate-200 hover:border-slate-300",
            )}
            data-testid={`thumb-style-${style.key}`}
            aria-pressed={selectedStyle === style.key}
            aria-label={style.name}
          >
            <img src={style.thumbnail} alt="" className="w-full aspect-square object-cover bg-slate-100" />
            <span className="block px-1.5 py-1 text-[10px] font-bold leading-tight">{style.name}</span>
            {style.wildcard ? <span className="block px-1.5 pb-1 text-[10px] font-bold uppercase tracking-wide text-primary-foreground">Wildcard</span> : null}
          </button>
        ))}
      </div>

      <div className={cn("grid gap-4", compact ? "grid-cols-2" : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3")}>
        {CUSTOMER_BOOK_STYLES.map((style) => (
          <button
            key={style.key}
            type="button"
            onClick={() => onSelect(style.key)}
            data-testid={`card-style-${style.key}`}
            className={cn(
              "group text-left rounded-xl border-2 overflow-hidden transition-all duration-300 relative bg-white",
              selectedStyle === style.key
                ? "border-primary ring-4 ring-primary/10 shadow-xl"
                : "border-transparent hover:border-slate-200 hover:shadow-lg shadow-sm",
            )}
          >
            <div className="relative overflow-hidden bg-slate-100 aspect-square">
              <img
                src={style.thumbnail}
                alt={style.name}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              {selectedStyle === style.key && (
                <div className="absolute inset-0 bg-primary/20 flex items-center justify-center backdrop-blur-[1px]">
                  <div className="bg-white rounded-full p-2 shadow-lg">
                    <Check className="w-6 h-6 text-primary" strokeWidth={3} />
                  </div>
                </div>
              )}
            </div>
            <div className="p-4">
              <h3 className="font-heading font-semibold text-lg mb-1 group-hover:text-primary transition-colors">
                {style.name}
                {style.wildcard ? <span className="ml-2 text-xs font-bold uppercase tracking-wide text-primary-foreground">Wildcard</span> : null}
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {style.description}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

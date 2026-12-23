import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Page = {
  text: string;
  image: string;
  type?: string;
  caption?: string;
};

export function ExampleFlipbook({ title, pages, coverImage }: { title: string; pages: Page[]; coverImage?: string }) {
  const [index, setIndex] = useState(-1);
  const page = index >= 0 ? pages[index] : null;

  return (
    <div className="bg-white rounded-2xl border border-border shadow-lg p-3 sm:p-4 min-w-0" data-testid="example-flipbook">
      <div className="aspect-square rounded-xl overflow-hidden bg-[#3d3126] relative flex items-center justify-center">
        {index < 0 ? (
          <div className="w-[78%] h-[86%] bg-[#f6f0e6] rounded-r-md shadow-2xl overflow-hidden flex flex-col">
            {coverImage ? <img src={coverImage} alt="" className="w-full h-[62%] sm:h-[70%] object-cover" /> : null}
            <div className="flex-1 flex flex-col items-center justify-center p-3 sm:p-6 text-center">
              <p className="text-[10px] sm:text-xs uppercase tracking-[0.2em] text-muted-foreground mb-2">Closed cover</p>
              <h2 className="font-heading text-xl sm:text-3xl font-bold text-primary-foreground leading-tight">{title}</h2>
              <p className="text-xs sm:text-sm text-muted-foreground mt-2 sm:mt-3">Open the cover to flip through every page.</p>
            </div>
          </div>
        ) : (
          <div className="w-full h-full bg-[#fdfbf7] relative flex flex-col">
            {page?.image ? (
              <img src={page.image} alt="" className={`w-full ${page.type === "action" ? "h-full object-cover" : "h-[58%] sm:h-[68%] object-cover"}`} />
            ) : null}
            <div className="p-3 sm:p-5 overflow-y-auto">
              <p className={`font-heading text-center ${page?.type === "action" ? "absolute bottom-6 left-3 right-3 text-2xl sm:text-3xl text-white drop-shadow" : "text-base sm:text-xl"}`}>
                {page?.caption || page?.text}
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 mt-4">
        <Button variant="outline" className="rounded-full px-3 sm:px-4" disabled={index < 0} onClick={() => setIndex((value) => value - 1)} aria-label="Previous page">
          <ChevronLeft size={16} className="sm:mr-1" /> <span className="hidden sm:inline">Previous</span>
        </Button>
        <span className="text-sm text-muted-foreground">{index < 0 ? "Cover" : `Page ${index + 1} of ${pages.length}`}</span>
        <Button variant="outline" className="rounded-full px-3 sm:px-4" disabled={index >= pages.length - 1} onClick={() => setIndex((value) => value + 1)} aria-label="Next page">
          <span className="hidden sm:inline">Next</span> <ChevronRight size={16} className="sm:ml-1" />
        </Button>
      </div>
    </div>
  );
}

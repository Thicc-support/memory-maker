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
    <div className="bg-white rounded-2xl border border-border shadow-lg p-4" data-testid="example-flipbook">
      <div className="aspect-square rounded-xl overflow-hidden bg-[#3d3126] relative flex items-center justify-center">
        {index < 0 ? (
          <div className="w-[78%] h-[86%] bg-[#f6f0e6] rounded-r-md shadow-2xl overflow-hidden flex flex-col">
            {coverImage ? <img src={coverImage} alt="" className="w-full h-[70%] object-cover" /> : null}
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground mb-2">Closed cover</p>
              <h2 className="font-heading text-3xl font-bold text-primary-foreground">{title}</h2>
              <p className="text-sm text-muted-foreground mt-3">Open the cover to flip through every page.</p>
            </div>
          </div>
        ) : (
          <div className="w-full h-full bg-[#fdfbf7] relative">
            {page?.image ? (
              <img src={page.image} alt="" className={`w-full ${page.type === "action" ? "h-full object-cover" : "h-[68%] object-cover"}`} />
            ) : null}
            <div className="p-5">
              <p className={`font-heading text-center ${page?.type === "action" ? "absolute bottom-8 left-4 right-4 text-3xl text-white drop-shadow" : "text-xl"}`}>
                {page?.caption || page?.text}
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between mt-4">
        <Button variant="outline" className="rounded-full" disabled={index < 0} onClick={() => setIndex((value) => value - 1)}>
          <ChevronLeft size={16} className="mr-1" /> Previous
        </Button>
        <span className="text-sm text-muted-foreground">{index < 0 ? "Cover" : `Page ${index + 1} of ${pages.length}`}</span>
        <Button variant="outline" className="rounded-full" disabled={index >= pages.length - 1} onClick={() => setIndex((value) => value + 1)}>
          Next <ChevronRight size={16} className="ml-1" />
        </Button>
      </div>
    </div>
  );
}

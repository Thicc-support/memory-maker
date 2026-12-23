import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { BOOK_PRICES, formatUsd } from "@shared/pricing";

export function FAQ({ compact = false }: { compact?: boolean }) {
  return (
    <section className="py-14 md:py-20 container mx-auto px-4 sm:px-6 max-w-4xl">
      <div className="text-center mb-10">
        <h2 className="font-heading text-3xl md:text-4xl font-bold mb-3 text-primary-foreground">Frequently asked questions</h2>
        <p className="text-muted-foreground text-lg">
          {compact ? "A few answers before you start." : "Everything you need to know about creating a family storybook keepsake."}
        </p>
      </div>

      <Accordion type="single" collapsible className="w-full bg-white p-8 rounded-2xl shadow-sm border border-border">
        <AccordionItem value="item-1">
          <AccordionTrigger className="text-lg font-bold">What kinds of books can I make?</AccordionTrigger>
          <AccordionContent className="text-muted-foreground text-base leading-relaxed">
            TaleWeaver books star the adult family members: Mom, Dad, grandparents, aunts, and uncles. The child is the reader. You can tell a career story, a trip, a life lesson, or a family tradition about that grown-up. Photos help with details, but the heart is the person and memory.
          </AccordionContent>
        </AccordionItem>

        {!compact && (
        <AccordionItem value="item-2">
          <AccordionTrigger className="text-lg font-bold">Do I need photos?</AccordionTrigger>
          <AccordionContent className="text-muted-foreground text-base leading-relaxed">
            No. Photos are optional. If you upload them, they help with people, places, uniforms, pets, homes, trips, and meaningful objects. You can still create a book from written memories alone.
          </AccordionContent>
        </AccordionItem>
        )}

        <AccordionItem value="item-3">
          <AccordionTrigger className="text-lg font-bold">How much does it cost?</AccordionTrigger>
          <AccordionContent className="text-muted-foreground text-base leading-relaxed">
            Digital books are {formatUsd(BOOK_PRICES.digital.amount)}. Softcover is {formatUsd(BOOK_PRICES.softcover.amount)}, and hardcover is {formatUsd(BOOK_PRICES.hardcover.amount)}. Printed books are reviewed before printing and ship to addresses in the United States and Canada.
          </AccordionContent>
        </AccordionItem>

        {!compact && (
        <AccordionItem value="item-4">
          <AccordionTrigger className="text-lg font-bold">Do I get to choose the title and cover?</AccordionTrigger>
          <AccordionContent className="text-muted-foreground text-base leading-relaxed">
            Yes. You can choose from suggested titles or write your own, then pick the cover direction and illustration style before generating the book. The style is saved with that book.
          </AccordionContent>
        </AccordionItem>
        )}

        <AccordionItem value="item-5">
          <AccordionTrigger className="text-lg font-bold">Do I get to preview the book?</AccordionTrigger>
          <AccordionContent className="text-muted-foreground text-base leading-relaxed">
            Yes. You can preview the generated book and edit pages before ordering. This is especially important for real family stories, names, places, and memories.
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="item-photos-deleted">
          <AccordionTrigger className="text-lg font-bold">What happens to my cast photos?</AccordionTrigger>
          <AccordionContent className="text-muted-foreground text-base leading-relaxed">
            Your photos, your choice. You can delete them right after your book is made, or save them privately to My Cast to make more books. Each saved cast member stays in My Cast. You can choose your cast for a new story, and you can delete any cast member, or all of them, from your account.
          </AccordionContent>
        </AccordionItem>

        {!compact && (
        <AccordionItem value="item-6">
          <AccordionTrigger className="text-lg font-bold">Are my photos and family details safe?</AccordionTrigger>
          <AccordionContent className="text-muted-foreground text-base leading-relaxed">
            Your private family details are used to create your book. We do not sell your information, and private uploads should only be used for your own book experience.
          </AccordionContent>
        </AccordionItem>
        )}
      </Accordion>
    </section>
  );
}

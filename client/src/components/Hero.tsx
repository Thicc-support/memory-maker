import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";

export function Hero() {
  return (
    <section className="px-4 sm:px-6 md:px-12 pt-6 pb-12 md:pt-10 md:pb-16">
      <div className="container mx-auto grid md:grid-cols-2 gap-8 md:gap-12 items-center">
        <div>
          <p className="inline-flex items-center rounded-full bg-accent text-accent-foreground font-bold text-sm px-4 py-2 mb-5 border border-white/50">
            Illustrated books starring the grown-ups kids love
          </p>
          <h1 className="font-heading text-4xl sm:text-5xl md:text-6xl font-bold leading-[1.1] mb-5 text-primary-foreground">
            Turn a real family moment into an illustrated book starring Mom, Dad, or another grown-up
          </h1>
          <p className="text-lg text-muted-foreground mb-7 leading-relaxed max-w-xl">
            The book is about the adult. The child is the reader. Answer a few guided questions, choose your cast and style, then preview every page before you order.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button asChild size="lg" className="w-full sm:w-auto rounded-full px-8 text-lg h-14 font-bold shadow-xl shadow-primary/20">
              <Link href="/create">
                Create your book
                <ArrowRight className="ml-2" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="w-full sm:w-auto rounded-full px-8 text-lg h-14 border-2 bg-transparent">
              <Link href="/examples">See example books</Link>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <figure className="rounded-3xl overflow-hidden border-4 border-white shadow-xl bg-white">
            <img
              src="/examples/my-mom-the-hero/page-01.jpg"
              alt="Animated Movie sample cover starring a nurse mom in a cape"
              className="w-full aspect-square object-cover"
              width={800}
              height={800}
            />
            <figcaption className="px-3 py-2 text-xs sm:text-sm font-medium text-muted-foreground">Sample cover</figcaption>
          </figure>
          <figure className="rounded-3xl overflow-hidden border-4 border-white shadow-xl bg-white mt-6 sm:mt-10">
            <img
              src="/examples/my-mom-the-hero/page-16.jpg"
              alt="Animated Movie action page of Mom coming home for a hug"
              className="w-full aspect-square object-cover"
              width={800}
              height={800}
            />
            <figcaption className="px-3 py-2 text-xs sm:text-sm font-medium text-muted-foreground">Action page: Best day ever!</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

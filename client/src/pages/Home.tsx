import { useState } from "react";
import { Navbar } from "@/components/Navbar";
import { Hero } from "@/components/Hero";
import { ProcessSteps } from "@/components/ProcessSteps";
import { FAQ } from "@/components/FAQ";
import { PricingSection } from "@/components/PricingSection";
import { HomeReviews } from "@/components/HomeReviews";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { EXAMPLE_BOOKS, OCCASIONS } from "@shared/examples";
import { CUSTOMER_BOOK_STYLES } from "@shared/bookStyles";
import { PRINT_TIMING_COPY } from "@shared/printTiming";
import { ChevronLeft, ChevronRight } from "lucide-react";

function FeaturedExample({ book }: { book: (typeof EXAMPLE_BOOKS)[number] }) {
  const previewPages = book.pages.filter((page) => page.image).slice(0, 4);
  const [index, setIndex] = useState(0);
  const page = previewPages[index];

  return (
    <article className="bg-white rounded-2xl border border-border shadow-sm overflow-hidden flex flex-col">
      <div className="aspect-square bg-[#f6f0e6] relative">
        {page?.image ? (
          <img src={page.image} alt={`${book.title} preview page ${index + 1}`} className="w-full h-full object-cover" loading="lazy" />
        ) : null}
      </div>
      <div className="flex items-center justify-between px-4 py-2 border-b border-border">
        <Button type="button" variant="ghost" size="sm" className="rounded-full min-h-11 min-w-11" disabled={index === 0} onClick={() => setIndex((value) => value - 1)} aria-label={`Previous preview page for ${book.title}`}>
          <ChevronLeft size={16} />
        </Button>
        <span className="text-xs text-muted-foreground">Flip preview {index + 1} of {previewPages.length}</span>
        <Button type="button" variant="ghost" size="sm" className="rounded-full min-h-11 min-w-11" disabled={index >= previewPages.length - 1} onClick={() => setIndex((value) => value + 1)} aria-label={`Next preview page for ${book.title}`}>
          <ChevronRight size={16} />
        </Button>
      </div>
      <div className="p-5 flex flex-col flex-1">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{book.theme}</p>
        <h3 className="font-heading text-2xl font-bold mt-1">{book.title}</h3>
        <p className="text-sm text-muted-foreground mt-2 flex-1">{book.summary}</p>
        <div className="flex flex-col gap-2 mt-4">
          <Button asChild variant="outline" className="w-full rounded-full">
            <Link href={`/examples/${book.slug}`}>Open example</Link>
          </Button>
          <Button asChild className="w-full rounded-full">
            <Link href={`/create?template=${book.slug}`}>Create a book like this</Link>
          </Button>
        </div>
      </div>
    </article>
  );
}

export default function Home() {
  const featured = EXAMPLE_BOOKS.filter((book) => book.featured).slice(0, 4);

  return (
    <div className="min-h-screen">
      <Navbar />
      <Hero />
      <ProcessSteps />

      <section id="examples" className="py-14 md:py-20 container mx-auto px-4 sm:px-6">
        <div className="text-center mb-10">
          <h2 className="font-heading text-3xl md:text-4xl font-bold mb-3 text-primary-foreground">Example books</h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Flip through a sample, then start a book like it. Sample characters are fictional.
          </p>
        </div>
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-6">
          {featured.map((book) => <FeaturedExample key={book.slug} book={book} />)}
        </div>
        <div className="text-center mt-8">
          <Link href="/examples" className="text-primary font-bold">See all example books</Link>
        </div>
      </section>

      <section id="styles" className="py-14 md:py-20 bg-white/50">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <h2 className="font-heading text-3xl md:text-4xl font-bold mb-3">Choose a style</h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              The same scene in five launch styles: a grandmother with silver hair, round glasses, a mint apron, and a coral cardigan pulling cookies from the oven. Hand-Painted Anime is the featured wildcard. Pick one to start a book in that look.
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {CUSTOMER_BOOK_STYLES.map((style) => (
              <Link key={style.key} href={`/create?style=${style.key}`} className="bg-white rounded-2xl border border-border overflow-hidden no-underline text-inherit hover:shadow-md">
                <img src={style.thumbnail} alt={`${style.name} style sample`} className="w-full aspect-square object-cover" loading="lazy" />
                <div className="p-3">
                  <h3 className="font-heading font-bold">{style.name}</h3>
                  {style.wildcard ? <p className="text-xs font-bold uppercase tracking-wide text-primary-foreground mt-1">Wildcard</p> : null}
                  <p className="text-xs text-muted-foreground mt-1">{style.description}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="cast" className="py-14 md:py-20 container mx-auto px-4 sm:px-6">
        <div className="bg-white rounded-3xl border border-border p-6 md:p-10 grid md:grid-cols-2 gap-8 items-center">
          <div>
            <h2 className="font-heading text-3xl md:text-4xl font-bold mb-4">My Cast</h2>
            <p className="text-muted-foreground text-lg leading-relaxed mb-4">
              Save the people who star in your books. Mix cast members from different stories, add someone new, and start a new story without uploading the same photos again.
            </p>
            <ul className="space-y-2 text-sm text-muted-foreground mb-6">
              <li>Your photos, your choice: delete them after the book is made, or save them to My Cast.</li>
              <li>Up to 5 cast members in one book.</li>
              <li>Start a new story with this cast from your account or a finished book.</li>
            </ul>
            <Button asChild className="rounded-full px-6">
              <Link href="/create">Create your book</Link>
            </Button>
          </div>
          <img
            src="/images/styles/animated-movie.jpg"
            alt="Sample cast member used to show saved people staying recognizable"
            className="w-full rounded-2xl object-cover aspect-square"
            loading="lazy"
          />
        </div>
      </section>

      <section id="inside" className="py-14 md:py-20 bg-white/50">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <h2 className="font-heading text-3xl md:text-4xl font-bold mb-3">What's inside</h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">A full keepsake, not a short photo booklet.</p>
          </div>
          <div className="grid md:grid-cols-2 gap-6 items-center">
            <ul className="space-y-4 text-lg">
              <li><strong>24, 32, or 40 pages</strong>, chosen to fit the reader.</li>
              <li><strong>A dedication page</strong> for the child who will read the book.</li>
              <li><strong>A “This book belongs to” page</strong> at the front.</li>
              <li><strong>Illustrated action pages</strong>, like a “Best day ever!” spread.</li>
            </ul>
            <figure className="rounded-3xl overflow-hidden border border-border bg-white shadow-sm">
              <img
                src="/examples/my-mom-the-hero/page-16.jpg"
                alt="Action page from My Mom, the Hero showing a joyful homecoming hug"
                className="w-full aspect-square object-cover"
                loading="lazy"
              />
              <figcaption className="p-4 text-center font-heading text-2xl">Best day ever!</figcaption>
            </figure>
          </div>
        </div>
      </section>

      <PricingSection />

      <section id="trust" className="py-14 md:py-20 container mx-auto px-4 sm:px-6">
        <div className="grid md:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-border p-6">
            <h2 className="font-heading text-xl font-bold mb-2">Preview every page before you buy</h2>
            <p className="text-muted-foreground">Read the story and check the pictures before you order.</p>
          </div>
          <div className="bg-white rounded-2xl border border-border p-6">
            <h2 className="font-heading text-xl font-bold mb-2">Your photos, your choice</h2>
            <p className="text-muted-foreground">Delete reference photos after the book is made, or save them privately to My Cast.</p>
          </div>
          <div className="bg-white rounded-2xl border border-border p-6">
            <h2 className="font-heading text-xl font-bold mb-2">Printed after review, then shipped</h2>
            <p className="text-muted-foreground">{PRINT_TIMING_COPY}</p>
          </div>
        </div>
      </section>

      <section id="occasions" className="py-14 md:py-16 bg-white/50">
        <div className="container mx-auto px-4 sm:px-6">
          <h2 className="font-heading text-3xl md:text-4xl font-bold mb-6 text-center">Books for the moment</h2>
          <div className="flex gap-3 overflow-x-auto pb-2 md:grid md:grid-cols-5">
            {OCCASIONS.map((occasion) => (
              <Link key={occasion.slug} href={`/occasions/${occasion.slug}`} className="shrink-0 rounded-2xl bg-white border border-border px-5 py-4 font-semibold text-primary-foreground no-underline">
                {occasion.title}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <HomeReviews />
      <FAQ compact />

      <section className="pb-16 container mx-auto px-4 sm:px-6">
        <div className="rounded-3xl bg-primary text-primary-foreground p-8 md:p-12 text-center">
          <h2 className="font-heading text-3xl md:text-4xl font-bold mb-3">Make the book starring the grown-up your child should read about</h2>
          <p className="mb-6">Start with Mom, Dad, a grandparent, aunt, or uncle. Preview every page before you buy.</p>
          <Button asChild size="lg" className="rounded-full px-8 font-bold bg-white text-primary-foreground hover:bg-white/90">
            <Link href="/create">Create your book</Link>
          </Button>
        </div>
      </section>

      <Footer />
    </div>
  );
}

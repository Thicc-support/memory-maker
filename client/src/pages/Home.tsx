import { Navbar } from "@/components/Navbar";
import { Hero } from "@/components/Hero";
import { ProcessSteps } from "@/components/ProcessSteps";
import { BookCard } from "@/components/BookCard";
import { Testimonials } from "@/components/Testimonials";
import { FAQ } from "@/components/FAQ";
import { PricingSection } from "@/components/PricingSection";
import { Footer } from "@/components/Footer";
import { Link, useLocation } from "wouter";
import { EXAMPLE_BOOKS, OCCASIONS } from "@shared/examples";

export default function Home() {
  const [, setLocation] = useLocation();
  const featured = EXAMPLE_BOOKS.filter((book) => book.featured).slice(0, 4);

  return (
    <div className="min-h-screen">
      <Navbar />
      <Hero />
      <ProcessSteps />

      <section className="py-20 container mx-auto px-6">
        <div className="bg-white rounded-3xl border border-border shadow-sm p-8 md:p-12">
          <div className="text-center mb-10">
            <h2 className="font-heading text-4xl font-bold mb-4 text-primary-foreground">Books you can create</h2>
            <p className="text-muted-foreground text-lg max-w-3xl mx-auto">
              TaleWeaver books star Mom, Dad, grandparents, aunts, and uncles, so the children who love them can read about the grown-ups.
            </p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-4">
            {OCCASIONS.map((occasion) => (
              <Link key={occasion.slug} href={`/occasions/${occasion.slug}`} className="rounded-2xl bg-primary/5 border border-primary/10 p-5 font-semibold text-primary-foreground no-underline">
                {occasion.title}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="examples" className="py-24 container mx-auto px-6">
        <div className="text-center mb-16">
          <h2 className="font-heading text-4xl font-bold mb-4 text-primary-foreground">Example books</h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Flip through a sample starring a grown-up, see the story inputs, and start a book like it. The child is the reader.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {featured.map((book, index) => (
            <BookCard
              key={book.slug}
              title={book.title}
              description={book.summary}
              image={book.pages[0]?.image || ""}
              ageRange={book.age}
              theme={book.theme}
              delay={index * 0.1}
              onClick={() => setLocation(`/examples/${book.slug}`)}
            />
          ))}
        </div>
        <div className="text-center mt-10">
          <Link href="/examples" className="text-primary font-bold">See all examples</Link>
        </div>
      </section>

      <PricingSection />
      <Testimonials />
      <FAQ />
      <Footer />
    </div>
  );
}

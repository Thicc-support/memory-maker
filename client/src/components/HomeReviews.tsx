import { HOMEPAGE_REVIEWS } from "@shared/reviews";

export function HomeReviews() {
  if (HOMEPAGE_REVIEWS.length === 0) return null;

  return (
    <section className="py-14 md:py-20 bg-primary/5" aria-labelledby="reviews-heading">
      <div className="container mx-auto px-4 sm:px-6">
        <h2 id="reviews-heading" className="font-heading text-3xl md:text-4xl font-bold mb-8 text-center">
          What families say
        </h2>
        <div className="grid md:grid-cols-3 gap-6">
          {HOMEPAGE_REVIEWS.map((review) => (
            <blockquote key={`${review.name}-${review.quote}`} className="bg-white rounded-2xl border border-border p-6">
              <p className="text-slate-700 mb-4">{review.quote}</p>
              <footer>
                <p className="font-bold">{review.name}</p>
                {review.role ? <p className="text-sm text-muted-foreground">{review.role}</p> : null}
              </footer>
            </blockquote>
          ))}
        </div>
      </div>
    </section>
  );
}

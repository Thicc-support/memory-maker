export type HomepageReview = {
  name: string;
  quote: string;
  role?: string;
};

// Leave this empty until the owner adds real customer reviews.
// The homepage hides the reviews section while this list is empty.
export const HOMEPAGE_REVIEWS: HomepageReview[] = [];

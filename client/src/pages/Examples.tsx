import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

type ExampleCard = {
  slug: string;
  title: string;
  summary: string;
  theme: string;
  age: string;
  cover: string;
  placeholderArt?: boolean;
};

export default function Examples() {
  const [books, setBooks] = useState<ExampleCard[]>([]);

  useEffect(() => {
    fetch("/api/examples").then((res) => res.json()).then(setBooks).catch(() => setBooks([]));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50/50">
      <Navbar />
      <div className="container mx-auto px-6 py-16">
        <h1 className="font-heading text-4xl font-bold mb-3">Example books</h1>
        <p className="text-muted-foreground max-w-2xl mb-10">
          Open a sample starring a grown-up, flip through every page, and start a book like it. The child is the reader. Sample characters are fictional.
        </p>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {books.map((book) => (
            <Link key={book.slug} href={`/examples/${book.slug}`} className="bg-white rounded-2xl border border-border overflow-hidden no-underline text-inherit shadow-sm hover:shadow-md">
              <img src={book.cover} alt="" className="w-full aspect-square object-cover bg-[#f6f0e6]" />
              <div className="p-5">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">{book.theme} · {book.age}</p>
                <h2 className="font-heading text-2xl font-bold mt-1">{book.title}</h2>
                <p className="text-sm text-muted-foreground mt-2">{book.summary}</p>
                {book.placeholderArt && <p className="text-xs text-amber-700 mt-3">Placeholder illustrations, pending owner-approved art.</p>}
              </div>
            </Link>
          ))}
        </div>
      </div>
      <Footer />
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ExampleFlipbook } from "@/components/ExampleFlipbook";
import { Button } from "@/components/ui/button";
import { StylePicker } from "@/components/StylePicker";
import { getBookStyle } from "@shared/bookStyles";

type ExampleBook = {
  slug: string;
  title: string;
  about: string;
  occasion: string;
  theme: string;
  style: string;
  age: string;
  pageCount: number;
  summary: string;
  placeholderArt?: boolean;
  pages: Array<{ text: string; image: string; type?: string; caption?: string }>;
};

export default function ExampleDetail() {
  const params = useParams<{ slug: string }>();
  const [book, setBook] = useState<ExampleBook | null>(null);
  const [selectedStyle, setSelectedStyle] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/examples/${params.slug}`).then((res) => (res.ok ? res.json() : null)).then((next) => {
      setBook(next);
      setSelectedStyle(next?.style || null);
    });
  }, [params.slug]);

  if (!book) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <p className="container mx-auto px-6 py-16 text-muted-foreground">Loading example…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/50">
      <Navbar />
      <div className="container mx-auto px-4 sm:px-6 py-12 grid lg:grid-cols-[1.3fr_0.7fr] gap-8">
        <div className="min-w-0">
          <ExampleFlipbook title={book.title} pages={book.pages} coverImage={book.pages[0]?.image} />
        </div>
        <aside className="bg-white rounded-2xl border border-border p-6 h-fit min-w-0">
          <h1 className="font-heading text-3xl font-bold">{book.title}</h1>
          {book.placeholderArt && <p className="text-sm text-amber-700 mt-2">These illustrations are labeled placeholders until the owner runs the seed script and approves the art.</p>}
          {!book.placeholderArt && <p className="text-sm text-muted-foreground mt-2">Sample {getBookStyle(book.style).name} illustrations for this fictional story.</p>}
          <h2 className="font-bold mt-6 mb-3">Story Inputs</h2>
          <dl className="space-y-2 text-sm">
            <div><dt className="text-muted-foreground">Who it's about</dt><dd>{book.about}</dd></div>
            <div><dt className="text-muted-foreground">Occasion / theme</dt><dd>{book.occasion} · {book.theme}</dd></div>
            <div><dt className="text-muted-foreground">Illustration style</dt><dd>{getBookStyle(selectedStyle || book.style).name}</dd></div>
            <div><dt className="text-muted-foreground">Reader age</dt><dd>{book.age}</dd></div>
            <div><dt className="text-muted-foreground">Page count</dt><dd>{book.pageCount} pages</dd></div>
            <div><dt className="text-muted-foreground">Summary</dt><dd>{book.summary}</dd></div>
          </dl>
          <div className="mt-6">
            <StylePicker compact selectedStyle={selectedStyle} onSelect={setSelectedStyle} />
          </div>
          <div className="flex flex-col gap-3 mt-6">
            <Link href={`/create?template=${book.slug}&style=${selectedStyle || book.style}`}>
              <Button className="w-full rounded-full">Create a book like this</Button>
            </Link>
            <a href={`/api/examples/${book.slug}/pdf`}>
              <Button variant="outline" className="w-full rounded-full">Download sample PDF</Button>
            </a>
          </div>
        </aside>
      </div>
      <Footer />
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";

export default function Occasion() {
  const params = useParams<{ slug: string }>();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    fetch(`/api/occasions/${params.slug}`).then((res) => (res.ok ? res.json() : null)).then(setData);
  }, [params.slug]);

  if (!data) {
    return <div className="min-h-screen"><Navbar /><p className="container mx-auto px-6 py-16">Occasion not found</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50/50">
      <Navbar />
      <div className="container mx-auto px-6 py-16">
        <h1 className="font-heading text-4xl font-bold">{data.title}</h1>
        <p className="text-muted-foreground mt-3 max-w-2xl">{data.blurb}</p>
        <div className="grid md:grid-cols-2 gap-6 mt-10">
          {data.examples.map((book: any) => (
            <div key={book.slug} className="bg-white rounded-2xl border border-border p-5">
              <h2 className="font-heading text-2xl font-bold">{book.title}</h2>
              <p className="text-sm text-muted-foreground mt-2">{book.summary}</p>
              <div className="flex gap-3 mt-4">
                <Link href={`/examples/${book.slug}`}><Button variant="outline" className="rounded-full">Preview book</Button></Link>
                <Link href={`/create?template=${book.slug}`}><Button className="rounded-full">Create a book like this</Button></Link>
              </div>
            </div>
          ))}
        </div>
      </div>
      <Footer />
    </div>
  );
}

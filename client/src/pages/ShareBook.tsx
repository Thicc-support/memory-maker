import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { Navbar } from "@/components/Navbar";
import { ExampleFlipbook } from "@/components/ExampleFlipbook";

export default function ShareBook() {
  const params = useParams<{ token: string }>();
  const [book, setBook] = useState<any>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    fetch(`/api/share/${params.token}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) setMissing(true);
        else setBook(data);
      });
  }, [params.token]);

  return (
    <div className="min-h-screen bg-slate-50/50">
      <Navbar />
      <div className="container mx-auto px-6 py-12 max-w-3xl">
        {missing && <p>This preview link is no longer available.</p>}
        {book && (
          <>
            <p className="text-sm text-muted-foreground mb-4">Shared preview. View only.</p>
            <ExampleFlipbook title={book.title} pages={book.pages} />
          </>
        )}
      </div>
    </div>
  );
}

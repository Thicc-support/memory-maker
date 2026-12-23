import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import { getBookStyle } from "@shared/bookStyles";

export default function AdminBookPreview() {
  const params = useParams<{ id: string }>();
  const [book, setBook] = useState<any>(null);

  useEffect(() => {
    fetch(`/api/admin/books/${params.id}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then(setBook);
  }, [params.id]);

  return (
    <AdminLayout>
      {!book ? <p>Book not found.</p> : (
        <div className="space-y-6">
          <div>
            <h2 className="font-heading text-3xl font-bold">{book.title}</h2>
            <p className="text-muted-foreground">{book.customer?.email} · {book.recipientName || "No recipient"} · {getBookStyle(book.style).name}</p>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {(book.pages || []).map((page: any, index: number) => (
              <div key={index} className="bg-white rounded-xl border overflow-hidden">
                {page.image && <img src={page.image} alt={`Page ${index + 1}`} className="w-full h-56 object-cover" />}
                <p className="p-4 text-sm">{page.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

import { useEffect, useState } from "react";
import { Link } from "wouter";
import { AdminLayout } from "@/components/AdminLayout";
import { getBookStyle } from "@shared/bookStyles";

export default function AdminBooks() {
  const [books, setBooks] = useState<any[]>([]);
  const [failed, setFailed] = useState<any[]>([]);

  useEffect(() => {
    fetch("/api/admin/books", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        setBooks(data.books || []);
        setFailed(data.failedGenerations || []);
      });
  }, []);

  return (
    <AdminLayout>
      <p className="text-sm text-muted-foreground mb-4">Saved reference photos stay private to the customer and are never shown here.</p>
      <div className="bg-white rounded-2xl border overflow-hidden mb-8">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="p-3">Book</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Style</th>
              <th className="p-3">Pages</th>
              <th className="p-3">Preview</th>
            </tr>
          </thead>
          <tbody>
            {books.map((book) => (
              <tr key={book.id} className="border-t">
                <td className="p-3">{book.title}</td>
                <td className="p-3">{book.customer.email}</td>
                <td className="p-3">{getBookStyle(book.style).name}</td>
                <td className="p-3">{book.pageCount}</td>
                <td className="p-3"><Link href={book.previewUrl} className="text-primary underline">Preview</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="font-bold mb-3">Failed generations</h2>
      <div className="space-y-3">
        {failed.length === 0 && <p className="text-sm text-muted-foreground">No failed generations.</p>}
        {failed.map((job) => (
          <div key={job.id} className="bg-white rounded-xl border p-4 text-sm">
            <p>{job.customer.email}</p>
            <p className="text-destructive">{job.error || "Generation failed"}</p>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}

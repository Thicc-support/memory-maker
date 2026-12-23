import { useSearch } from "wouter";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SupportContactForm } from "@/components/SupportContactForm";

export default function Contact() {
  const search = useSearch();
  const orderId = new URLSearchParams(search).get("order");

  return (
    <div className="min-h-screen">
      <Navbar />
      <section className="container mx-auto px-6 py-16 max-w-2xl">
        <SupportContactForm orderId={orderId} />
      </section>
      <Footer />
    </div>
  );
}

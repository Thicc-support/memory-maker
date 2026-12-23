import { MessageSquare, Users, BookOpen } from "lucide-react";

export function ProcessSteps() {
  const steps = [
    {
      icon: <MessageSquare size={28} aria-hidden="true" />,
      title: "1. Tell your story",
      description: "Answer guided questions about the person, trip, job, pet, or family moment.",
    },
    {
      icon: <Users size={28} aria-hidden="true" />,
      title: "2. Choose your cast and style",
      description: "Pick saved cast members or add new ones, then choose one of five launch illustration styles.",
    },
    {
      icon: <BookOpen size={28} aria-hidden="true" />,
      title: "3. Preview and order",
      description: "Preview every page, then order a digital book, softcover, or hardcover.",
    },
  ];

  return (
    <section id="how-it-works" className="py-14 md:py-20 bg-white/50">
      <div className="container mx-auto px-4 sm:px-6">
        <div className="text-center mb-10">
          <h2 className="font-heading text-3xl md:text-4xl font-bold mb-3">How it works</h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">Three steps from a real family moment to a book you can hold.</p>
        </div>
        <ol className="grid md:grid-cols-3 gap-6">
          {steps.map((step) => (
            <li key={step.title} className="bg-white rounded-2xl border border-border p-6 text-center">
              <div className="w-16 h-16 mx-auto rounded-full bg-secondary flex items-center justify-center text-primary-foreground mb-4">
                {step.icon}
              </div>
              <h3 className="font-heading text-xl font-bold mb-2">{step.title}</h3>
              <p className="text-muted-foreground leading-relaxed">{step.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

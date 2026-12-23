import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { BOOK_PRICES, DEFAULT_EXTRA_COPY_DISCOUNT_PERCENT, formatUsd } from "@shared/pricing";

type PricingPayload = {
  digital: number;
  softcover: number;
  hardcover: number;
  extraCopyDiscountPercent: number;
};

export function PricingSection() {
  const [, setLocation] = useLocation();
  const [pricing, setPricing] = useState<PricingPayload>({
    digital: BOOK_PRICES.digital.amount,
    softcover: BOOK_PRICES.softcover.amount,
    hardcover: BOOK_PRICES.hardcover.amount,
    extraCopyDiscountPercent: DEFAULT_EXTRA_COPY_DISCOUNT_PERCENT,
  });

  useEffect(() => {
    fetch("/api/pricing")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setPricing(data);
      })
      .catch(() => {});
  }, []);

  const plans = [
    {
      id: "digital",
      name: "Digital",
      price: formatUsd(pricing.digital),
      features: ["Preview every page before you buy", "Print-at-home booklet PDF", "Download after payment"],
      popular: false,
    },
    {
      id: "softcover",
      name: "Softcover",
      price: formatUsd(pricing.softcover),
      features: ["Everything in Digital", "Printed keepsake", "Reviewed before printing"],
      popular: true,
    },
    {
      id: "hardcover",
      name: "Hardcover",
      price: formatUsd(pricing.hardcover),
      features: ["Everything in Softcover", "Hardcover keepsake", "Reviewed before printing"],
      popular: false,
    },
  ];

  return (
    <section id="pricing" className="py-14 md:py-20 bg-white/50">
      <div className="container mx-auto px-4 sm:px-6">
        <div className="text-center mb-10">
          <h2 className="font-heading text-3xl md:text-4xl font-bold mb-3 text-primary-foreground" data-testid="text-pricing-title">
            Formats and pricing
          </h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Digital includes the print-at-home booklet. If you later upgrade to print, the digital price is credited. Extra printed copies in the same order are {pricing.extraCopyDiscountPercent}% off.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-5 max-w-5xl mx-auto">
          {plans.map((plan) => (
            <div
              key={plan.id}
              data-testid={`card-pricing-${plan.id}`}
              className={cn(
                "relative rounded-2xl border-2 p-6 bg-white",
                plan.popular ? "border-primary shadow-xl" : "border-border shadow-sm",
              )}
            >
              {plan.popular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-white text-xs font-bold px-4 py-1 rounded-full">
                  Most popular
                </div>
              )}
              <h3 className="font-heading text-xl font-bold">{plan.name}</h3>
              <p className="font-heading text-4xl font-bold mt-3 mb-5">{plan.price}</p>
              <ul className="space-y-2 mb-6">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-sm">
                    <Check size={16} className="text-green-600 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <Button className="w-full rounded-full font-bold min-h-11" size="lg" onClick={() => setLocation("/create")}>
                Create your book
              </Button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

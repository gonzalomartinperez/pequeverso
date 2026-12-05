import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/shared/styles/cn.ts";

type Detail = { title: string; body: ReactNode };

type Props = {
  details: readonly Detail[];
  className?: string | undefined;
};

/**
 * The product facts as accordions (native `<details>`, no JavaScript): what is included, how it
 * is used, the format. From lg they sit under the gallery, beside the sticky buy box; on phones
 * they follow the buy box.
 */
export function ProductDetails({ details, className }: Props) {
  if (details.length === 0) return null;
  return (
    <div
      data-slot="product-details"
      className={cn(
        "on-light grid rounded-2xl border border-white bg-white px-5 shadow-paper-1 cq-sm:px-8",
        className,
      )}
    >
      {details.map((detail) => (
        <details
          key={detail.title}
          className="pv-details group/detail border-b border-border last:border-b-0"
        >
          <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-4 py-3 font-extrabold text-heading focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
            <span>{detail.title}</span>
            <span
              aria-hidden="true"
              className="grid size-7 shrink-0 place-items-center rounded-full bg-sky text-navy transition-transform duration-(--duration) ease-out group-open/detail:rotate-180"
            >
              <ChevronDownIcon className="size-4" strokeWidth={2.6} />
            </span>
          </summary>
          <div className="pb-5 text-small text-pretty text-body">{detail.body}</div>
        </details>
      ))}
    </div>
  );
}

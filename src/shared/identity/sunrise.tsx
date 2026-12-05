import { cx } from "@/shared/styles/cx.ts";

type Props = { className?: string | undefined };

/**
 * The one sunrise of the paper-cut night sky (design playbook 1 and 6): a warm horizon glow at
 * the foot of the band where the page crosses from night to day. It is a single gradient layer
 * whose opacity runs 0 to 1 on a scroll view timeline (`.pv-sunrise`, motion.css); without view
 * timelines, under reduced motion and on Save-Data devices it stays in its final static state.
 * Decorative: aria-hidden, never receives pointer events, paints under the band's content.
 */
export function Sunrise({ className }: Props) {
  return (
    <div
      data-slot="sunrise"
      aria-hidden="true"
      className={cx(
        "pv-sunrise pointer-events-none absolute inset-x-0 bottom-0 h-(--sunrise-height) bg-linear-to-t/oklch from-sunrise-glow via-sunrise-200/70 via-35% to-transparent",
        className,
      )}
    />
  );
}

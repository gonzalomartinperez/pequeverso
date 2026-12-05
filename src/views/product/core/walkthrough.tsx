import { MediaImage } from "@/shared/media/media-image.tsx";
import "./walkthrough.css";

export type WalkthroughStep = {
  /** Manifest id of a real page (`gf.page.*`). */
  id: string;
  /** Short label ("Página real 8"). */
  label: string;
  /** What the page is, from the page's own alt text. */
  caption: string;
};

type Props = {
  steps: readonly WalkthroughStep[];
  /** Accessible name of the list of pages. */
  listLabel: string;
};

const SIZES = "(min-width: 1024px) 560px, 46vw";

/**
 * "See inside": four real pages, each in a paper sheet frame. From lg, with scroll-driven animation
 * support and no reduced motion, a sticky stage crossfades between the pages (opacity and a small
 * rise only) as the matching step scrolls through; everywhere else the pages sit in a static 2 x 2
 * grid. The stage copies are decorative (`aria-hidden`); the list carries the content.
 */
export function Walkthrough({ steps, listLabel }: Props) {
  return (
    <div data-slot="walkthrough" className="pv-walk">
      <div aria-hidden="true" data-slot="walkthrough-stage" className="pv-walk-stage">
        <span className="pv-walk-planet" />
        {steps.map((step) => (
          <div key={step.id} data-slot="walkthrough-sheet" className="pv-walk-sheet">
            <MediaImage id={step.id} sizes={SIZES} alt="" />
          </div>
        ))}
      </div>
      <ol aria-label={listLabel} className="pv-walk-steps" role="list">
        {steps.map((step) => (
          <li key={step.id} data-slot="walkthrough-step" className="pv-walk-step">
            <figure className="m-0 grid gap-3">
              <div className="pv-walk-frame">
                <MediaImage id={step.id} sizes={SIZES} alt="" />
              </div>
              <figcaption className="pv-walk-caption text-small grid gap-1 font-bold text-ink">
                <span className="text-tiny font-extrabold tracking-wider text-teal-text uppercase">
                  {step.label}
                </span>
                <span>{step.caption}</span>
              </figcaption>
            </figure>
          </li>
        ))}
      </ol>
    </div>
  );
}

import Link from "next/link";
import { EmailAddress } from "@/shared/editorial/email-address.tsx";
import { Eyebrow } from "@/shared/editorial/eyebrow.tsx";
import { Icon } from "@/shared/editorial/icon.tsx";
import { Card } from "@/shared/ui/card.tsx";

type Props = {
  titleId: string;
  kicker: string;
  title: string;
  text: string;
  emailLead: string;
  supportEmail: string;
  linkLabel: string;
  href: string;
};

/**
 * Risk reversal, immediately before the offer (design playbook 5.1, block 8): the plain
 * guarantee, how to claim it and the way out to the full refund page. The days come from
 * `config/commerce.ts` through the copy; nothing here is a claim of its own.
 */
export function GuaranteeBlock({
  titleId,
  kicker,
  title,
  text,
  emailLead,
  supportEmail,
  linkLabel,
  href,
}: Props) {
  return (
    <Card
      pad="lg"
      className="mx-auto max-w-[70ch] justify-items-start border-2 border-teal/30 border-l-8 border-l-teal"
    >
      <Eyebrow>{kicker}</Eyebrow>
      <div className="flex flex-col gap-4 cq-sm:flex-row cq-sm:items-start">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-full bg-mint text-teal-text"
        >
          <Icon name="refresh" size={24} strokeWidth={2.2} />
        </span>
        <div className="grid gap-3">
          <h2 id={titleId} className="text-h2">
            {title}
          </h2>
          <p className="text-lead">
            {text} {emailLead}{" "}
            <a href={`mailto:${supportEmail}`}>
              <EmailAddress address={supportEmail} />
            </a>
            .
          </p>
          <p>
            <Link href={href}>{linkLabel}</Link>
          </p>
        </div>
      </div>
    </Card>
  );
}

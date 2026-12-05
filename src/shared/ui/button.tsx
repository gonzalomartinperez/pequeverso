"use client";

import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "@/shared/styles/cn.ts";
import { type ButtonVariantProps, buttonVariants } from "@/shared/ui/button-variants.ts";

type ButtonProps = ButtonPrimitive.Props &
  ButtonVariantProps & {
    /**
     * Hand-off in progress: the button shows a spinner (opacity-only under reduced motion), sets
     * `aria-busy` and ignores activation. The caller swaps the label (e.g. "Abriendo Hotmart…").
     */
    loading?: boolean;
  };

const isTrue = (value: unknown): boolean => value === true || value === "true";

const POINTER_KEY_HANDLERS = ["onPointerDown", "onMouseDown", "onKeyDown", "onKeyUp"] as const;

/** Drops the caller's pointer and key handlers while the button is blocked (like `disabled`). */
function guard<T extends Record<string, unknown>>(props: T, blocked: boolean): T {
  if (!blocked) return props;
  const rest: Record<string, unknown> = { ...props };
  for (const name of POINTER_KEY_HANDLERS) delete rest[name];
  return rest as T;
}

/**
 * Base UI button (client). For links styled as buttons use `buttonVariants()` on `<a>`/`<Link>`.
 * `aria-disabled` and `loading` keep the control focusable and announced (unlike `disabled`) and
 * block activation here, so a keyboard user cannot trigger a blocked action.
 */
function Button({
  className,
  variant = "primary",
  size = "default",
  block,
  type = "button",
  loading = false,
  children,
  onClick,
  "aria-disabled": ariaDisabled,
  ...props
}: ButtonProps) {
  const blocked = loading || isTrue(ariaDisabled);
  return (
    <ButtonPrimitive
      data-slot="button"
      type={type}
      className={cn(buttonVariants({ variant, size, block }), className)}
      aria-disabled={blocked ? true : ariaDisabled}
      aria-busy={loading ? true : undefined}
      onClick={(event) => {
        if (blocked) event.preventDefault();
        else onClick?.(event);
      }}
      {...guard(props, blocked)}
    >
      {loading ? (
        <span
          aria-hidden="true"
          data-slot="button-spinner"
          className="size-4 shrink-0 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin motion-reduce:animate-pulse"
        />
      ) : null}
      {children}
    </ButtonPrimitive>
  );
}

// `buttonVariants` is re-exported for client islands only; server components import it from
// `button-variants.ts` (a client module's exports are references on the server).
export { Button, buttonVariants };

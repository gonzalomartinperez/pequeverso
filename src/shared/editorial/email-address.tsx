/**
 * An email address as link text with one soft break opportunity before the "@", so on a narrow
 * line it wraps at the "@" (`name` / `@domain`) instead of in the middle of a word.
 */
export function EmailAddress({ address }: { address: string }) {
  const at = address.indexOf("@");
  if (at < 1) return <>{address}</>;
  return (
    <>
      {address.slice(0, at)}
      <wbr />
      {address.slice(at)}
    </>
  );
}

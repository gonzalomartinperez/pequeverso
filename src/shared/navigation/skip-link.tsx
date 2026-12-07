/** First focusable element of every page; jumps to `<main id="contenido">`. */
export function SkipLink() {
  return (
    <a href="#contenido" data-slot="skip-link" className="pv-skip-link">
      Saltar al contenido
    </a>
  );
}

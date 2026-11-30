export function Marca({ href = '/' }: { href?: string }) {
  return (
    <a href={href} className="marca" aria-label="Wow One, inicio">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="marca-runa">
        <path d="M12 1.5 21 12l-9 10.5L3 12z" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M12 6.5 16.5 12 12 17.5 7.5 12z" fill="currentColor" />
      </svg>
      <span>Wow One</span>
    </a>
  );
}

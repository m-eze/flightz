export const PLANE = "M-13 3l9-1.5-6-12 4-.5 11 11 8-1.2c4-.3 4 4.2 0 4l-8-.8-11 11-4-.5 6-12-9-1.5z";

export default function Logo() {
  return (
    <span className="nf-logo">
      <svg viewBox="0 0 30 30" aria-hidden="true">
        <circle cx="15" cy="15" r="15" fill="#ff4f2b" />
        <path d="M6 17l5-1 3-8 2.4.3 0 7 6-1.2c2-.3 2.6 1.8.7 2.4L8 20z" fill="#fff" />
      </svg>
      <span>NFlightz</span>
    </span>
  );
}

/** The dyed, zigzag edge of a cloth: closes the indigo band at the top of a page. */
export function Hem({ onPage = false }: { onPage?: boolean }) {
  return <div aria-hidden="true" className={`nf-hem${onPage ? " on-page" : ""}`} />;
}

/** Seen from above, nose to the right, centred on 0 0. The logo tilts it up; the route maps fly it. */
export const PLANE = "M-9 -2.2L9.2 -2.2A2.2 2.2 0 0 1 9.2 2.2L-9 2.2A2.2 2.2 0 0 1 -9 -2.2zM4.56 1L-1.44 10.4A1.85 1.85 0 0 1 -4.56 8.4L1.44 -1A1.85 1.85 0 0 1 4.56 1zM-6.61 .65L-9.01 5.05A1.35 1.35 0 0 1 -11.39 3.75L-8.99 -.65A1.35 1.35 0 0 1 -6.61 .65zM1.44 1L-4.56 -8.4A1.85 1.85 0 0 1 -1.44 -10.4L4.56 -1A1.85 1.85 0 0 1 1.44 1zM-8.99 .65L-11.39 -3.75A1.35 1.35 0 0 1 -9.01 -5.05L-6.61 -.65A1.35 1.35 0 0 1 -8.99 .65z";

/** The same drawing is in app/icon.svg, favicon.ico, apple-icon.png and opengraph-image.png: change them together. */
export default function Logo() {
  return (
    <span className="nf-logo">
      <svg viewBox="0 0 30 30" aria-hidden="true">
        <circle cx="15" cy="15" r="15" fill="#ff4f2b" />
        <path d={PLANE} fill="#fff" transform="translate(14.5 15.5) rotate(-45)" />
      </svg>
      <span>NFlightz</span>
    </span>
  );
}

/** The dyed, zigzag edge of a cloth: closes the indigo band at the top of a page. */
export function Hem({ onPage = false }: { onPage?: boolean }) {
  return <div aria-hidden="true" className={`nf-hem${onPage ? " on-page" : ""}`} />;
}

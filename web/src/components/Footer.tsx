// The marketing footer from the look file, with design spec 10.1's changes: the
// "Looks 1 2 3..." links are gone; Terms, Privacy and Sign in sit beside the
// section links. Part D: `brand` adds the Aivorlabs mark last (the marketing page only).
import { AivorMark } from "./AivorMark";
import "./Footer.css";

type Props = { sections: Array<{ href: string; label: string }>; brand?: boolean };

export function Footer({ sections, brand }: Props) {
  return (
    <footer class="ft">
      <span>© 2026 Confidence</span>
      <nav aria-label="Sections">
        {sections.map((s) => (
          <a key={s.href} href={s.href}>
            {s.label}
          </a>
        ))}
      </nav>
      <nav aria-label="Site">
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href="/signin">Sign in</a>
      </nav>
      {brand && <AivorMark kind="foot" />}
    </footer>
  );
}

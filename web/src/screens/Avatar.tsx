// The avatar of 10.19: a 64x64 square, radius 4, the photo (cover) or the initials
// in the condensed face on --t3. Used on You and in Settings' Profile group.
import { initials } from "../data/you";
import "./Avatar.css";

type Props = { url: string | null | undefined; name: string | null | undefined; username: string | null | undefined };

export function Avatar({ url, name, username }: Props) {
  if (url) return <img class="av" src={url} alt="Your photo" width={64} height={64} />;
  return (
    <span class="av" role="img" aria-label="No photo yet">
      {initials(name, username)}
    </span>
  );
}

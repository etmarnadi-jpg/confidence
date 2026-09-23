// 6.15 Tag: mono 600 10px, green background, black text. YOU, NEW, TODAY, BEST.
import "./Tag.css";

export function Tag({ word }: { word: "YOU" | "NEW" | "TODAY" | "BEST" }) {
  return <span class="tag">{word}</span>;
}

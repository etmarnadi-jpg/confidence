// A small markdown renderer for the legal pages (FULL-BUILD-SPEC §8.14):
// headings, paragraphs, numbered and bulleted lists (with indented continuation
// lines), and **bold**. No library, no raw HTML: the text is only ever turned
// into Preact elements, so any "<" in it stays text. Inline `code` is shown as
// plain text (the backticks are dropped). The first "# " heading and the
// "**Updated …**" line are dropped (the tile shows the title and date);
// "## " renders in the H3 style.
import { h, type ComponentChildren, type VNode } from "preact";

export type Inline = { b: boolean; v: string };
export type Block =
  | { k: "h"; level: number; text: Inline[] }
  | { k: "p"; text: Inline[] }
  | { k: "ol" | "ul"; items: Inline[][] };

/** "**bold** and `code`" → [{b:true,v:"bold"},{b:false,v:" and code"}]. */
export function inline(src: string): Inline[] {
  const out: Inline[] = [];
  const text = src.replace(/`([^`]*)`/g, "$1");
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ b: false, v: text.slice(last, m.index) });
    out.push({ b: true, v: m[1]! });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ b: false, v: text.slice(last) });
  return out;
}

const UPDATED = /^\*\*Updated\b[^*]*\*\*\s*$/i;

export function parseMd(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { k: "ol" | "ul"; items: string[] } | null = null;
  let droppedTitle = false;
  const flushPara = () => {
    if (para.length) blocks.push({ k: "p", text: inline(para.join(" ")) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ k: list.k, items: list.items.map(inline) });
    list = null;
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    const head = /^(#{1,6})\s+(.*)$/.exec(line);
    if (head) {
      flushPara();
      flushList();
      if (head[1] === "#" && !droppedTitle) {
        droppedTitle = true;
        continue;
      }
      blocks.push({ k: "h", level: head[1]!.length, text: inline(head[2]!) });
      continue;
    }
    if (UPDATED.test(line.trim())) {
      flushPara();
      flushList();
      continue;
    }
    const ol = /^\s{0,3}\d+[.)]\s+(.*)$/.exec(line);
    const ul = /^\s{0,3}[-*+]\s+(.*)$/.exec(line);
    if (ol || ul) {
      flushPara();
      const k = ol ? "ol" : "ul";
      if (!list || list.k !== k) {
        flushList();
        list = { k, items: [] };
      }
      list.items.push((ol ?? ul)![1]!);
      continue;
    }
    if (list && /^\s+\S/.test(raw)) {
      const items: string[] = (list as { items: string[] }).items;
      items[items.length - 1] += " " + line.trim();
      continue;
    }
    flushList();
    para.push(line.trim());
  }
  flushPara();
  flushList();
  return blocks;
}

function spans(parts: Inline[]): ComponentChildren[] {
  return parts.map((p, i) => (p.b ? h("strong", { key: i }, p.v) : p.v));
}

/** Preact elements for the blocks. Headings are h2/h3 elements in the H3 style. */
export function renderMd(blocks: Block[]): VNode<any>[] {
  return blocks.map((b, i) => {
    if (b.k === "h") return h(b.level <= 2 ? "h2" : "h3", { key: i, class: "h3" }, spans(b.text));
    if (b.k === "p") return h("p", { key: i }, spans(b.text));
    return h(b.k, { key: i }, b.items.map((it, j) => h("li", { key: j }, spans(it))));
  });
}

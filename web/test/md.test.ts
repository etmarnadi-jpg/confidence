import { test } from "node:test";
import assert from "node:assert/strict";
import { inline, parseMd } from "../src/lib/md.ts";

const TERMS = "# Terms of use\n\n**Updated 2026-09-22.**\n\n1. **You must be 18 or older.** You confirm this.\n2. **It is free.** No ads.\n3. **The coach is an AI guess.** Scan scores come from small AI models.\n   They can be wrong.\n8. **Your account.** Export it\n   (`GET /api/export`, `DELETE /api/account`).\n";

test("drops the first # heading and the Updated line", () => {
  const b = parseMd(TERMS);
  assert.equal(b.length, 1);
  assert.equal(b[0]!.k, "ol");
});

test("numbered items join their indented continuation lines", () => {
  const b = parseMd(TERMS)[0]!;
  assert.ok(b.k === "ol");
  if (b.k !== "ol") return;
  assert.equal(b.items.length, 4);
  assert.deepEqual(b.items[2], [
    { b: true, v: "The coach is an AI guess." },
    { b: false, v: " Scan scores come from small AI models. They can be wrong." },
  ]);
  assert.deepEqual(b.items[3], [
    { b: true, v: "Your account." },
    { b: false, v: " Export it (GET /api/export, DELETE /api/account)." },
  ]);
});

test("## headings, bullets, paragraphs", () => {
  const b = parseMd("# Privacy\n\n**Updated 2026-09-22.**\n\n## What is stored\n- One\n  more\n- Two\n\nA paragraph\nover two lines.\n");
  assert.deepEqual(b, [
    { k: "h", level: 2, text: [{ b: false, v: "What is stored" }] },
    { k: "ul", items: [[{ b: false, v: "One more" }], [{ b: false, v: "Two" }]] },
    { k: "p", text: [{ b: false, v: "A paragraph over two lines." }] },
  ]);
});

test("raw HTML stays text", () => {
  assert.deepEqual(inline("<script>x</script> **b**"), [
    { b: false, v: "<script>x</script> " },
    { b: true, v: "b" },
  ]);
});

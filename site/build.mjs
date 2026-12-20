import { execFileSync } from "node:child_process";
import {
  cpSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
} from "node:fs";
import { build } from "esbuild";
import { marked } from "marked";
import sanitize from "sanitize-html";
import {
  measure,
  countWords,
  READING_RATE,
} from "../skills/simplysay-stats/stats.mjs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const read = (path) => readFileSync(path, "utf8");
const out = "../dist/";
mkdirSync(out + "pages", { recursive: true });
cpSync("locales", out + "locales", {
  recursive: true,
  filter: (path) => !path.endsWith(".md"),
});
const write = (name, data) => writeFileSync(out + name, JSON.stringify(data));
const copy = (src, name) => copyFileSync(src, out + name);
for (const file of ["index.html", "style.css"]) copy(file, file);
for (const file of [
  "artwork/logo",
  "artwork/logo-dark",
  "artwork/symbol",
  "artwork/symbol-dark",
  "favicon",
  "shilo-stats-dark",
  "shilo-stats-light",
])
  copy("../docs/brand/" + file + ".svg", file.split("/").pop() + ".svg");
copy(
  "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "inter.woff2",
);
for (const pkg of ["@fontsource-variable/inter", "lucide"])
  copy("node_modules/" + pkg + "/LICENSE", pkg.split("/").pop() + ".txt");
const render = (md) =>
  sanitize(marked.parse(md), {
    allowedTags: [
      ...sanitize.defaults.allowedTags,
      "picture",
      "source",
      "img",
      "summary",
      "details",
      "kbd",
      "del",
    ],
    allowedAttributes: {
      a: ["href"],
      img: ["width", "alt", "src"],
      source: ["media", "srcset"],
      p: ["align"],
      h1: ["align", "id"],
      details: ["open", "id"],
    },
    allowedSchemes: ["https", "http", "mailto"],
  });
const files = execFileSync("git", ["ls-files", "-z", "*.md"], {
  cwd: "..",
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean);
for (const [i, file] of files.entries()) {
  const html = render(read("../" + file));
  write("pages/" + i + ".json", html);
}
write("files.json", files);
const data = JSON.parse(read("examples.json"));
for (const item of data.results) {
  item.words = item.replies.map(countWords);
  item.code = item.replies.map((r) => measure(r).code);
  item.replies = item.replies.map(render);
}
const stats = read("../docs/real-use-results.md")
  .split("<!-- stats-badge:")[1]
  .split("-->")[1]
  .trim();
write("demo.json", {
  ...data,
  rate: READING_RATE,
  stats,
  install: read("../README.md")
    .split("## Install")[1]
    .split("\x60\x60\x60")[1]
    .trim()
    .slice(5)
    .trim(),
});
await build({
  entryPoints: ["app.js"],
  bundle: true,
  minify: true,
  format: "esm",
  outfile: out + "app.js",
});
console.log(files.length, "Markdown pages");

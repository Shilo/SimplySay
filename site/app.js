import { createWhisper } from "whisper-i18n";
import { browser } from "whisper-i18n/browser";
import {
  createElement,
  BookOpen,
  FolderOpen,
  MessagesSquare,
  ArrowUpRight,
  GitFork,
  Sun,
  Moon,
  PanelLeft,
  ArrowDownToLine,
  Globe,
  GitBranch,
  CalendarDays,
  Mail,
  Braces,
  Blocks,
  ChartNoAxesColumn,
  Info,
  Copy,
  X,
  ChevronRight,
  ChevronLeft,
  ChevronsDown,
  Undo2,
} from "lucide";
import Slugger from "github-slugger";
const $ = (s) => document.querySelector(s);
const icon = (i) =>
  createElement(i, {
    width: 18,
    height: 18,
    "stroke-width": 1.8,
    "aria-hidden": true,
  }).outerHTML;
const main = $("main"),
  dialog = $("dialog"),
  repo = "https://github.com/Shilo/SimplySay";
const json = async (name) => {
  const r = await fetch(name + ".json");
  if (!r.ok) throw Error(name);
  return r.json();
};
const [data, files] = await Promise.all([json("demo"), json("files")]);
const narrow = matchMedia("(max-width:940px)");
const languageNames = {
  en: "English",
  es: "Español",
  "zh-Hans": "简体中文",
  "pt-BR": "Português (Brasil)",
  ja: "日本語",
  de: "Deutsch",
  fr: "Français",
  ko: "한국어",
  tr: "Türkçe",
  id: "Bahasa Indonesia",
};
const whisper = createWhisper();
const { t } = whisper;
for (const id of Object.keys(languageNames))
  whisper.registerLoader(id, () => json("locales/" + id));
const language = browser(whisper, {
  locales: Object.keys(languageNames),
  persistKey: "simplysay-language",
});
await language.init({ fallback: "en" });
const picker = $("#language");
for (const [id, name] of Object.entries(languageNames))
  picker.add(new Option(name, id));
picker.value = whisper.getLocale();
picker.onchange = async () => {
  await language.setLocale(picker.value);
  localize();
};
const savings = (i) => 1 - i.words[1] / i.words[0];
const examples = data.results.sort((a, b) => savings(b) - savings(a));
let current = examples[0],
  mode = 1;
function localize() {
  document.title = t("title");
  $(".caption").textContent = t("examples");
  $("#menu").ariaLabel = t("menu");
  $("#shade").ariaLabel = $("dialog button").ariaLabel = t("close");
  $("#install").textContent = t("install");
  picker.ariaLabel = t("language");
  const labels = {
    cache: [Globe, t("cache")],
    api: [Blocks, t("api")],
    launch: [CalendarDays, t("launch")],
    git: [GitBranch, t("git")],
    email: [Mail, t("email")],
    css: [Braces, t("css")],
  };
  for (const item of data.results)
    labels[item.id] ??= [MessagesSquare, item.id];

  const link = (hash, i, label) =>
    '<a href="#' + hash + '">' + icon(i) + label + "</a>";
  $("nav").innerHTML =
    link("demo", MessagesSquare, t("demo")) +
    link("doc/README.md", BookOpen, "README") +
    link("library", FolderOpen, t("library")) +
    '<a href="' +
    repo +
    '" target="_blank" rel="noopener">' +
    icon(GitFork) +
    "GitHub " +
    icon(ArrowUpRight) +
    "</a>";
  $("#examples").innerHTML = examples
    .map((e) => link(e.id, ...labels[e.id]))
    .join("");
  $("footer").innerHTML =
    '<button id="about">' + icon(Info) + "" + t("about") + "</button>";
  $("#menu").innerHTML = icon(PanelLeft);
  $("#install").insertAdjacentHTML("afterbegin", icon(ArrowDownToLine));
  $("dialog button").innerHTML = icon(X);
  function pictures() {
    for (const el of main.querySelectorAll('source[srcset*="dark"]'))
      el.media = $(".night") ? "all" : "not all";
  }
  function theme(dark) {
    document.documentElement.classList.toggle("night", dark);
    pictures();
    $("#theme").innerHTML = icon(dark ? Sun : Moon);
    $("#theme").ariaLabel = dark ? t("light") : t("dark");
    $("#theme").title = $("#theme").ariaLabel;
  }
  theme(
    localStorage.theme
      ? localStorage.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches,
  );
  $("#theme").onclick = () => {
    theme(!$(".night"));
    localStorage.theme = $(".night") ? "dark" : "light";
  };
  function menu(open) {
    document.body.classList.toggle("open", open);
    $("#menu").setAttribute("aria-expanded", String(open));
    $("#workspace").inert = open;
    if (open) $(".brand").focus();
  }
  $("#menu").onclick = () => menu(true);
  $("#shade").onclick = () => menu(false);
  document.onkeydown = (e) => {
    if (
      e.key === "Escape" &&
      document.body.classList.contains("open") &&
      !dialog.open
    ) {
      menu(false);
      $("#menu").focus();
    }
  };
  $("aside").onclick = (e) => {
    if (e.target.closest("a,button")) menu(false);
  };
  function pop(title, body) {
    $("dialog section").innerHTML = "<h2>" + title + "</h2>" + body;
    dialog.showModal();
  }
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  $("#install").onclick = () => {
    pop(
      t("setup"),
      "<p>" +
        t("paste") +
        '</p><pre lang="en"></pre><button id="copy">' +
        icon(Copy) +
        "" +
        t("copy") +
        '</button><a href="#doc/README.md/install">' +
        t("guide") +
        "</a>",
    );
    $("dialog pre").textContent = data.install;
    $("#copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(data.install);
        $("#copy").textContent = t("copied");
      } catch {
        $("#copy").textContent = t("manual");
      }
    };
  };
  $("#about").onclick = () =>
    pop(
      t("about"),
      "<p>" +
        t("method", { date: data.date.slice(0, 10) }) +
        "</p><p>" +
        t("measure", { rate: data.rate }) +
        '</p><a href="#doc/docs/real-use-results.md">' +
        t("research") +
        "</a>",
    );
  function stats() {
    pop(
      "/simplysay-stats",
      "<p>" +
        t("stats") +
        '</p><img class="light" src="shilo-stats-light.svg" alt=""><img class="dark" src="shilo-stats-dark.svg" alt=""><p id="stats" lang="en"></p><a href="#doc/docs/real-use-results.md/how-we-counted">' +
        t("how") +
        "</a>",
    );
    $("#stats").textContent = data.stats;
  }
  function demo() {
    const n = examples.indexOf(current);
    main.innerHTML =
      '<div id="chat"><div class="intro"><h1>' +
      t("headline").replace(/([.。])$/, "<span>$1</span>") +
      "</h1><p>" +
      t("subtitle") +
      '</p></div><section id="compare" aria-live="polite"></section><div id="prompt" lang="en"></div><div class="speaker"><strong><img class="light" src="symbol.svg" alt=""><img class="dark" src="symbol-dark.svg" alt="">Claude</strong><div id="switch"><button>' +
      t("original") +
      '</button><button>SimplySay</button></div></div><div class="commands"><button id="short"></button><button id="statsBtn">' +
      icon(ChartNoAxesColumn) +
      '/simplysay-stats</button></div><article lang="en" aria-live="polite"></article><div class="pager">' +
      link(examples.at(n - 1).id, ChevronLeft, t("previous")) +
      "<span>" +
      (n + 1) +
      " / " +
      examples.length +
      '</span><a href="#' +
      examples[(n + 1) % examples.length].id +
      '">' +
      t("next") +
      " " +
      icon(ChevronRight) +
      "</a></div></div>";
    $("#prompt").textContent = current.prompt;
    $("#statsBtn").onclick = stats;
    $("#short").onclick = () => change(mode === 2 ? 1 : 2);
    $("#switch")
      .querySelectorAll("button")
      .forEach((b, i) => (b.onclick = () => change(i)));
    change(mode);
  }
  function change(next) {
    mode = next;
    const a = mode === 2 ? 1 : 0,
      b = a + 1,
      w = current.words,
      diff = w[a] - w[b];
    const row = (i, name) =>
      '<div class="row ' +
      (mode === i ? "active" : "") +
      '"><span>' +
      name +
      '</span><div class="track"><div style="width:' +
      (w[i] / Math.max(w[a], w[b])) * 100 +
      '%"></div></div><span>' +
      t("words", { count: w[i] }) +
      "</span><span>" +
      t("seconds", { count: Math.round((w[i] * 60) / data.rate) }) +
      "</span></div>";
    $("#compare").innerHTML =
      '<div class="figure"><b>' +
      Math.round((Math.abs(diff) * 100) / w[a]) +
      "%</b><span>" +
      (diff < 0 ? t("more") : diff ? t("fewer") : t("change")) +
      '</span></div><div class="bars">' +
      row(a, a ? "SimplySay" : t("original")) +
      row(b, a ? "/shorter" : "SimplySay") +
      "</div>";
    if (current.code[a] || current.code[b])
      $("#compare").insertAdjacentHTML(
        "beforeend",
        "<small>" + t("exclude") + "</small>",
      );
    $("#switch")
      .querySelectorAll("button")
      .forEach((el, i) =>
        el.setAttribute("aria-pressed", (mode === 2 ? 1 : mode) === i),
      );
    $("#short").innerHTML =
      mode === 2 ? icon(Undo2) + t("undo") : icon(ChevronsDown) + "/shorter";
    $("#short").hidden = mode === 0;
    $("#short").setAttribute("aria-pressed", mode === 2);
    $("article").innerHTML = current.replies[mode];
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      $("article").animate(
        [
          {
            clipPath: "inset(0 0 85% 0)",
            opacity: 0.55,
            transform: "translateY(6px)",
          },
          { clipPath: "inset(0)", opacity: 1, transform: "none" },
        ],
        { duration: 390, easing: "ease-out" },
      );
  }
  const docUrl = (file) =>
    "#doc/" + encodeURIComponent(file).replaceAll("%2F", "/");
  function library() {
    main.innerHTML =
      '<section id="library"><h1>' +
      t("library") +
      '</h1><input type="search" placeholder="' +
      t("search") +
      '" aria-label="' +
      t("search") +
      '"><p></p><div></div></section>';
    const input = $("input");
    input.oninput = () => {
      const list = files.filter((file) =>
        file.toLowerCase().includes(input.value.toLowerCase()),
      );
      $("#library p").textContent = t("files", { count: list.length });
      $("#library div").replaceChildren(
        ...list.map((file) => {
          const a = document.createElement("a");
          a.href = docUrl(file);
          a.textContent = file;
          return a;
        }),
      );
    };
    input.oninput();
  }
  async function doc(file, anchor) {
    if (!files.includes(file)) throw Error("Unknown document");
    const html = await json("pages/" + files.indexOf(file));
    if (route().file !== file || route().anchor !== anchor) return;
    const template = document.createElement("template");
    template.innerHTML =
      '<article lang="en" class="doc">' + html + "</article>";
    const fragment = template.content;
    const slugger = new Slugger();
    fragment
      .querySelectorAll("h1,h2,h3,h4,h5,h6")
      .forEach((el) => (el.id ||= slugger.slug(el.textContent)));
    for (const el of fragment.querySelectorAll("[href],[src],[srcset]")) {
      const attr = el.hasAttribute("href")
        ? "href"
        : el.hasAttribute("src")
          ? "src"
          : "srcset";
      const v = el.getAttribute(attr);
      if (/^(https?:|mailto:|\/\/)/i.test(v)) continue;
      const u = new URL(v, "https://repo.invalid/" + file);
      const path = decodeURIComponent(u.pathname.slice(1));
      el.setAttribute(
        attr,
        attr === "href" && files.includes(path)
          ? docUrl(path) + (u.hash ? "/" + u.hash.slice(1) : "")
          : attr === "href"
            ? repo + "/blob/main/" + path + u.hash
            : path.startsWith("docs/brand/") &&
                /^(logo(-dark)?|symbol(-dark)?|shilo-stats-(light|dark)|favicon)\.svg$/.test(
                  path.split("/").pop(),
                )
              ? path.split("/").pop()
              : "https://raw.githubusercontent.com/Shilo/SimplySay/main/" +
                u.pathname.slice(1),
      );
    }
    main.replaceChildren(fragment);
    pictures();
    if (anchor) {
      const target = Array.from(main.querySelectorAll("[id]")).find(
        (el) => el.id === anchor,
      );
      if (target?.matches("details")) target.open = true;
      target?.scrollIntoView();
    }
  }
  function route() {
    let hash;
    try {
      hash = decodeURIComponent(location.hash.slice(1));
    } catch {
      hash = "library";
    }
    const [, file, anchor] = hash.match(/^doc\/(.+?\.md)(?:\/(.*))?$/) || [];
    return { hash, file, anchor };
  }
  async function show() {
    dialog.close();
    const { hash, file, anchor } = route();
    const isDemo = !file && hash !== "library";
    current = examples.find((i) => i.id === hash) || current;
    $("#title").textContent =
      file || (!isDemo ? t("library") : labels[current.id][1]);
    document
      .querySelectorAll("aside a")
      .forEach((a) =>
        a.classList.toggle(
          "selected",
          isDemo
            ? [current.id, "demo"].includes(a.hash.slice(1))
            : a.hash === (file === "README.md" ? "#doc/README.md" : "#library"),
        ),
      );
    main.replaceChildren();
    window.scrollTo(0, 0);
    if (file)
      try {
        await doc(file, anchor);
      } catch {
        main.innerHTML = '<a href="#library">' + t("missing") + "</a>";
      }
    else if (isDemo) {
      if (hash === "demo") mode = 1;
      demo();
    } else library();
    main.focus({ preventScroll: true });
  }
  narrow.onchange = () => menu(false);
  window.onhashchange = show;
  document.onclick = (e) => {
    const a = e.target.closest("a");
    if (a?.hash && a.hash === location.hash) show();
  };
  show();
}
localize();

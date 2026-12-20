import { createWhisper } from "whisper-i18n";
import { browser } from "whisper-i18n/browser";
import {
  createElement,
  BookOpen,
  FolderOpen,
  MessagesSquare,
  ArrowUpRight,
  ArrowLeft,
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
  Scale,
  Copy,
  X,
  ChevronRight,
  ChevronLeft,
  ChevronsDown,
  ChevronsUp,
  Undo2,
  Check,
  Search,
  FileText,
  PanelLeftOpen,
  PanelLeftClose,
  Sparkles,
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
const options = $("#languages");
for (const [id, name] of [["", ""], ...Object.entries(languageNames)]) {
  const b = document.createElement("button");
  if (id) b.lang = id;
  b.append(document.createTextNode(name));
  b.insertAdjacentHTML("beforeend", icon(Check));
  b.onclick = async () => {
    options.hidePopover();
    if (id) await language.setLocale(id);
    else await language.resetLocale();
    localize();
    picker.focus();
  };
  options.append(b);
}
options.onkeydown = (e) => {
  const keys = { ArrowUp: -1, ArrowDown: 1 };
  if (keys[e.key]) {
    e.preventDefault();
    const buttons = [...options.children];
    buttons
      .at(
        (buttons.indexOf(document.activeElement) + keys[e.key]) %
          buttons.length,
      )
      .focus();
  }
};
options.ontoggle = () => {
  if (options.matches(":popover-open"))
    options.querySelector("[aria-pressed=true]").focus();
};
const savings = (i) => 1 - i.words[1] / i.words[0];
const examples = data.results.sort(
  (a, b) =>
    Number(b.id === "intro") - Number(a.id === "intro") ||
    savings(b) - savings(a),
);
// The recorder stores the two base replies first, then each pair of rewrites.
const ORIGINAL = 0,
  SIMPLYSAY = 1,
  STATS = "stats";
const commands = [
  { replies: [4, 2], id: "short", name: "/shorter", symbol: ChevronsDown },
  { replies: [5, 3], id: "expand", name: "/expand", symbol: ChevronsUp },
  {
    replies: [STATS, STATS],
    id: "statsBtn",
    name: "/simplysay-stats",
    symbol: ChartNoAxesColumn,
  },
];
let current = examples[0],
  mode = SIMPLYSAY,
  baseline = SIMPLYSAY;
function localize() {
  document.title = t("title");
  $(".caption").textContent = t("examples");
  $("#menu").ariaLabel = t("menu");
  $("#shade").ariaLabel = $("dialog button").ariaLabel = t("close");
  $("#installButton").textContent = t("install");
  picker.ariaLabel = t("language");
  picker.title = t("language");
  picker.innerHTML =
    icon(Globe) +
    "<span>" +
    whisper.getLocale().split("-")[0].toUpperCase() +
    "</span>";
  const choice = language.getChoice() ?? "";
  for (const b of options.children) {
    if (!b.lang) b.firstChild.data = t("automatic");
    b.setAttribute("aria-pressed", b.lang === choice);
  }
  const labels = {
    intro: [Sparkles, t("intro")],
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
  $("#about").innerHTML = icon(Info) + t("about");
  $("#terms").textContent = t("terms");
  $("#terms").insertAdjacentHTML("afterbegin", icon(Scale));
  $("#menu").innerHTML = icon(PanelLeft);
  $("#installButton").insertAdjacentHTML("afterbegin", icon(ArrowDownToLine));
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
  function rail() {
    const compact = localStorage.sidebar === "compact" && !narrow.matches;
    document.body.classList.toggle("compact", compact);
    $("#menu").innerHTML = icon(
      narrow.matches ? PanelLeft : compact ? PanelLeftOpen : PanelLeftClose,
    );
    $("#menu").setAttribute(
      "aria-expanded",
      String(!narrow.matches && !compact),
    );
  }
  for (const el of document.querySelectorAll(
    "aside a:not(.brand),footer button",
  )) {
    el.title = el.ariaLabel = el.textContent;
  }
  rail();
  $("#menu").onclick = () => {
    if (narrow.matches) return menu(true);
    localStorage.sidebar = document.body.classList.contains("compact")
      ? "wide"
      : "compact";
    rail();
  };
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
    if (narrow.matches && e.target.closest("a,button")) menu(false);
  };
  function pop(title, body) {
    $("dialog section").innerHTML = "<h2>" + title + "</h2>" + body;
    dialog.showModal();
  }
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  $("#installButton").onclick = () => {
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
        t("method") +
        "</p><p>" +
        t("measure", { rate: data.rate }) +
        '</p><a href="#doc/docs/real-use-results.md">' +
        t("research") +
        "</a>",
    );
  function demo() {
    const n = examples.indexOf(current);
    main.innerHTML = `<div id="chat"><div class="transcript"><div class="conversation">
      <div class="intro"><h1>${t("headline").replace(/([.。])$/, "<span>$1</span>")}</h1>
      <div class="pager"><a href="#${examples.at(n - 1).id}" aria-label="${t("previous")}">${icon(ChevronLeft)}</a><span>${n + 1} / ${examples.length}</span><a href="#${examples[(n + 1) % examples.length].id}" aria-label="${t("next")}">${icon(ChevronRight)}</a></div></div>
      <p class="description">${t("description")}</p>
      <section id="compare" aria-live="polite"></section>
      <div id="prompt" class="request" lang="en"></div>
      <div class="speaker"><img class="light" src="symbol.svg" alt=""><img class="dark" src="symbol-dark.svg" alt=""><span></span></div>
      <article id="answer" lang="en" aria-live="polite"></article>
      <a id="statsGuide" href="#doc/docs/stats-command.md" hidden>${t("how")}</a></div></div>
      <div class="commands"></div></div>`;
    for (const command of commands) {
      const button = document.createElement("button");
      button.id = command.id;
      button.onclick = () => {
        const target = command.replies[baseline];
        change(mode === target ? baseline : target);
        $(".transcript").scrollTop = 0;
      };
      $(".commands").append(button);
    }
    change(mode);
  }
  function change(next) {
    mode = next;
    if (mode === ORIGINAL || mode === SIMPLYSAY) baseline = mode;
    const stats = mode === STATS;
    $("#prompt").textContent = stats ? "/simplysay-stats" : current.prompt;
    $(".speaker span").textContent = stats
      ? t("stats", { date: data.statsDate })
      : t("subtitle");
    $("#compare").hidden = stats;
    $("#statsGuide").hidden = !stats;
    if (stats) $("#compare").replaceChildren();
    else compare();
    for (const command of commands) {
      const button = $("#" + command.id);
      const active = mode === command.replies[baseline];
      const undo = t("undo", { command: command.name });
      const label = active ? undo : command.name;
      button.setAttribute("aria-pressed", active);
      button.title = button.ariaLabel = label;
      button.innerHTML =
        icon(active ? Undo2 : command.symbol) +
        `<span class="command-label"><span>${command.name}</span><span>${undo}</span></span>`;
    }
    $("#answer").classList.toggle("stats", stats);
    $("#answer").innerHTML = stats ? data.stats : current.replies[mode];
    resolveLinks($("#answer"), "README.md");
    animateReply();
  }
  function compare() {
    const rewrite = commands.find(
      (command) => command.replies[baseline] === mode,
    );
    const a = rewrite ? baseline : ORIGINAL,
      b = rewrite ? mode : SIMPLYSAY,
      w = current.words,
      diff = w[a] - w[b];
    const row = (i, name) =>
      '<button aria-pressed="' +
      (i === mode) +
      '" class="row ' +
      (mode === i ? "active" : "") +
      '"><span>' +
      name +
      '</span><span class="track"><span style="width:' +
      (w[i] / Math.max(w[a], w[b])) * 100 +
      '%"></span></span><span>' +
      t("words", { count: w[i] }) +
      "</span><span>" +
      t("seconds", { count: Math.round((w[i] * 60) / data.rate) }) +
      "</span></button>";
    $("#compare").innerHTML =
      '<div class="figure"><b>' +
      Math.round((Math.abs(diff) * 100) / w[a]) +
      "%</b><span>" +
      (diff < 0 ? t("longer") : diff ? t("shorter") : t("change")) +
      '</span></div><div class="bars">' +
      row(a, a ? "SimplySay" : t("original")) +
      row(b, rewrite?.name ?? "SimplySay") +
      "</div>";
    if (current.code[a] || current.code[b])
      $("#compare").insertAdjacentHTML(
        "beforeend",
        "<small>" + t("exclude") + "</small>",
      );
    document.querySelectorAll(".row").forEach(
      (el, i) =>
        (el.onclick = () => {
          change(i === 0 ? a : b);
          $(".row.active").focus({ preventScroll: true });
        }),
    );
  }
  function animateReply() {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      $("#answer").animate(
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
  let query = "";
  const expanded = new Set(["start", "learn"]);
  async function library() {
    const groups = {
      start: [BookOpen, t("start")],
      learn: [Sparkles, t("learn")],
      evidence: [ChartNoAxesColumn, t("evidence")],
      project: [FolderOpen, t("project")],
    };
    main.innerHTML =
      '<section id="library"><h1>' +
      t("library") +
      "</h1><label>" +
      icon(Search) +
      '<input type="search"></label><div></div></section>';
    const input = $("#library input");
    const search = await json("search");
    if (!input.isConnected) return;
    input.placeholder = input.ariaLabel = t("search");
    input.value = query;
    input.oninput = () => {
      query = input.value;
      const term = input.value.trim().toLowerCase();
      const container = $("#library div");
      container.replaceChildren();
      for (const [name, items] of Object.entries(data.sections)) {
        const [symbol, title] = groups[name];
        const found = items.filter((f) =>
          (title + " " + f + " " + data.titles[f] + " " + search[f])
            .toLowerCase()
            .includes(term),
        );
        if (!found.length) continue;
        const section = document.createElement("details");
        section.open = !!term || expanded.has(name);
        section.ontoggle = () => {
          if (term || !section.isConnected) return;
          if (section.open) expanded.add(name);
          else expanded.delete(name);
        };
        section.innerHTML =
          "<summary>" +
          icon(symbol) +
          title +
          "<small>" +
          found.length +
          "</small>" +
          icon(ChevronRight) +
          "</summary>";
        for (const f of found) {
          const a = document.createElement("a");
          a.href = docUrl(f);
          a.lang = "en";
          const caption = document.createElement("span");
          if (name === "learn") {
            const [skill, description] = data.titles[f].split(" — ");
            const label = document.createElement("code");
            label.textContent = skill;
            a.className = "skill";
            a.append(label);
            caption.textContent = description;
          } else {
            a.innerHTML = icon(FileText);
            caption.textContent = data.titles[f];
          }
          const at = search[f].toLowerCase().indexOf(term);
          if (term && at >= 0) {
            const snippet = document.createElement("small"),
              match = document.createElement("mark");
            match.textContent = search[f].slice(at, at + term.length);
            snippet.append(
              search[f].slice(Math.max(0, at - 45), at),
              match,
              search[f].slice(at + term.length, at + term.length + 65),
            );
            caption.append(snippet);
          }
          a.append(caption);
          if (name === "learn")
            a.insertAdjacentHTML("beforeend", icon(ChevronRight));
          section.append(a);
        }
        container.append(section);
      }
      if (!container.childElementCount) {
        const reset = document.createElement("button");
        reset.textContent = t("missing");
        reset.onclick = () => {
          input.value = "";
          input.oninput();
          input.focus();
        };
        container.append(reset);
      }
    };
    input.oninput();
  }
  function resolveLinks(fragment, file) {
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
    resolveLinks(fragment, file);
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
    const example = examples.find((i) => i.id === hash);
    if (example !== current && mode === STATS) mode = baseline;
    current = hash === "demo" ? examples[0] : example || current;
    $("#title").textContent =
      data.titles[file] || (!isDemo ? t("library") : labels[current.id][1]);
    document
      .querySelectorAll("aside a:not(.brand)")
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
    const sectionLink = $("#sectionLink");
    sectionLink.href = file ? "#library" : "#demo";
    sectionLink.innerHTML = icon(isDemo ? MessagesSquare : ArrowLeft);
    const label = document.createElement("span");
    label.textContent = file ? t("library") : t("demo");
    sectionLink.append(label);
    sectionLink.ariaLabel = file ? t("back") : t("demo");
    sectionLink.title = sectionLink.ariaLabel;
    if (file)
      try {
        await doc(file, anchor);
      } catch {
        main.innerHTML = '<a href="#library">' + t("missing") + "</a>";
      }
    else if (isDemo) {
      if (hash === "demo") mode = SIMPLYSAY;
      demo();
    } else await library();
    main.focus({ preventScroll: true });
  }
  narrow.onchange = () => {
    menu(false);
    rail();
  };
  window.onhashchange = show;
  document.onclick = (e) => {
    const a = e.target.closest("a");
    if (a?.hash && a.hash === location.hash) show();
  };
  show();
}
localize();

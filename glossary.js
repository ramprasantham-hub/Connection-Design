// RSTRUCT Design Tools: glossary.
// 1. Underlines known terms in the tool inputs, results and calculation sheet; tap or hover shows a short explanation.
// 2. A searchable glossary page at #glossary (and #glossary/<term-id>), linked from the home page and the tool header.
// Entries live in glossary-terms.js (window.RS_GLOSSARY). No server, no AI: everything is static.
(() => {
  "use strict";
  const G = window.RS_GLOSSARY || [];
  if (!G.length) return;
  const byId = Object.fromEntries(G.map(e => [e.id, e]));
  const TOOLS = { shear: "Shear tab", angle: "Clip angles", moment: "Bolted flange plate", endplate: "Extended end plate", brace: "Brace gusset", splice: "Beam / column splice", seat: "Seated connection", sep: "Shear end plate", hanger: "Hanger with prying", hss: "HSS to HSS", base: "Base plate", slab: "Slab on grade", member: "Beam-column design", ofc: "Equipment seismic restraint", snow: "Snow load", wind: "Wind load", seismic: "Seismic load", climate: "Climatic data", beam: "Beam analysis", frame: "Portal frame analysis" };
  const CATS = { gen: "General and loads", bw: "Bolts and welds", conn: "Connection checks", hss: "HSS connections", mem: "Member design", base: "Base plates and anchors", slab: "Slab on grade", an: "Analysis", seis: "Seismic restraint", ld: "Design loads (NBCC 2020)" };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const symHTML = s => esc(s).replace(/([A-Za-zφωβλΔδ′'])_([A-Za-z0-9]+)/g, "$1<sub>$2</sub>");
  const OFF_KEY = "rs-gloss-off";
  const isOff = () => { try { return localStorage.getItem(OFF_KEY) === "1"; } catch (_) { return false; } };

  // ---------- Term matching ----------
  // Plain ASCII word aliases match case-insensitively on word boundaries (an s/es plural is allowed);
  // symbols and anything with non-ASCII ends match exactly, with their own boundaries.
  const wordMap = new Map(), symMap = new Map();
  const isWord = a => /^[A-Za-z0-9](?:.*[A-Za-z0-9])?$/.test(a) && /^[\x20-\x7e–]*$/.test(a);
  G.forEach(e => {
    (e.a || []).forEach(a => (isWord(a) ? wordMap.set(a.toLowerCase(), e.id) : symMap.set(a, e.id)));
    (e.y || []).forEach(y => symMap.set(y, e.id));
  });
  const byLen = (x, y) => y.length - x.length;
  const wordRe = new RegExp(`\\b(?:${[...wordMap.keys()].sort(byLen).map(reEsc).join("|")})(?:es|s)?\\b`, "gi");
  const symRe = new RegExp(`(^|[^A-Za-z0-9_′'])(${[...symMap.keys()].sort(byLen).map(reEsc).join("|")})(?![A-Za-z0-9_′'])`, "g");
  const wordId = m => { const l = m.toLowerCase(); return wordMap.get(l) || wordMap.get(l.replace(/es$/, "")) || wordMap.get(l.replace(/s$/, "")); };

  function findMatches(text) {
    const out = [];
    let m;
    wordRe.lastIndex = 0;
    while ((m = wordRe.exec(text))) { const id = wordId(m[0]); if (id) out.push({ i: m.index, n: m[0].length, id }); }
    symRe.lastIndex = 0;
    while ((m = symRe.exec(text))) { out.push({ i: m.index + m[1].length, n: m[2].length, id: symMap.get(m[2]) }); symRe.lastIndex = m.index + m[0].length; }
    out.sort((a, b) => a.i - b.i || b.n - a.n);
    const keep = []; let end = -1;
    out.forEach(x => { if (x.i >= end) { keep.push(x); end = x.i + x.n; } });
    return keep;
  }

  // ---------- Marking terms in the tools ----------
  const SKIP = "script, style, svg, input, select, option, textarea, button, a, legend, h1, sub, sup, code, dt, .gl, .glpop, #glossPage, .pill, .num, .badge, .seg, .tblock, .u, summary small, [data-nogl], #report";
  const SCOPE = "details.check, fieldset, .bar, .verdict";
  function markRoot(root) {
    if (!root) return;
    const nodes = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (!/[A-Za-z0-9φωκℓ]/.test(n.data) || !n.parentElement || n.parentElement.closest(SKIP) || n.parentElement.closest("[hidden]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
    while (w.nextNode()) nodes.push(w.currentNode);
    const seen = new Map(); // scope element -> ids already marked in it (first occurrence per scope only)
    const seenOf = sc => { if (!seen.has(sc)) seen.set(sc, new Set([...sc.querySelectorAll(".gl")].map(s => s.dataset.g))); return seen.get(sc); };
    nodes.forEach(node => {
      const ms = findMatches(node.data);
      if (!ms.length) return;
      const scope = node.parentElement.closest(SCOPE) || root, s = seenOf(scope);
      const todo = ms.filter(x => (s.has(x.id) ? false : (s.add(x.id), true)));
      if (!todo.length) return;
      const frag = document.createDocumentFragment(), t = node.data, inForm = !!node.parentElement.closest("form");
      let p = 0;
      todo.forEach(x => {
        if (x.i > p) frag.appendChild(document.createTextNode(t.slice(p, x.i)));
        const sp = document.createElement("span");
        sp.className = "gl"; sp.dataset.g = x.id; sp.textContent = t.substr(x.i, x.n);
        if (!inForm) { sp.tabIndex = 0; sp.setAttribute("role", "button"); }
        sp.setAttribute("aria-label", `${sp.textContent}: show the meaning`);
        frag.appendChild(sp); p = x.i + x.n;
      });
      if (p < t.length) frag.appendChild(document.createTextNode(t.slice(p)));
      node.parentNode.replaceChild(frag, node);
    });
  }
  const roots = () => [document.getElementById("f"), document.querySelector("main.results")].filter(Boolean);
  let pending = false;
  const mo = new MutationObserver(() => schedule());
  const observe = () => roots().forEach(r => mo.observe(r, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] }));
  function schedule() {
    if (pending) return; pending = true;
    requestAnimationFrame(() => { pending = false; mo.disconnect(); try { roots().forEach(markRoot); } catch (e) { console.error(e); } observe(); });
  }
  const applyOff = () => document.documentElement.classList.toggle("gl-off", isOff());

  // ---------- Popover ----------
  const pop = document.createElement("div");
  pop.className = "glpop"; pop.id = "glPop"; pop.hidden = true; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-labelledby", "glPopT");
  pop.innerHTML = `<button type="button" class="glx" aria-label="Close">×</button><p class="glk" id="glPopK"></p><h4 id="glPopT"></h4><p class="gld" id="glPopD"></p><p class="glc" id="glPopC"></p><a class="glmore" id="glPopA" href="#glossary">Open the glossary →</a>`;
  let cur = null, pinned = false, tOpen = 0, tClose = 0;
  function openPop(el, pin) {
    const e = byId[el.dataset.g]; if (!e) return;
    clearTimeout(tClose);
    if (!pop.isConnected) document.body.appendChild(pop);
    pop.querySelector("#glPopK").textContent = CATS[e.c] || "";
    pop.querySelector("#glPopT").innerHTML = esc(e.t) + (e.s ? ` <span class="sym">${symHTML(e.s)}</span>` : "");
    pop.querySelector("#glPopD").innerHTML = symHTML(e.d);
    const c = pop.querySelector("#glPopC"); c.hidden = !e.cl; c.textContent = e.cl ? (/^[A-Z]{2,}|^NBCC|^A23|^CSA/.test(e.cl) ? e.cl : "CSA S16-19 " + e.cl) : "";
    pop.querySelector("#glPopA").href = "#glossary/" + e.id;
    if (cur && cur !== el) cur.classList.remove("open");
    cur = el; pinned = pin; el.classList.add("open");
    pop.hidden = false; place();
    if (pin) el.setAttribute("aria-expanded", "true");
  }
  function closePop() {
    clearTimeout(tOpen); clearTimeout(tClose);
    pop.hidden = true; pinned = false;
    if (cur) { cur.classList.remove("open"); cur.removeAttribute("aria-expanded"); }
    cur = null;
  }
  const sheetMode = () => matchMedia("(max-width: 640px)").matches;
  function place() {
    if (!cur || pop.hidden) return;
    if (sheetMode()) { pop.style.left = pop.style.top = ""; return; }
    const r = cur.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = innerHeight;
    if (r.bottom < 0 || r.top > vh) { if (!pinned) closePop(); return; }
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    let left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), vw - pw - 8);
    let top = r.bottom + 8;
    if (top + ph > vh - 8 && r.top - ph - 8 > 8) top = r.top - ph - 8;
    pop.style.left = left + "px"; pop.style.top = Math.max(8, top) + "px";
  }
  document.addEventListener("click", e => {
    const g = e.target.closest && e.target.closest(".gl");
    if (g && !isOff() && !g.closest("#report")) {
      e.preventDefault(); e.stopPropagation(); // keep a tap on a term inside a label or summary from toggling it
      if (cur === g && pinned) closePop(); else openPop(g, true);
      return;
    }
    if (pop.hidden) return;
    if (e.target.closest(".glx")) { const g0 = cur; closePop(); if (g0 && g0.tabIndex === 0) g0.focus(); return; }
    if (e.target.closest(".glmore")) { closePop(); return; }
    if (!pop.contains(e.target)) closePop();
  }, true);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !pop.hidden) { const g0 = cur; closePop(); if (g0 && g0.tabIndex === 0) g0.focus(); return; }
    const g = e.target.closest && e.target.closest(".gl");
    if (g && (e.key === "Enter" || e.key === " ") && !isOff()) { e.preventDefault(); openPop(g, true); }
  });
  // hover preview for mouse users; taps always pin
  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse" || isOff()) return;
    const g = e.target.closest && e.target.closest(".gl");
    if (g) { clearTimeout(tClose); if (pinned && cur !== g) return; if (cur !== g) { clearTimeout(tOpen); tOpen = setTimeout(() => openPop(g, false), 220); } }
    else if (pop.contains(e.target)) clearTimeout(tClose);
  });
  document.addEventListener("pointerout", e => {
    if (e.pointerType !== "mouse") return;
    const from = e.target.closest && (e.target.closest(".gl") || (pop.contains(e.target) && pop));
    if (!from) return;
    const to = e.relatedTarget;
    if (to && (pop.contains(to) || (cur && cur.contains(to)))) return;
    clearTimeout(tOpen);
    if (!pinned && !pop.hidden) tClose = setTimeout(closePop, 200);
  });
  addEventListener("scroll", () => { if (!pop.hidden && !sheetMode()) place(); }, { passive: true, capture: true });
  addEventListener("resize", () => place());

  // ---------- Glossary page ----------
  const page = document.createElement("section");
  page.id = "glossPage"; page.setAttribute("aria-labelledby", "glTitle");
  const norm = s => s.toLowerCase().replace(/[₀-₉]/g, d => "0123456789"["₀₁₂₃₄₅₆₇₈₉".indexOf(d)]).replace(/[_′']/g, "").replace(/[–—]/g, "-");
  const hay = Object.fromEntries(G.map(e => [e.id, norm([e.t, e.s, ...(e.a || []), ...(e.y || []), e.cl, e.d, CATS[e.c]].filter(Boolean).join(" "))]));
  const keys = Object.fromEntries(G.map(e => [e.id, [...(e.y || []), ...(e.a || []), ...(e.s ? e.s.split(/,\s*/) : [])].map(norm)]));
  let built = false, cat = "all";
  function entryHTML(e) {
    const used = (e.u || []).includes("all") ? "All tools" : (e.u || []).filter(u => TOOLS[u]).map(u => `<a href="#${u}">${TOOLS[u]}</a>`).join(" · ");
    const cl = e.cl ? `<span class="glcl">${esc(/^[A-Z]{2,}|^NBCC|^A23|^CSA/.test(e.cl) ? e.cl : "S16-19 " + e.cl)}</span>` : "";
    return `<article class="glent" id="gl-${e.id}" data-id="${e.id}"><h4>${esc(e.t)}${e.s ? ` <span class="sym">${symHTML(e.s)}</span>` : ""}</h4><p>${symHTML(e.d)}</p><p class="glmeta">${cl}${used ? `<span class="glused">Used in: ${used}</span>` : ""}</p></article>`;
  }
  function build() {
    if (built) return; built = true;
    page.innerHTML = `<div class="glcr"><a href="#" class="glback">← All tools</a><b>Glossary</b></div>
      <div class="hero"><h2 id="glTitle">Glossary of <span class="accent">terms</span></h2><p>Plain-language meanings of the terms, symbols and checks used in these tools, with CSA S16-19 clause numbers where they help. In any tool, tap or hover over a term with a dotted underline to see its entry.</p></div>
      <div class="glbar"><input type="search" id="glQ" placeholder="Search, e.g. prying, Whitmore, Cr, U2, 13.11" aria-label="Search the glossary" autocomplete="off" enterkeyhint="search"><label class="glsw"><input type="checkbox" id="glOn"> Underline terms in the tools</label></div>
      <div class="glchips" role="group" aria-label="Filter by topic"><button type="button" data-c="all" class="on" aria-pressed="true">All</button>${Object.entries(CATS).map(([k, v]) => `<button type="button" data-c="${k}" aria-pressed="false">${v}</button>`).join("")}</div>
      <p class="glcount" id="glCount" aria-live="polite"></p>
      <div id="glList"></div>`;
    const list = page.querySelector("#glList");
    list.innerHTML = Object.entries(CATS).map(([k, v]) => {
      const es = G.filter(e => e.c === k).sort((a, b) => a.t.localeCompare(b.t));
      return `<div class="glgrp" data-c="${k}"><h3>${v}</h3>${es.map(entryHTML).join("")}</div>`;
    }).join("");
    const q = page.querySelector("#glQ");
    q.addEventListener("input", filter);
    page.querySelector(".glchips").addEventListener("click", e => {
      const b = e.target.closest("button[data-c]"); if (!b) return;
      cat = b.dataset.c;
      page.querySelectorAll(".glchips button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
      filter();
    });
    const on = page.querySelector("#glOn");
    on.checked = !isOff();
    on.addEventListener("change", () => { try { localStorage.setItem(OFF_KEY, on.checked ? "0" : "1"); } catch (_) {} applyOff(); });
    page.querySelector(".glback").addEventListener("click", e => {
      e.preventDefault();
      history.pushState(null, "", location.pathname + location.search);
      sync();
    });
    filter();
  }
  function filter() {
    const raw = page.querySelector("#glQ").value.trim(), words = norm(raw).split(/\s+/).filter(Boolean);
    // a short query that is exactly a symbol or alias (Cr, Mr, U2, UFM) shows just those entries
    const exact = words.length === 1 && words[0].length <= 4 ? new Set(G.filter(e => keys[e.id].includes(words[0])).map(e => e.id)) : new Set();
    let n = 0;
    page.querySelectorAll(".glent").forEach(a => {
      const id = a.dataset.id, e = byId[id];
      const ok = (cat === "all" || e.c === cat) && (exact.size ? exact.has(id) : words.every(w => hay[id].includes(w)));
      a.hidden = !ok; if (ok) n++;
    });
    page.querySelectorAll(".glgrp").forEach(g => { g.hidden = !g.querySelector(".glent:not([hidden])"); });
    page.querySelector("#glCount").textContent = n === G.length ? `${G.length} terms` : n ? `${n} of ${G.length} terms` : "No terms match. Try a shorter word or a symbol such as Mr or U2.";
  }
  const baseTitle = document.title;
  function sync() {
    const h = decodeURIComponent(location.hash.slice(1));
    const on = h === "glossary" || h.startsWith("glossary/");
    const was = document.body.classList.contains("gloss");
    document.body.classList.toggle("gloss", on);
    closePop();
    if (!on) { document.title = baseTitle; if (was && !h) { document.body.classList.add("home"); scrollTo(0, 0); } return; }
    document.body.classList.add("home");
    build();
    page.querySelector("#glOn").checked = !isOff();
    document.title = "Glossary · " + baseTitle;
    const id = h.split("/")[1];
    page.querySelectorAll(".glent.flash").forEach(a => a.classList.remove("flash"));
    const art = id && page.querySelector("#gl-" + CSS.escape(id));
    if (art) {
      if (art.hidden) { page.querySelector("#glQ").value = ""; cat = "all"; page.querySelectorAll(".glchips button").forEach(x => { const o = x.dataset.c === "all"; x.classList.toggle("on", o); x.setAttribute("aria-pressed", o); }); filter(); }
      requestAnimationFrame(() => { art.scrollIntoView({ block: "center" }); art.classList.add("flash"); });
    } else if (!was) scrollTo(0, 0);
  }

  // ---------- Hook into the page ----------
  function init() {
    const types = document.getElementById("types");
    if (types) {
      types.after(page);
      const sec = document.createElement("section");
      sec.className = "cat glcat";
      sec.innerHTML = `<h2>Reference <span>Plain language</span></h2><div class="cards"><a class="glcard" href="#glossary"><svg viewBox="0 0 48 32" aria-hidden="true"><path d="M8 4h14a4 4 0 0 1 4 4v20a3 3 0 0 0-3-3H8z"/><path class="c" d="M40 4H30a4 4 0 0 0-4 4v20a3 3 0 0 1 3-3h11z"/><path d="M12 10h9M12 14h9M12 18h6"/></svg>Glossary of terms<span class="desc">What Whitmore width, prying, U₂, block shear, class of section, Cr, Mr and ${G.length - 7} other terms mean, in plain language</span><small>Reference · ${G.length} terms</small></a></div>`;
      types.appendChild(sec);
    }
    const crumb = document.getElementById("crumb");
    if (crumb) { const a = document.createElement("a"); a.href = "#glossary"; a.className = "glcrumb"; a.textContent = "Glossary"; a.title = "Plain-language meanings of the terms used here"; crumb.appendChild(a); }
    applyOff();
    schedule();
    observe();
    addEventListener("hashchange", sync);
    addEventListener("popstate", sync);
    sync();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();

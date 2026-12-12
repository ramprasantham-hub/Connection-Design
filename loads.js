// RSTRUCT Design Tools: NBCC 2020 design loads (snow 4.1.6, wind 4.1.7 static procedure, earthquake 4.1.8.11 equivalent static force)
// and the Appendix C climatic data lookup. Climatic data: nbc-climate.js (NBC 2020 Table C-2).
// Seismic hazard: NRCan's 6th-generation model through the public Earthquakes Canada API (2% in 50 years, by site designation).
// Exposes window.NBCC for other tools: climate(name), towns, hazard(lat, lon, site), designS(h, T).
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const ROWS = window.NBC_C2 || [];
  const PROV = { BC: "British Columbia", AB: "Alberta", SK: "Saskatchewan", MB: "Manitoba", ON: "Ontario", QC: "Quebec", NB: "New Brunswick", NS: "Nova Scotia", PE: "Prince Edward Island", NL: "Newfoundland and Labrador", YT: "Yukon", NT: "Northwest Territories", NU: "Nunavut" };
  const KEYS = ["prov", "name", "elev", "tJan25", "tJan1", "tJulDry", "tJulWet", "dd", "r15", "r1d", "rAnn", "mi", "ppn", "drwp", "Ss", "Sr", "q10", "q50", "lat", "lon"];
  const label = r => `${r[1]}, ${r[0]}`;
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const HZ = window.NBC_HZ || [];
  const HK = ["sa0p2", "sa0p5", "sa1p0", "sa2p0", "sa5p0", "sa10p0", "pga"];
  const TOWNS = ROWS.map((r, j) => { const o = {}; KEYS.forEach((k, i) => { o[k] = r[i]; }); o.label = label(r); if (HZ[j]) { o.hz = {}; ["A", "B", "C", "D", "E"].forEach((c, n) => { o.hz[c] = {}; HK.forEach((k, i) => { o.hz[c][k] = HZ[j][n][i]; }); }); } return o; });
  const townAt = (lat, lon) => TOWNS.find(t => Math.abs(t.lat - lat) < 0.0051 && Math.abs(t.lon - lon) < 0.0051);
  const BY = new Map(TOWNS.map(t => [t.label.toLowerCase(), t]));
  const climate = name => BY.get(String(name || "").trim().toLowerCase()) || TOWNS.find(t => t.name.toLowerCase() === String(name || "").trim().toLowerCase()) || null;

  // ---------- NRCan seismic hazard (NBC 2020) ----------
  const API = "https://earthquakescanada.nrcan.gc.ca/api/canshm/graphql";
  const NRC_TOOL = "https://earthquakescanada.nrcan.gc.ca/hazard-alea/interpolat/nbc2020-cnb2020-en.php";
  const FIELDS = "sa0p2 sa0p5 sa1p0 sa2p0 sa5p0 sa10p0 pga pgv";
  const cache = new Map();
  const siteSel = site => (typeof site === "number" || /^\d/.test(String(site)))
    ? `siteDesignationsXv(vs30: ${Math.min(Math.max(+site, 140), 3000)}, poe50: [2.0])`
    : `siteDesignationsXs(siteClass: ${String(site).toUpperCase()}, poe50: [2.0])`;
  async function gql(q) {
    if (cache.has(q)) return cache.get(q);
    const p = fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q }) })
      .then(r => { if (!r.ok) throw new Error("NRCan service answered " + r.status); return r.json(); })
      .then(j => { if (j.errors) throw new Error(j.errors[0].message); return j.data.NBC2020; });
    cache.set(q, p); p.catch(() => cache.delete(q));
    return p;
  }
  // NBC 2020 values are built in for the Table C-2 towns; other points go to NRCan's API, which browsers may refuse (CORS)
  // NRCan 2020 values on a 0.2° grid covering about 100 km around every Table C-2 town, in 2° tiles (hz/<i>_<j>.json,
  // 100 nodes each: null over water or 35 integers = site classes A..E × the 7 HK values × 10000), interpolated bilinearly
  const GS = 0.2, tiles = new Map();
  const fl10 = n => Math.floor(n / 10);
  function loadTile(k) {
    if (!tiles.has(k)) tiles.set(k, fetch(`hz/${k}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null));
    return tiles.get(k);
  }
  async function gridNode(i, j) { const t = await loadTile(`${fl10(i)}_${fl10(j)}`); return t ? t[(i - 10 * fl10(i)) * 10 + (j - 10 * fl10(j))] || null : null; }
  async function gridHazard(lat, lon, sc) {
    const c = "ABCDE".indexOf(sc); if (c < 0 || sc.length !== 1) return null;
    const x = lat / GS, y = lon / GS, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    const N = await Promise.all([[i, j, (1 - u) * (1 - v)], [i + 1, j, u * (1 - v)], [i, j + 1, (1 - u) * v], [i + 1, j + 1, u * v]].map(async ([a, b, w]) => [await gridNode(a, b), w]));
    const ok = N.filter(([n]) => n), ws = ok.reduce((s, [, w]) => s + w, 0);
    if (!ok.length || ws < 0.25) return null; // mostly water or outside the grid
    const o = {}; HK.forEach((k, n) => { o[k] = +(ok.reduce((s, [nd, w]) => s + nd[c * 7 + n] * w, 0) / ws / 10000).toPrecision(3); });
    return o;
  }
  async function hazard(lat, lon, site = "C") {
    const t = townAt(+lat, +lon), sc = String(site).toUpperCase();
    if (t && t.hz && t.hz[sc]) return { ...t.hz[sc], builtIn: true };
    const g = await gridHazard(+lat, +lon, sc);
    if (g) return { ...g, builtIn: true, grid: true };
    try {
      const d = await gql(`query{ NBC2020(latitude: ${(+lat).toFixed(4)}, longitude: ${(+lon).toFixed(4)}){ X: ${siteSel(site)}{ ${FIELDS} } } }`);
      return d.X[0];
    } catch (e) {
      // the live service is usually refused by browsers; fall back to a built-in town within 10 km and say which one
      const n = nearestTown(+lat, +lon);
      if (n && n.km <= 10 && n.t.hz && n.t.hz[sc]) return { ...n.t.hz[sc], builtIn: true, nearestTown: n.t.name + ", " + n.t.prov, km: +n.km.toFixed(1) };
      throw new Error("no Table C-2 town within 10 km has built-in values and the NRCan service could not be reached from the browser");
    }
  }
  const kmTo = (t, lat, lon) => Math.hypot((t.lat - lat) * 111.2, (t.lon - lon) * 111.2 * Math.cos(lat * Math.PI / 180));
  function nearestTown(lat, lon) {
    let best = null;
    TOWNS.forEach(t => { const km = kmTo(t, lat, lon); if (!best || km < best.km) best = { t, km }; });
    return best;
  }
  async function hazardAll(lat, lon) {
    const t = townAt(+lat, +lon); if (t && t.hz) return t.hz;
    const g = {}; for (const c of "ABCDE") { g[c] = await gridHazard(+lat, +lon, c); if (!g[c]) break; }
    if (g.E) { g.grid = true; return g; }
    const d = await gql(`query{ NBC2020(latitude: ${(+lat).toFixed(4)}, longitude: ${(+lon).toFixed(4)}){ ${["A", "B", "C", "D", "E"].map(s => `X${s}: siteDesignationsXs(siteClass: ${s}, poe50: [2.0]){ ${FIELDS} }`).join(" ")} } }`);
    const o = {}; ["A", "B", "C", "D", "E"].forEach(s => { o[s] = d["X" + s][0]; }); return o;
  }
  // design spectrum S(T), Table 4.1.8.4.-C, log-log interpolation
  const TP = [0.2, 0.5, 1, 2, 5, 10];
  function designS(h, T) {
    const v = [Math.max(h.sa0p2, h.sa0p5), h.sa0p5, h.sa1p0, h.sa2p0, h.sa5p0, h.sa10p0];
    if (T <= 0.2) return v[0];
    if (T >= 10) return v[5];
    let i = 0; while (TP[i + 1] < T) i++;
    const [t0, t1, s0, s1] = [TP[i], TP[i + 1], v[i], v[i + 1]];
    if (s0 <= 0 || s1 <= 0) return s0 + (s1 - s0) * (T - t0) / (t1 - t0);
    return Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * (Math.log(T) - Math.log(t0)) / (Math.log(t1) - Math.log(t0)));
  }
  window.NBCC = { towns: TOWNS, climate, townAt, nearestTown, hazard, hazardAll, designS };

  // ---------- helpers ----------
  const f = (x, d = 2) => (x == null || !isFinite(x)) ? "–" : (+x).toFixed(d);
  const num = id => { const el = $(id); return el ? parseFloat(el.value) : NaN; };
  const val = id => { const el = $(id); return el ? el.value : ""; };
  const imp = () => $("uIMP") && $("uIMP").getAttribute("aria-pressed") === "true";
  const kPa = (x, d = 2) => `${f(x, d)} kPa` + (imp() ? ` <span class="ldimp">(${f(x * 20.885, 1)} psf)</span>` : "");
  const kN = (x, d = 1) => `${f(x, d)} kN` + (imp() ? ` <span class="ldimp">(${f(x * 0.224809, 2)} kip)</span>` : "");
  const kNm = (x, d = 0) => `${f(x, d)} kN·m` + (imp() ? ` <span class="ldimp">(${f(x * 0.737562, 0)} kip·ft)</span>` : "");
  const kNpm = (x, d = 2) => `${f(x, d)} kN/m` + (imp() ? ` <span class="ldimp">(${f(x * 68.5218, 0)} plf)</span>` : "");
  const m = (x, d = 2) => `${f(x, d)} m` + (imp() ? ` <span class="ldimp">(${f(x * 3.28084, 1)} ft)</span>` : "");
  const lerp = (x, xs, ys) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1]; };
  const logLerp = (A, a0, a1, v0, v1) => A <= a0 ? v0 : A >= a1 ? v1 : v0 + (v1 - v0) * Math.log10(A / a0) / Math.log10(a1 / a0);
  const IMP = { low: { name: "Low", Is: [0.8, 0.9], Iw: [0.8, 0.75], Ie: 0.8 }, normal: { name: "Normal", Is: [1, 0.9], Iw: [1, 0.75], Ie: 1.0 }, high: { name: "High", Is: [1.15, 0.9], Iw: [1.15, 0.75], Ie: 1.3 }, post: { name: "Post-disaster", Is: [1.25, 0.9], Iw: [1.25, 0.75], Ie: 1.5 } };
  // the picked Table C-2 town, or for a street address the nearest Table C-2 town (with its distance)
  function siteInfo() {
    const t = climate(val("ldTown"));
    if (t) return { town: t, km: 0, addr: null };
    const la = num("ldLat"), lo = num("ldLon");
    if (!isFinite(la) || !isFinite(lo) || !String(val("ldTown")).trim()) return { town: null, km: 0, addr: null };
    const n = nearestTown(la, lo); return { town: n.t, km: n.km, addr: val("ldTown") };
  }
  const locLine = (S, extra = "") => !S.town ? "Location: values entered by hand"
    : S.addr ? `Location: ${S.addr} (${f(num("ldLat"), 4)}, ${f(num("ldLon"), 4)}). Climatic values from the nearest NBC 2020 Table C-2 location, ${S.town.label} (elevation ${S.town.elev} m), about ${f(S.km, 0)} km away. Appendix C: for a site between listed locations, check that the nearest one is representative (elevation, coast, valley) or get values from Environment and Climate Change Canada.`
    : `Location: ${S.town.label}${extra}`;
  const site = () => { const I = siteInfo(), t = I.town; return { town: t, km: I.km, addr: I.addr, imp: IMP[val("ldImp")] || IMP.normal, Ss: num("ldSs"), Sr: num("ldSr"), q50: num("ldQ50"), q10: num("ldQ10") }; };
  const chk = (g, title, clause, lines, extra = {}) => ({ g, title, clause, lines, kind: "info", ...extra });

  // ================= SNOW, NBC 2020 Cl. 4.1.6 =================
  function snow() {
    const S = site(), Ss = S.Ss, Sr = S.Sr, [IsU, IsS] = S.imp.Is;
    const w = Math.min(num("snW"), num("snL")), l = Math.max(num("snW"), num("snL"));
    const alpha = num("snSlope") || 0, slip = $("snSlip").checked, roof = val("snRoof");
    const expo = val("snExp"), Cw = expo === "rural" ? 0.75 : expo === "north" ? 0.5 : 1.0;
    const gam = Math.min(4.0, 0.43 * Ss + 2.2);
    const lc = 2 * w - w * w / l;
    const cbOf = (lcv, cw) => lcv * cw * cw <= 70 ? 0.8 : 1 / cw - (1 / cw - 0.8) * Math.exp(-(lcv * cw * cw - 70) / 100);
    let Cb = cbOf(lc, Cw);
    const hroof = num("snHt"), lowRoof = hroof > 0 && hroof < 1 + Ss / gam;
    if (lowRoof) Cb = 1.0;
    const Cs = slip ? (alpha <= 15 ? 1 : alpha <= 60 ? (60 - alpha) / 45 : 0) : (alpha <= 30 ? 1 : alpha <= 70 ? (70 - alpha) / 40 : 0);
    const SoU = Ss * Cb * Cw * Cs, SrU = Math.min(Sr, SoU);
    const SU = IsU * (SoU + SrU), SS = IsS * (SoU + SrU);
    const checks = [];
    const warn = [];
    if (Cw < 1 && (val("ldImp") === "high" || val("ldImp") === "post")) warn.push("Cw below 1.0 is only allowed for Low and Normal importance buildings (Sentence 4.1.6.2.(4)). Use sheltered (Cw = 1.0).");
    checks.push(chk("Site", "Ground snow and rain loads", "NBC 2020 Table C-2", [
      locLine(S, S.town ? ` (elevation ${S.town.elev} m)` : ""),
      `S<sub>s</sub> = ${kPa(Ss)} (1-in-50-year ground snow load)`, `S<sub>r</sub> = ${kPa(Sr)} (1-in-50-year associated rain load)`,
      `Importance category ${S.imp.name}: I<sub>s</sub> = ${IsU} (ULS), ${IsS} (SLS), Table 4.1.6.2.-A`]));
    checks.push(chk("Roof factors", "Basic roof snow load factor, C<sub>b</sub>", "4.1.6.2.(2)", [
      `Roof plan ${f(w, 1)} m × ${f(l, 1)} m: l<sub>c</sub> = 2w − w²/l = 2(${f(w, 1)}) − ${f(w, 1)}²/${f(l, 1)} = ${f(lc, 1)} m`,
      lowRoof ? `Mean roof height ${f(hroof, 1)} m &lt; 1 + S<sub>s</sub>/γ = ${f(1 + Ss / gam, 2)} m, so C<sub>b</sub> = 1.0 (Clause 4.1.6.2.(2)(c))`
        : lc * Cw * Cw <= 70 ? `l<sub>c</sub>C<sub>w</sub>² = ${f(lc * Cw * Cw, 1)} ≤ 70 m, so C<sub>b</sub> = 0.8`
        : `l<sub>c</sub>C<sub>w</sub>² = ${f(lc * Cw * Cw, 1)} &gt; 70 m: C<sub>b</sub> = 1/C<sub>w</sub> − (1/C<sub>w</sub> − 0.8)·exp[−(l<sub>c</sub>C<sub>w</sub>² − 70)/100] = ${f(Cb, 3)}`,
      `γ = min(4.0, 0.43S<sub>s</sub> + 2.2) = ${f(gam, 2)} kN/m³ (Article 4.1.6.13.)`]));
    checks.push(chk("Roof factors", "Wind exposure, slope and accumulation factors", "4.1.6.2.(3) to (8)", [
      `C<sub>w</sub> = ${Cw}${Cw < 1 ? (Cw === 0.75 ? " (exposed rural site, all conditions of Sentence 4.1.6.2.(4) met)" : " (exposed, north of the treeline)") : " (sheltered or not proven exposed)"}`,
      `Roof slope α = ${f(alpha, 1)}°, ${slip ? "unobstructed slippery roof: C<sub>s</sub> = 1.0 for α ≤ 15°, (60° − α)/45° to 60°" : "C<sub>s</sub> = 1.0 for α ≤ 30°, (70° − α)/40° to 70°"}: C<sub>s</sub> = ${f(Cs, 3)}`,
      `C<sub>a</sub> = 1.0 for the uniform case`, ...warn.map(s => ({ t: "warn", s }))]));
    checks.push(chk("Uniform roof load", "Specified snow load, S", "4.1.6.2.(1)", [
      `S = I<sub>s</sub>[S<sub>s</sub>(C<sub>b</sub>C<sub>w</sub>C<sub>s</sub>C<sub>a</sub>) + S<sub>r</sub>]`,
      `S<sub>s</sub>C<sub>b</sub>C<sub>w</sub>C<sub>s</sub>C<sub>a</sub> = ${f(Ss, 2)} × ${f(Cb, 3)} × ${Cw} × ${f(Cs, 3)} × 1.0 = ${f(SoU, 3)} kPa; S<sub>r</sub> used = min(${f(Sr, 2)}, ${f(SoU, 3)}) = ${f(SrU, 2)} kPa`,
      `ULS: S = ${IsU} × (${f(SoU, 3)} + ${f(SrU, 2)}) = <b>${kPa(SU)}</b>`,
      `SLS: S = ${IsS} × (${f(SoU, 3)} + ${f(SrU, 2)}) = <b>${kPa(SS)}</b>`,
      `Partial loading (4.1.6.3.(2)): flat, shed, gable ≤ 15° and curved roofs also need the full uniform load on any one portion and half of it on the rest (${kPa(SU / 2)} on the half-loaded part).`]));
    const sum = [["Uniform snow load, ULS", kPa(SU)], ["Uniform snow load, SLS", kPa(SS)], ["Partial load case, half-loaded area", kPa(SU / 2)]];
    const prof = { kind: "uniform", SU, Ss, gam, w, l };
    // gable unbalanced, 4.1.6.9
    if (roof === "gable" && alpha > 15) {
      const CaD = alpha <= 20 ? 0.25 + alpha / 20 : 1.25;
      const Sdn = IsU * (Ss * Cb * 1.0 * Cs * CaD + Math.min(Sr, Ss * Cb * Cs * CaD));
      checks.push(chk("Unbalanced load", "Gable roof, unbalanced case", "4.1.6.9.(2)", [
        `α = ${f(alpha, 1)}° &gt; 15°: upwind side C<sub>a</sub> = 0, downwind side C<sub>a</sub> = ${alpha <= 20 ? `0.25 + α/20 = ${f(CaD, 3)}` : "1.25"}, with C<sub>w</sub> = 1.0`,
        `Downwind side, ULS: S = ${IsU} × [${f(Ss, 2)} × ${f(Cb, 3)} × 1.0 × ${f(Cs, 3)} × ${f(CaD, 3)} + S<sub>r</sub>] = <b>${kPa(Sdn)}</b>; upwind side carries no snow`]));
      sum.push(["Gable unbalanced, downwind side (upwind 0)", kPa(Sdn)]);
      prof.gable = { Sdn };
    }
    // drift at a higher roof, 4.1.6.5 and 4.1.6.6
    const dk = val("snDrift");
    if (dk === "step") {
      const h = num("snH"), a = Math.max(0, num("snGap") || 0), ws0 = Math.min(num("snUW"), num("snUL")), ls0 = Math.max(num("snUW"), num("snUL"));
      const hpU = num("snHpU") || 0, hpL = num("snHpL") || 0;
      const lines = [`Step height h = ${m(h)} (lower roof to top of the upper roof parapet), gap a = ${m(a)}`];
      if (a > 5 || h <= 0.8 * Ss / gam) {
        lines.push(a > 5 ? "a &gt; 5 m: drifting from the higher roof need not be considered (Note 1 to Figure 4.1.6.5.-A)." : `h ≤ 0.8S<sub>s</sub>/γ = ${f(0.8 * Ss / gam, 2)} m: drifting need not be considered (Note 1 to Figure 4.1.6.5.-A).`);
        checks.push(chk("Drift at a higher roof", "Drift load on the lower roof", "4.1.6.5., 4.1.6.6.", lines));
      } else {
        const Fof = (beta, wsv, lsv, hp, cws) => { const lcs = 2 * wsv - wsv * wsv / lsv; const hpp = Math.min(Math.max(hp - 0.8 * Ss / gam, 0), lcs / 5); let F = 0.35 * beta * Math.sqrt(Math.max(gam * (lcs - 5 * hpp) / Ss, 0)) + Cb; if (cws >= 1) F = Math.min(F, 5); return { lcs, hpp, F }; };
        const cases = [];
        const c1 = Fof(1.0, ws0, ls0, hpU, Cw); let ca1 = Math.min(1.0 * gam * h / (Cb * Ss), c1.F / Cb), alt = null;
        if (h >= 5) { alt = h <= 25 ? (25 - h) / 20 * (c1.F / Cb - 1) + 1 : 1; }
        cases.push({ n: "I", beta: 1, ...c1, ca: alt != null ? Math.min(ca1, alt) : ca1, ca1, alt });
        const c2 = Fof(0.67, w, l, hpL, Cw); const ca2 = Math.min(0.67 * gam * h / (Cb * Ss), c2.F / Cb);
        cases.push({ n: "II and III", beta: 0.67, ...c2, ca: ca2 });
        cases.forEach(c => lines.push(`Case ${c.n}: β = ${c.beta}, l<sub>cs</sub> = ${f(c.lcs, 1)} m, h′<sub>p</sub> = ${f(c.hpp, 2)} m, F = 0.35β√[γ(l<sub>cs</sub> − 5h′<sub>p</sub>)/S<sub>s</sub>] + C<sub>b</sub> = ${f(c.F, 2)}; C<sub>a0</sub> = min(βγh/(C<sub>b</sub>S<sub>s</sub>), F/C<sub>b</sub>) = min(${f(c.beta * gam * h / (Cb * Ss), 2)}, ${f(c.F / Cb, 2)}) = ${f(c.ca1 != null ? c.ca1 : c.ca, 2)}` + (c.alt != null ? `; h ≥ 5 m, Sentence 4.1.6.5.(4) permits ${f(c.alt, 2)}, so C<sub>a0</sub> = ${f(c.ca, 2)}` : "")));
        const Ca0 = Math.max(1, ...cases.map(c => c.ca));
        const xd = 5 * (Cb * Ss / gam) * (Ca0 - 1);
        const S0 = IsU * (Ss * Cb * 1.0 * 1.0 * Ca0 + Math.min(Sr, Ss * Cb * Ca0));
        const Sat = x => { const ca = x >= xd ? 1 : Ca0 - (Ca0 - 1) * x / xd; return IsU * (Ss * Cb * ca + Math.min(Sr, Ss * Cb * ca)); };
        lines.push(`C<sub>a0</sub> = highest case = ${f(Ca0, 2)} (Sentence 4.1.6.5.(5)); upper roof source ${f(ws0, 1)} × ${f(ls0, 1)} m for Case I, the lower roof ${f(w, 1)} × ${f(l, 1)} m for Cases II and III`);
        lines.push(`Drift length x<sub>d</sub> = 5(C<sub>b</sub>S<sub>s</sub>/γ)(C<sub>a0</sub> − 1) = 5 × (${f(Cb, 3)} × ${f(Ss, 2)} / ${f(gam, 2)}) × (${f(Ca0, 2)} − 1) = <b>${m(xd)}</b>`);
        lines.push(`Peak drift load at the step, ULS (C<sub>w</sub> = 1.0, C<sub>s</sub> = 1.0 per 4.1.6.2.(7)): S = ${IsU} × [${f(Ss, 2)} × ${f(Cb, 3)} × ${f(Ca0, 2)} + S<sub>r</sub>] = <b>${kPa(S0)}</b>, falling linearly to ${kPa(Sat(xd))} at x = x<sub>d</sub>`);
        if (a > 0) lines.push(`Gap a = ${f(a, 2)} m ≤ 5 m: the lower roof takes the drift for x ≥ a (Article 4.1.6.6.): ${kPa(Sat(a))} at its edge`);
        lines.push(`Peak drift depth ≈ S/γ = ${f(S0 / IsU / gam, 2)} m; check it against the step height ${f(h, 2)} m.`);
        checks.push(chk("Drift at a higher roof", "Drift load on the lower roof", "4.1.6.5., 4.1.6.6.", lines));
        sum.push(["Drift: peak at the step, ULS", kPa(S0)], ["Drift length, x<sub>d</sub>", m(xd)], ["Peak accumulation factor, C<sub>a0</sub>", f(Ca0, 2)]);
        Object.assign(prof, { kind: "step", h, a, xd, S0, Ca0, Sat });
      }
    } else if (dk === "proj") {
      const h = num("snPH"), l0 = num("snPL");
      const lines = [`Projection height h = ${m(h)}, longest plan dimension l<sub>0</sub> = ${m(l0)}`];
      if (l0 < 3) { lines.push("l<sub>0</sub> &lt; 3 m: the drift beside the projection need not be considered (Sentence 4.1.6.7.(3))."); checks.push(chk("Drift at a roof projection", "Drift beside a roof projection", "4.1.6.7.", lines)); }
      else {
        const Ca0 = Math.max(1, Math.min(0.67 * gam * h / (Cb * Ss), gam * l0 / (7.5 * Cb * Ss) + 1));
        const xd = Math.min(3.35 * h, 2 / 3 * l0);
        const S0 = IsU * (Ss * Cb * Ca0 + Math.min(Sr, Ss * Cb * Ca0));
        lines.push(`C<sub>a0</sub> = lesser of 0.67γh/(C<sub>b</sub>S<sub>s</sub>) = ${f(0.67 * gam * h / (Cb * Ss), 2)} and γl<sub>0</sub>/(7.5C<sub>b</sub>S<sub>s</sub>) + 1 = ${f(gam * l0 / (7.5 * Cb * Ss) + 1, 2)}: C<sub>a0</sub> = ${f(Ca0, 2)}`,
          `x<sub>d</sub> = lesser of 3.35h = ${f(3.35 * h, 2)} m and (2/3)l<sub>0</sub> = ${f(2 / 3 * l0, 2)} m: x<sub>d</sub> = <b>${m(xd)}</b>`,
          `Peak drift load, ULS: S = ${IsU} × [${f(Ss, 2)} × ${f(Cb, 3)} × ${f(Ca0, 2)} + S<sub>r</sub>] = <b>${kPa(S0)}</b>, linear to the uniform load at x<sub>d</sub>`);
        checks.push(chk("Drift at a roof projection", "Drift beside a roof projection", "4.1.6.7.", lines));
        sum.push(["Projection drift: peak, ULS", kPa(S0)], ["Drift length, x<sub>d</sub>", m(xd)]);
        Object.assign(prof, { kind: "proj", h, xd, S0, Ca0 });
      }
    }
    const trib = num("snTrib");
    if (trib > 0) sum.push(["Uniform line load on a member at " + f(trib, 2) + " m spacing (specified)", kNpm(SU * trib)]);
    return { checks, sum, head: { v: f(SU, 2), u: "kPa", badge: "Snow load, ULS" }, kv: [["S (ULS)", kPa(SU)], ["S (SLS)", kPa(SS)], ["C<sub>b</sub> · C<sub>w</sub> · C<sub>s</sub>", `${f(Cb, 2)} · ${Cw} · ${f(Cs, 2)}`]], gov: `Uniform specified snow load ${kPa(SU)} at ULS for ${S.town ? S.town.label : "the entered site"}.`, svg: snowSVG(prof, alpha, roof), send: trib > 0 ? { case: "S", w: SU * trib } : null, prof };
  }

  // ================= WIND, NBC 2020 Cl. 4.1.7.3 static procedure =================
  const LOWT = { // Table 4.1.7.6, load case A by slope, then case B
    A: [[0, [0.75, 1.15, -1.3, -2.0, -0.7, -1.0, -0.55, -0.8]], [5, [0.75, 1.15, -1.3, -2.0, -0.7, -1.0, -0.55, -0.8]], [20, [1.0, 1.5, -1.3, -2.0, -0.9, -1.3, -0.8, -1.2]], [30, [1.05, 1.3, 0.4, 0.5, -0.8, -1.0, -0.7, -0.9]], [45, [1.05, 1.3, 0.4, 0.5, -0.8, -1.0, -0.7, -0.9]], [90, [1.05, 1.3, 1.05, 1.3, -0.7, -0.9, -0.7, -0.9]]],
    B: [-0.85, -0.9, -1.3, -2.0, -0.7, -1.0, -0.85, -0.9, 0.75, 1.15, -0.55, -0.8]
  };
  const ZA = ["1", "1E", "2", "2E", "3", "3E", "4", "4E"], ZB = ["1", "1E", "2", "2E", "3", "3E", "4", "4E", "5", "5E", "6", "6E"];
  const ZNAME = { "1": "windward wall", "2": "windward roof", "3": "leeward roof", "4": "leeward wall", "5": "gable wall (windward)", "6": "gable wall (leeward)" };
  function wind() {
    const S = site(), q = S.q50, [IwU, IwS] = S.imp.Iw;
    const H = num("wdH"), alpha = num("wdSlope") || 0, Lr = num("wdL"), Wd = num("wdW");
    const least = Math.min(Lr, Wd), rise = (alpha > 0 ? Math.tan(alpha * Math.PI / 180) * Wd / 2 : 0);
    const low = H <= 20 && H < least;
    const terr = val("wdTerr");
    const midRoof = H + rise / 2;
    const href = low ? Math.max(alpha < 7 ? H : midRoof, 6) : Math.max(midRoof, 6);
    const CeOf = hh => terr === "rough" ? Math.max(0.7 * Math.pow(hh / 12, 0.3), 0.7) : terr === "mid" ? (Math.max(Math.pow(hh / 10, 0.2), 0.9) + Math.max(0.7 * Math.pow(hh / 12, 0.3), 0.7)) / 2 : Math.max(Math.pow(hh / 10, 0.2), 0.9);
    const Ce = CeOf(href), Cei = CeOf(Math.max((H + rise) / 2, 6));
    // topography 4.1.7.4
    const topo = val("wdTopo"); let Ct = 1, Ctc = 1, topoLines = ["C<sub>t</sub> = 1.0 (no hill or escarpment, Sentence 4.1.7.4.(1))"];
    if (topo !== "none") {
      const Hh = num("wdHh"), Lh0 = num("wdLh"), x = num("wdX") || 0, z = num("wdZ") || href;
      const P = { hill2: [2.2, 3, 1.5, 1.5], esc2: [1.3, 2.5, 1.5, 4], hill3: [1.6, 4, 1.5, 1.5] }[topo];
      let Lh = Math.max(Lh0, 2 * Hh), ratio = Hh / Lh;
      if (Hh / (2 * Lh) <= 0.1) topoLines = [`H<sub>h</sub>/(2L<sub>h</sub>) = ${f(Hh / (2 * Lh), 3)} ≤ 0.1: C<sub>t</sub> = 1.0`];
      else {
        if (ratio > 0.5) { ratio = 0.5; Lh = 2 * Hh; }
        const dSmax = P[0] * ratio, k = x < 0 ? P[2] : P[3];
        const dS = Math.max(0, dSmax * (1 - Math.abs(x) / (k * Lh)) * Math.exp(-P[1] * z / Lh));
        Ct = (1 + dS / 2.0) * (1 + dS); Ctc = (1 + dS / 2.5) * (1 + dS);
        topoLines = [`${{ hill2: "2-D hill", esc2: "2-D escarpment", hill3: "3-D hill" }[topo]}: H<sub>h</sub> = ${f(Hh, 1)} m, L<sub>h</sub> = ${f(Lh, 1)} m, x = ${f(x, 1)} m, z = ${f(z, 1)} m`,
          `ΔS<sub>max</sub> = ${f(dSmax, 3)}, ΔS = ΔS<sub>max</sub>(1 − |x|/(kL<sub>h</sub>))e<sup>−αz/L<sub>h</sub></sup> = ${f(dS, 3)} (k = ${k}, α = ${P[1]})`,
          `C<sub>t</sub> = (1 + ΔS/C<sub>g</sub>)(1 + ΔS) = ${f(Ct, 3)} with C<sub>g</sub> = 2.0 (structure), ${f(Ctc, 3)} with C<sub>g</sub> = 2.5 (cladding)`];
      }
    }
    const cpiK = val("wdCpi"), CPI = { "1": [-0.15, 0], "2": [-0.45, 0.3], "3": [-0.7, 0.7] }[cpiK];
    const pU = c => IwU * q * Ce * Ct * c; // c = CgCp
    const piU = c => IwU * q * Cei * Ct * 2.0 * c;
    const checks = [], sum = [];
    const dyn = H > 60 || H > 4 * least;
    checks.push(chk("Site", "Reference velocity pressure and factors", "4.1.7.3., Table C-2", [
      locLine(S),
      `q (1/50) = ${kPa(q)}${S.q10 ? `; q (1/10) = ${kPa(S.q10)} for reference` : ""}`,
      `Importance category ${S.imp.name}: I<sub>w</sub> = ${IwU} (ULS), ${IwS} (SLS), Table 4.1.7.3.`,
      `Building: eave height H = ${m(H)}, plan ${f(Lr, 1)} m (along the ridge) × ${f(Wd, 1)} m, roof slope ${f(alpha, 1)}°, mid-roof height ${f(midRoof, 2)} m`,
      dyn ? { t: "warn", s: `H &gt; 60 m or H &gt; 4 × least width: the building is dynamically sensitive (Sentence 4.1.7.2.(2)); the static procedure here is not permitted for the structure, use the Dynamic or Wind Tunnel Procedure.` } : `H ≤ 60 m and H ≤ 4 × least width (${f(4 * least, 1)} m): not dynamically sensitive, Static Procedure permitted (4.1.7.1.(2), 4.1.7.2.)`]));
    checks.push(chk("Site", "Exposure factor, C<sub>e</sub>, and topography, C<sub>t</sub>", "4.1.7.3.(5) to (7), 4.1.7.4.", [
      `Reference height h = ${f(href, 2)} m (${low ? (alpha < 7 ? "eave height, roof slope &lt; 7°, not less than 6 m" : "mid-height of the roof, not less than 6 m") : "mid-height of the roof for roof and side walls; windward walls vary with height"})`,
      terr === "rough" ? `Rough terrain: C<sub>e</sub> = 0.7(h/12)<sup>0.3</sup> ≥ 0.7 = ${f(Ce, 3)}` : terr === "mid" ? `Intermediate terrain, taken as the average of open and rough: C<sub>e</sub> = ${f(Ce, 3)} (see Note A-4.1.7.3.(5)(c) for a proper interpolation)` : `Open terrain: C<sub>e</sub> = (h/10)<sup>0.2</sup> ≥ 0.9 = ${f(Ce, 3)}`,
      `Internal: C<sub>ei</sub> at max(mid-height, 6 m) = ${f(Cei, 3)}, C<sub>gi</sub> = 2.0`, ...topoLines]));
    checks.push(chk("Site", "Internal pressure", "4.1.7.7.", [
      `${{ "1": "Category 1, small uniformly distributed openings (&lt; 0.1% of the surface)", "2": "Category 2, non-uniform openings or wind-resistant openings closed in storms", "3": "Category 3, large openings likely open in storms" }[cpiK]}: C<sub>pi</sub> = ${CPI[0]} to ${CPI[1] >= 0 ? "+" : ""}${CPI[1]}`,
      `p<sub>i</sub> = I<sub>w</sub>qC<sub>ei</sub>C<sub>t</sub>C<sub>gi</sub>C<sub>pi</sub> = ${kPa(piU(CPI[0]))} to ${kPa(piU(CPI[1]))} (ULS)`]));
    const net = (c, side = 1) => [pU(c) - piU(CPI[1]), pU(c) - piU(CPI[0])]; // external minus internal (both signs)
    const rows = [];
    let mw = {};
    if (low) {
      const zW = Math.max(Math.min(0.1 * least, 0.4 * H), 0.04 * least, 1), y = Math.max(6, 2 * zW);
      const tA = LOWT.A, sl = Math.min(alpha, 90), xs = tA.map(r => r[0]);
      const ca = ZA.map((_, i) => lerp(sl, xs, tA.map(r => r[1][i])));
      const lA = [`Low building (H ≤ 20 m and H &lt; least plan dimension ${f(least, 1)} m): C<sub>g</sub>C<sub>p</sub> from Table 4.1.7.6 (linear interpolation on slope)`,
        `End-zone width z = ${f(zW, 2)} m (10% of least dimension, ≤ 40% H, ≥ 4% or 1 m); end-zone width y = max(6 m, 2z) = ${f(y, 2)} m`,
        `External p = I<sub>w</sub>qC<sub>e</sub>C<sub>t</sub>(C<sub>g</sub>C<sub>p</sub>) = ${f(IwU, 2)} × ${f(q, 2)} × ${f(Ce, 3)} × ${f(Ct, 3)} × C<sub>g</sub>C<sub>p</sub> = ${f(IwU * q * Ce * Ct, 3)} × C<sub>g</sub>C<sub>p</sub> kPa`];
      ZA.forEach((z, i) => { lA.push(`Case A zone ${z} (${ZNAME[z[0]]}${z.endsWith("E") ? ", end zone" : ""}): C<sub>g</sub>C<sub>p</sub> = ${f(ca[i], 2)}, p = ${kPa(pU(ca[i]))}`); rows.push(["A", z, ca[i]]); });
      checks.push(chk("Main structure", "Load case A, wind generally perpendicular to the ridge", "4.1.7.6.(2), Table 4.1.7.6", lA));
      const lB = [`Load case B, wind generally parallel to the ridge (all roof slopes)`];
      ZB.forEach((z, i) => { lB.push(`Case B zone ${z} (${ZNAME[z[0]]}${z.endsWith("E") ? ", end zone" : ""}): C<sub>g</sub>C<sub>p</sub> = ${f(LOWT.B[i], 2)}, p = ${kPa(pU(LOWT.B[i]))}`); rows.push(["B", z, LOWT.B[i]]); });
      lB.push("Each corner is taken in turn as the windward corner; Cases A and B are separate load conditions (Note 1 to Figure 4.1.7.6.-A). Foundations take 70% of the effective load (Note 2). Internal pressures act on all inside surfaces together and cancel for the frame as a whole; add them for individual members.");
      checks.push(chk("Main structure", "Load case B, wind generally parallel to the ridge", "4.1.7.6.(2), Table 4.1.7.6", lB));
      const net1 = pU(ca[0]) - pU(ca[6]);
      sum.push(["Case A windward wall, zone 1", kPa(pU(ca[0]))], ["Case A leeward wall, zone 4", kPa(pU(ca[6]))], ["Case A roof, zones 2 / 3", `${kPa(pU(ca[2]))} / ${kPa(pU(ca[4]))}`], ["Net lateral on walls, zones 1 − 4", kPa(net1)]);
      mw = { low: true, ww: pU(ca[0]), lw: pU(ca[6]), r2: pU(ca[2]), r3: pU(ca[4]), wwE: pU(ca[1]), lwE: pU(ca[7]), net: net1, zW, y };
    } else {
      const HD = H / Wd;
      const cpw = HD < 0.25 ? 0.6 : HD < 1 ? 0.27 * (HD + 2) : 0.8, cpl = HD < 0.25 ? -0.3 : HD < 1 ? -0.27 * (HD + 0.88) : -0.5;
      const Cg = 2.0, Ceh = CeOf(Math.max(H + rise, 6)), CeL = CeOf(Math.max((H + rise) / 2, 6));
      const pw = IwU * q * CeOf(Math.max(H, 6)) * Ct * Cg * cpw, pl = IwU * q * CeL * Ct * Cg * cpl, ps = IwU * q * CeOf(Math.max(midRoof, 6)) * Ct * Cg * -0.7, pr1 = IwU * q * CeOf(Math.max(midRoof, 6)) * Ct * Cg * -1.0, pr2 = IwU * q * CeOf(Math.max(midRoof, 6)) * Ct * Cg * (HD >= 1 ? -1.0 : -0.5);
      checks.push(chk("Main structure", "External pressures, building as a whole", "4.1.7.5.(2), (3)", [
        `Not a low building (H &gt; 20 m or H ≥ least plan dimension): C<sub>g</sub> = 2.0 and C<sub>p</sub> from Sentences 4.1.7.5.(2) and (3), wind along the ${f(Wd, 1)} m depth (H/D = ${f(HD, 2)})`,
        `Windward wall: C<sub>p</sub> = ${f(cpw, 3)}; at the top (h = H) p = ${kPa(pw)}; C<sub>e</sub> varies with height (open terrain (z/10)<sup>0.2</sup>)`,
        `Leeward wall: C<sub>p</sub> = ${f(cpl, 3)} at mid-height, p = ${kPa(pl)}`, `Side walls: C<sub>p</sub> = −0.7, p = ${kPa(ps)}`,
        `Roof: C<sub>p</sub> = −1.0 within x ≤ H of the upwind edge (${kPa(pr1)}), ${HD >= 1 ? "−1.0" : "−0.5"} beyond (${kPa(pr2)})`]));
      const nt = pw - pl;
      sum.push(["Windward wall at roof height", kPa(pw)], ["Leeward wall", kPa(pl)], ["Side walls", kPa(ps)], ["Roof near upwind edge / beyond", `${kPa(pr1)} / ${kPa(pr2)}`], ["Net lateral, windward − leeward (top)", kPa(nt)]);
      mw = { low: false, ww: pw, lw: pl, r2: pr1, r3: pr2, net: nt };
    }
    // cladding
    const A = Math.max(num("wdA") || 1, 0.1), par = $("wdPar").checked;
    const cl = [];
    const pc = c => IwU * q * Ce * Ctc * c;
    if (low) {
      const wP = logLerp(A, 1, 50, 1.75, 1.3), wN = logLerp(A, 1, 50, -1.8, -1.5), eN = logLerp(A, 1, 50, -2.1, -1.5);
      cl.push(["Wall interior zone w, pressure", wP], ["Wall interior zone w, suction", wN], ["Wall end zone e, suction", eN]);
      if (alpha <= 7) {
        const rN = logLerp(A, 1, 10, -1.8, -1.5), cN0 = logLerp(A, 1, 10, par ? -4.4 : -5.4, -2.0), cN = A < 1 && par ? -4.4 : logLerp(A, 1, 10, -5.4, -2.0), sN = Math.max(-2.5, logLerp(A, 1, 10, -5.4, -2.0)), rP = logLerp(A, 1, 10, 0.5, 0.3);
        cl.push(["Roof interior r, suction", rN], ["Roof edge s, suction", sN], ["Roof corner c, suction", par && A <= 1 ? -4.4 : cN], ["Roof r, s, c, pressure", rP]);
      }
    } else {
      cl.push(["Wall, pressure", 2.5 * 0.9], ["Wall, suction", 2.5 * -0.9], ["Wall within max(0.1D, 0.1W) of a corner, suction", 2.5 * -1.2], ["Roof, suction", 2.5 * -1.0], ["Roof within max(0.1D, 0.1W) of an edge", 2.5 * -1.5], ["Roof corner zone (0.2D × 0.2W)", 2.5 * (par ? -2.0 : -2.3)]);
    }
    const clLines = [low ? `C<sub>g</sub>C<sub>p</sub> for a tributary area A = ${f(A, 1)} m² from Figure 4.1.7.6.-B (walls)${alpha <= 7 ? " and Figure 4.1.7.6.-C (roof ≤ 7°)" : "; roofs steeper than 7° use Figures 4.1.7.6.-E to -H (not built in yet)"}, read on a log scale` : "C<sub>g</sub> = 2.5 with C<sub>p</sub> from Sentence 4.1.7.5.(4)",
      `External p = I<sub>w</sub>qC<sub>e</sub>C<sub>t</sub>(C<sub>g</sub>C<sub>p</sub>), C<sub>t</sub> = ${f(Ctc, 3)}; net = external − internal, internal C<sub>pi</sub> from ${CPI[0]} to ${CPI[1]}`];
    const clRows = cl.map(([n, c]) => { const pe = pc(c), pin = c >= 0 ? piU(CPI[0]) : piU(CPI[1]), pn = pe - pin; clLines.push(`${n}: C<sub>g</sub>C<sub>p</sub> = ${f(c, 2)}, external ${kPa(pe)}, net with C<sub>pi</sub> = ${c >= 0 ? CPI[0] : CPI[1]}: <b>${kPa(pn)}</b>`); return [n, c, pe, pn]; });
    if (par && low && alpha <= 7) clLines.push("Perimeter parapet 1 m or higher: corner C<sub>g</sub>C<sub>p</sub> for areas below 1 m² reduced to −4.4 (Note 7 to Figure 4.1.7.6.-C).");
    checks.push(chk("Cladding", "Cladding and secondary members", low ? "4.1.7.6.(3), (4)" : "4.1.7.5.(4)", clLines));
    const worst = clRows.reduce((a, r) => Math.abs(r[3]) > Math.abs(a[3]) ? r : a, clRows[0]);
    sum.push(["Cladding, worst net (A = " + f(A, 1) + " m²): " + worst[0].toLowerCase(), kPa(worst[3])]);
    const sp = num("wdBay");
    let send = null;
    if (sp > 0) { sum.push([`Frame at ${f(sp, 2)} m spacing: windward / leeward column line load`, `${kNpm(mw.ww * sp)} / ${kNpm(Math.abs(mw.lw) * sp)}`]); send = { ww: mw.ww * sp, lw: Math.abs(mw.lw) * sp, roof: Math.min(mw.r2, mw.r3) * sp }; }
    return { checks, sum, head: { v: f(mw.net, 2), u: "kPa", badge: "Wind, net lateral" }, kv: [["q (1/50)", kPa(q)], ["C<sub>e</sub> · C<sub>t</sub>", `${f(Ce, 2)} · ${f(Ct, 2)}`], ["Windward / leeward", `${kPa(mw.ww)} / ${kPa(mw.lw)}`], ["Worst cladding", kPa(worst[3])]], gov: `Specified wind pressures at ULS (I<sub>w</sub> = ${IwU}) for ${S.town ? S.town.label : "the entered site"}${low ? ", low-building coefficients" : ""}.`, svg: windSVG(mw, H, rise, Wd), send };
  }

  // ================= EARTHQUAKE, NBC 2020 Cl. 4.1.8.11 equivalent static force =================
  // [name, Rd, Ro, height limits SC1..SC4 (0 = no limit, -1 = not permitted), system for Ta/Mv]
  const SFRS = [
    ["Steel (CSA S16)", [
      ["Ductile moment-resisting frames", 5.0, 1.5, [0, 0, 0, 0], "mrfS"], ["Moderately ductile moment-resisting frames", 3.5, 1.5, [0, 0, 0, 0], "mrfS"], ["Limited ductility moment-resisting frames", 2.0, 1.3, [0, 0, 60, 30], "mrfS"],
      ["Moderately ductile truss moment-resisting frames", 3.5, 1.6, [0, 0, 50, 30], "mrfS"],
      ["MD concentrically braced, tension-compression braces", 3.0, 1.3, [0, 0, 40, 40], "brace"], ["MD concentrically braced, tension only braces", 3.0, 1.3, [0, 0, 20, 20], "brace"],
      ["LD concentrically braced, tension-compression braces", 2.0, 1.3, [0, 0, 60, 60], "brace"], ["LD concentrically braced, tension only braces", 2.0, 1.3, [0, 0, 40, 40], "brace"],
      ["Ductile buckling-restrained braced frames", 4.0, 1.2, [0, 0, 40, 40], "brace"], ["Ductile eccentrically braced frames", 4.0, 1.5, [0, 0, 0, 0], "brace"],
      ["Ductile plate walls", 5.0, 1.6, [0, 0, 0, 0], "wall"], ["Moderately ductile plate walls", 3.5, 1.3, [0, 0, 40, 40], "wall"], ["Limited ductility plate walls", 2.0, 1.3, [0, 0, 60, 60], "wall"],
      ["Conventional construction, assembly occupancies", 1.5, 1.3, [0, 0, 15, 15], "brace"], ["Conventional construction, other occupancies", 1.5, 1.3, [0, 0, 60, 40], "brace"], ["Other steel SFRS", 1.0, 1.0, [15, 15, -1, -1], "other"]]],
    ["Concrete (CSA A23.3)", [
      ["Ductile moment-resisting frames", 4.0, 1.7, [0, 0, 0, 0], "mrfC"], ["Moderately ductile moment-resisting frames", 2.5, 1.4, [0, 0, 60, 40], "mrfC"],
      ["Ductile coupled walls", 4.0, 1.7, [0, 0, 0, 0], "cwall"], ["Moderately ductile coupled walls", 2.5, 1.4, [0, 0, 0, 60], "cwall"], ["Ductile partially coupled walls", 3.5, 1.7, [0, 0, 0, 0], "wall"], ["Moderately ductile partially coupled walls", 2.0, 1.4, [0, 0, 0, 60], "wall"],
      ["Ductile shear walls", 3.5, 1.6, [0, 0, 0, 0], "wall"], ["Moderately ductile shear walls", 2.0, 1.4, [0, 0, 0, 60], "wall"],
      ["Conventional moment-resisting frames", 1.5, 1.3, [0, 0, 20, 10], "mrfC"], ["Conventional shear walls", 1.5, 1.3, [0, 0, 40, 30], "wall"], ["Two-way slabs without beams", 1.3, 1.3, [20, 15, -1, -1], "other"],
      ["Tilt-up, moderately ductile walls and frames", 2.0, 1.3, [30, 25, 25, 25], "wall"], ["Tilt-up, limited ductility walls and frames", 1.5, 1.3, [30, 25, 20, 20], "wall"], ["Tilt-up, conventional walls and frames", 1.3, 1.3, [25, 20, -1, -1], "wall"], ["Other concrete SFRS", 1.0, 1.0, [15, 15, -1, -1], "other"]]],
    ["Timber (CSA O86)", [
      ["Nailed shear walls, wood-based panel", 3.0, 1.7, [0, 0, 30, 20], "wall"], ["Shear walls, wood-based and gypsum panels", 2.0, 1.7, [0, 0, 20, 20], "wall"],
      ["MD cross-laminated timber shear walls, platform", 2.0, 1.5, [30, 30, 30, 20], "wall"], ["LD cross-laminated timber shear walls, platform", 1.0, 1.3, [30, 30, 30, 20], "wall"],
      ["Braced or moment frames with ductile connections, MD", 2.0, 1.5, [0, 0, 20, 20], "other"], ["Braced or moment frames with ductile connections, LD", 1.5, 1.5, [0, 0, 15, 15], "other"], ["Other wood or gypsum SFRS", 1.0, 1.0, [15, 15, -1, -1], "other"]]],
    ["Masonry (CSA S304)", [
      ["Ductile shear walls", 3.0, 1.5, [0, 0, 60, 40], "wall"], ["Moderately ductile shear walls", 2.0, 1.5, [0, 0, 60, 40], "wall"], ["Conventional shear walls", 1.5, 1.5, [0, 60, 30, 15], "wall"],
      ["Conventional moment-resisting frames", 1.5, 1.5, [0, 30, -1, -1], "mrfO"], ["Unreinforced masonry", 1.0, 1.0, [30, 15, -1, -1], "wall"], ["Other masonry SFRS", 1.0, 1.0, [15, -1, -1, -1], "other"]]],
    ["Cold-formed steel (CSA S136)", [
      ["Screw-connected shear walls, wood-based panels", 2.5, 1.7, [20, 20, 20, 20], "wall"], ["Screw-connected shear walls, wood and gypsum panels", 1.5, 1.7, [20, 20, 20, 20], "wall"],
      ["Diagonal strap braced walls, limited ductility", 1.9, 1.3, [20, 20, 20, 20], "brace"], ["Diagonal strap braced walls, conventional", 1.2, 1.3, [15, 15, -1, -1], "brace"], ["Other cold-formed SFRS", 1.0, 1.0, [15, 15, -1, -1], "other"]]]
  ];
  const SFRS_FLAT = []; SFRS.forEach(([g, list]) => list.forEach(r => SFRS_FLAT.push([g, ...r])));
  // Table 4.1.8.11: Mv at Ta = 0.5, 1, 2, 5 and J at the same, for ratio S(0.2)/S(5.0) = 5, 20, 40, 70
  const MVJ = {
    mrf: [[[1, 1, 1, null], [1, 1, 0.95, null]], [[1, 1, 1, null], [1, 0.97, 0.88, null]], [[1, 1, 1, null], [1, 0.90, 0.79, null]], [[1, 1, 1, null], [0.98, 0.88, 0.70, null]]],
    cwall: [[[1, 1, 1, 1], [1, 1, 0.95, 0.80]], [[1, 1, 1, 1.09], [1, 0.97, 0.88, 0.66]], [[1, 1, 1, 1.33], [1, 0.90, 0.79, 0.52]], [[1, 1, 1, 1.90], [0.98, 0.88, 0.70, 0.40]]],
    brace: [[[1, 1, 1, null], [1, 0.98, 0.93, null]], [[1, 1, 1, null], [1, 0.91, 0.80, null]], [[1, 1, 1, null], [0.91, 0.82, 0.72, null]], [[1, 1, 1.19, null], [0.91, 0.77, 0.61, null]]],
    wall: [[[1, 1, 1, 1.30], [1, 1, 0.85, 0.59]], [[1, 1, 1.18, 2.50], [1, 0.80, 0.60, 0.35]], [[1, 1.25, 1.85, 4.10], [0.80, 0.59, 0.42, 0.23]], [[1, 1.25, 2.30, 6.40], [0.80, 0.56, 0.30, 0.18]]],
    other: [[[1, 1, 1, null], [1, 1, 0.85, null]], [[1, 1, 1.18, null], [1, 0.80, 0.60, null]], [[1, 1.25, 1.85, null], [0.80, 0.59, 0.44, null]], [[1, 1.37, 2.30, null], [0.80, 0.56, 0.30, null]]]
  };
  const RAT = [5, 20, 40, 70], TT = [0.5, 1, 2, 5];
  function mvj(cat, ratio, Ta) {
    const tbl = MVJ[cat]; const r = Math.min(ratio, 70);
    const atRatio = (k, i) => { // k: 0 Mv, 1 J; i: period index
      const vals = tbl.map(row => row[k][i]);
      if (vals.some(v => v == null)) return null;
      if (r <= 5) return 1 + (vals[0] - 1) * r / 5;
      return lerp(r, RAT, vals);
    };
    const longOK = cat === "wall" || cat === "cwall";
    const Tuse = longOK ? Math.min(Ta, 4.0) : Math.min(Ta, 2.0);
    const series = k => TT.map((_, i) => atRatio(k, i));
    const at = (k, T) => { const s = series(k); const xs = TT.filter((_, i) => s[i] != null), ys = s.filter(v => v != null); return lerp(T, xs, ys); };
    return { Mv: at(0, Tuse), J: at(1, Tuse), Tuse };
  }
  function seismic() {
    const S = site(), Ie = S.imp.Ie;
    const h = { sa0p2: num("ldSa02"), sa0p5: num("ldSa05"), sa1p0: num("ldSa10"), sa2p0: num("ldSa20"), sa5p0: num("ldSa50"), sa10p0: num("ldSa100"), pga: num("ldPGA") };
    const sys = SFRS_FLAT[+val("eqSys")] || SFRS_FLAT[1];
    const [grp, sname, Rd, Ro, lim, cat0] = sys;
    const tcat = val("eqTa") === "auto" ? cat0 : val("eqTa");
    const N = Math.max(1, Math.min(30, Math.round(num("eqN") || 1))), h1 = num("eqH1"), ht = num("eqHt") || h1;
    const Wf = num("eqWf"), Wr = num("eqWr");
    const lv = []; for (let i = 1; i <= N; i++) lv.push({ i, h: h1 + (i - 1) * ht, W: i === N ? Wr : Wf });
    const hn = lv[N - 1].h, W = lv.reduce((a, x) => a + x.W, 0);
    // period
    let TaE, TaTxt;
    const one = N === 1 && $("eqDeck").checked, Ld = num("eqLd") || 0;
    if (one && (tcat === "mrfS" || tcat === "brace")) { TaE = 0.035 * hn + 0.004 * Ld; TaTxt = `single-storey steel deck or wood diaphragm, steel frames: T<sub>a</sub> = 0.035h<sub>n</sub> + 0.004L = 0.035(${f(hn, 2)}) + 0.004(${f(Ld, 1)})`; }
    else if (one && tcat === "wall") { TaE = 0.05 * Math.pow(hn, 0.75) + 0.004 * Ld; TaTxt = `single-storey with steel deck or wood diaphragm, shear walls: T<sub>a</sub> = 0.05h<sub>n</sub><sup>3/4</sup> + 0.004L`; }
    else if (tcat === "mrfS") { TaE = 0.085 * Math.pow(hn, 0.75); TaTxt = `steel moment frame: T<sub>a</sub> = 0.085h<sub>n</sub><sup>3/4</sup> = 0.085(${f(hn, 2)})<sup>3/4</sup>`; }
    else if (tcat === "mrfC") { TaE = 0.075 * Math.pow(hn, 0.75); TaTxt = `concrete moment frame: T<sub>a</sub> = 0.075h<sub>n</sub><sup>3/4</sup>`; }
    else if (tcat === "mrfO") { TaE = 0.1 * N; TaTxt = `other moment frame: T<sub>a</sub> = 0.1N = 0.1(${N})`; }
    else if (tcat === "brace") { TaE = 0.025 * hn; TaTxt = `braced frame: T<sub>a</sub> = 0.025h<sub>n</sub> = 0.025(${f(hn, 2)})`; }
    else { TaE = 0.05 * Math.pow(hn, 0.75); TaTxt = `shear wall and other structures: T<sub>a</sub> = 0.05h<sub>n</sub><sup>3/4</sup> = 0.05(${f(hn, 2)})<sup>3/4</sup>`; }
    const Tm = num("eqTm");
    const capF = one ? 1.5 : (/^mrf/.test(tcat) ? 1.5 : tcat === "brace" || tcat === "wall" || tcat === "cwall" ? 2.0 : 1.0);
    let Ta = TaE, taNote = "";
    if (Tm > 0) { Ta = Math.min(Tm, capF * TaE); taNote = `Period from analysis ${f(Tm, 3)} s, limited to ${capF} × ${f(TaE, 3)} = ${f(capF * TaE, 3)} s (4.1.8.11.(3)(d)${one ? ", (4)(c)" : ""}): T<sub>a</sub> = ${f(Ta, 3)} s`; }
    const ok = [h.sa0p2, h.sa0p5, h.sa1p0, h.sa2p0, h.sa5p0, h.sa10p0].every(v => isFinite(v) && v >= 0);
    const checks = [], sum = [];
    if (!ok) {
      checks.push(chk("Site", "Seismic hazard values needed", "4.1.8.4.", [{ t: "warn", s: "Pick a town or enter latitude and longitude, then press Get NRCan values (or type the S<sub>a</sub>(T) values from the NRCan seismic hazard tool)." }]));
      return { checks, sum, head: { v: "–", u: "", badge: "Waiting for hazard values" }, kv: [], gov: "Enter the site's spectral accelerations to compute the base shear.", svg: "" };
    }
    const ST = T => designS(h, T);
    const S02 = ST(0.2), S05 = ST(0.5), S10 = ST(1.0), S20 = ST(2.0), S40 = ST(4.0), S50 = ST(5.0);
    // Table 4.1.8.5.-B: the more severe of the categories from IE S(0.2) and IE S(1.0)
    const SC = Math.max(Ie * S02 > 0.75 ? 4 : Ie * S02 >= 0.35 ? 3 : Ie * S02 >= 0.2 ? 2 : 1, Ie * S10 > 0.3 ? 4 : Ie * S10 >= 0.2 ? 3 : Ie * S10 >= 0.1 ? 2 : 1);
    const limit = lim[SC - 1];
    const mvCat = /^mrf/.test(tcat) ? "mrf" : tcat;
    const ratio = S50 > 0 ? S02 / S50 : 70;
    const { Mv, J, Tuse } = mvj(mvCat, ratio, Ta);
    const STa = ST(Tuse !== Ta && (mvCat === "wall" || mvCat === "cwall") ? Tuse : Ta);
    const RdRo = Rd * Ro;
    const Vb = STa * Mv * Ie * W / RdRo;
    const isWall = mvCat === "wall" || mvCat === "cwall";
    const Vmin = (isWall ? S40 : S20) * Mv * Ie * W / RdRo;
    const XF = val("ldSite") === "F";
    const Vmax = (!XF && Rd >= 1.5) ? Math.max(2 / 3 * S02, S05) * Ie * W / RdRo : Infinity;
    let V = Math.max(Vb, Vmin); const capped = V > Vmax; if (capped) V = Vmax;
    const Ft = Ta > 0.7 ? Math.min(0.07 * Ta * V, 0.25 * V) : 0;
    const sWh = lv.reduce((a, x) => a + x.W * x.h, 0);
    lv.forEach(x => { x.F = (V - Ft) * x.W * x.h / sWh + (x.i === N ? Ft : 0); });
    for (let i = N - 1; i >= 0; i--) lv[i].Vs = lv[i].F + (i < N - 1 ? lv[i + 1].Vs : 0);
    lv.forEach((x, k) => { const below = k === 0 ? 0 : lv[k - 1].h; x.hb = below; });
    const Mat = hx => lv.filter(x => x.h > hx).reduce((a, x) => a + x.F * (x.h - hx), 0);
    const Jx = hx => hx >= 0.6 * hn ? 1 : J + (1 - J) * hx / (0.6 * hn);
    const M0 = J * Mat(0);
    const siteTxt = val("ldSite") === "V" ? `X<sub>${f(num("ldVs"), 0)}</sub> (measured V<sub>s30</sub>)` : `X<sub>${val("ldSite")}</sub> (site class ${val("ldSite")})`;
    checks.push(chk("Site", "Seismic hazard and design spectrum", "4.1.8.4., Table 4.1.8.4.-C", [
      S.addr ? `Site: ${S.addr} (${f(num("ldLat"), 4)}, ${f(num("ldLon"), 4)})` : S.town ? `Location: ${S.town.label} (${f(num("ldLat"), 3)}, ${f(num("ldLon"), 3)})` : `Site: ${f(num("ldLat"), 3)}, ${f(num("ldLon"), 3)}`,
      `Site designation ${siteTxt}; 2% in 50 years values from NRCan's 2020 seismic hazard model`,
      `S<sub>a</sub>(0.2) = ${f(h.sa0p2, 3)}, S<sub>a</sub>(0.5) = ${f(h.sa0p5, 3)}, S<sub>a</sub>(1.0) = ${f(h.sa1p0, 3)}, S<sub>a</sub>(2.0) = ${f(h.sa2p0, 3)}, S<sub>a</sub>(5.0) = ${f(h.sa5p0, 3)}, S<sub>a</sub>(10) = ${f(h.sa10p0, 3)}${isFinite(h.pga) ? `, PGA = ${f(h.pga, 3)}` : ""} (g)`,
      `S(0.2) = max(S<sub>a</sub>(0.2), S<sub>a</sub>(0.5)) = ${f(S02, 3)}; other S(T) by log-log interpolation`]));
    checks.push(chk("Building", "Importance, seismic category and SFRS", "4.1.8.5., 4.1.8.9.", [
      `Importance category ${S.imp.name}: I<sub>E</sub> = ${Ie} (Table 4.1.8.5.-A)`,
      `I<sub>E</sub>S(0.2) = ${f(Ie * S02, 3)}, I<sub>E</sub>S(1.0) = ${f(Ie * S10, 3)}: Seismic Category <b>SC${SC}</b> (Table 4.1.8.5.-B)`,
      `SFRS: ${grp}, ${sname.toLowerCase()}: R<sub>d</sub> = ${Rd}, R<sub>o</sub> = ${Ro}, R<sub>d</sub>R<sub>o</sub> = ${f(RdRo, 2)} (Table 4.1.8.9.)`,
      limit === -1 ? { t: "warn", s: `This SFRS is not permitted (NP) in SC${SC}.` } : limit === 0 ? `Height limit in SC${SC}: none (NL)` : (hn <= limit ? `Height limit in SC${SC}: ${limit} m; h<sub>n</sub> = ${f(hn, 1)} m OK` : { t: "warn", s: `Height limit in SC${SC} is ${limit} m but h<sub>n</sub> = ${f(hn, 1)} m: not permitted.` }),
      ...(grp.startsWith("Steel") && SC >= 3 ? ["Check CSA S16-19 Clause 27 for the system's added design force levels and detailing."] : [])]));
    checks.push(chk("Building", "Weight and period", "4.1.8.11.(3) to (5)", [
      `${N} storey${N > 1 ? "s" : ""}: first storey ${f(h1, 2)} m${N > 1 ? `, typical storey ${f(ht, 2)} m` : ""}; h<sub>n</sub> = ${m(hn)}`,
      `W = ΣW<sub>i</sub> = ${N > 1 ? `${N - 1} × ${f(Wf, 0)} + ` : ""}${f(Wr, 0)} = ${kN(W, 0)} (dead load plus 25% of design snow, 60% of storage and full tanks, Sentence 4.1.8.11.(5))`,
      `Empirical period, ${TaTxt} = ${f(TaE, 3)} s`, ...(taNote ? [taNote] : [])]));
    checks.push(chk("Base shear", "Lateral earthquake force, V", "4.1.8.11.(2), (6), Table 4.1.8.11", [
      `S(0.2)/S(5.0) = ${f(S02, 3)} / ${f(S50, 4)} = ${f(ratio, 1)}; ${{ mrf: "moment-resisting frames", cwall: "coupled walls", brace: "braced frames", wall: "walls, wall-frame systems", other: "other systems" }[mvCat]}: M<sub>v</sub> = ${f(Mv, 3)}, J = ${f(J, 3)}${Tuse !== Ta ? ` (at T = ${f(Tuse, 1)} s per the Notes to Table 4.1.8.11)` : ""}`,
      `S(T<sub>a</sub>) = S(${f(Ta, 3)}) = ${f(STa, 3)}`,
      `V = S(T<sub>a</sub>)M<sub>v</sub>I<sub>E</sub>W/(R<sub>d</sub>R<sub>o</sub>) = ${f(STa, 3)} × ${f(Mv, 3)} × ${Ie} × ${f(W, 0)} / ${f(RdRo, 2)} = ${kN(Vb)}`,
      `Minimum: S(${isWall ? "4.0" : "2.0"})M<sub>v</sub>I<sub>E</sub>W/(R<sub>d</sub>R<sub>o</sub>) = ${f(isWall ? S40 : S20, 4)} × ${f(Mv, 3)} × ${Ie} × ${f(W, 0)} / ${f(RdRo, 2)} = ${kN(Vmin)}`,
      isFinite(Vmax) ? `Need not exceed the larger of (2/3)S(0.2) and S(0.5), × I<sub>E</sub>W/(R<sub>d</sub>R<sub>o</sub>): max(${f(2 / 3 * S02, 3)}, ${f(S05, 3)}) × ${Ie} × ${f(W, 0)} / ${f(RdRo, 2)} = ${kN(Vmax)}` : "R<sub>d</sub> &lt; 1.5 or site X<sub>F</sub>: no upper cap",
      `<b>V = ${kN(V)}</b> (${f(V / W * 100, 2)}% of W)${capped ? ", capped by Clause (2)(c)" : Vmin > Vb ? ", set by the minimum" : ""}`]));
    const fl = [`F<sub>t</sub> = ${Ta > 0.7 ? `0.07T<sub>a</sub>V ≤ 0.25V = ${kN(Ft)}` : "0 (T<sub>a</sub> ≤ 0.7 s)"}; F<sub>x</sub> = (V − F<sub>t</sub>)W<sub>x</sub>h<sub>x</sub>/ΣW<sub>i</sub>h<sub>i</sub>`];
    [...lv].reverse().forEach(x => fl.push(`Level ${x.i} (h = ${f(x.h, 2)} m, W = ${f(x.W, 0)} kN): F<sub>x</sub> = ${kN(x.F)}, storey shear below = ${kN(x.Vs)}, overturning M<sub>x</sub> at the storey below = ${kNm(Jx(x.hb) * Mat(x.hb))}`));
    fl.push(`Base overturning moment M = J ΣF<sub>i</sub>h<sub>i</sub> = ${f(J, 3)} × ${f(Mat(0), 0)} = ${kNm(M0)} (J<sub>x</sub> = 1.0 above 0.6h<sub>n</sub>, Sentence 4.1.8.11.(8))`);
    fl.push("Add accidental torsion T<sub>x</sub> = F<sub>x</sub>(e<sub>x</sub> ± 0.10D<sub>nx</sub>) and check torsional sensitivity B (Sentences 4.1.8.11.(9) to (11)).");
    checks.push(chk("Distribution", "Storey forces and overturning", "4.1.8.11.(7), (8)", fl));
    sum.push(["Seismic Category", "SC" + SC], ["T<sub>a</sub>", f(Ta, 3) + " s"], ["S(T<sub>a</sub>) · M<sub>v</sub>", `${f(STa, 3)} · ${f(Mv, 2)}`], ["Base shear V", kN(V)], ["V / W", f(V / W * 100, 2) + "%"], ["Top force F<sub>t</sub>", kN(Ft)], ["Base overturning moment", kNm(M0)]);
    return { checks, sum, head: { v: f(V, 0), u: "kN", badge: `Base shear, SC${SC}` }, kv: [["V", kN(V)], ["T<sub>a</sub>", f(Ta, 2) + " s"], ["R<sub>d</sub>R<sub>o</sub>", f(RdRo, 2)], ["Category", "SC" + SC]], gov: `Equivalent static base shear ${kN(V)} (${f(V / W * 100, 2)}% of W) for ${sname.toLowerCase()} (${grp.split(" ")[0].toLowerCase()}).`, svg: seisSVG(h, Ta, lv, ST, V), send: N === 1 ? { V } : null };
  }

  // ================= CLIMATE DATA =================
  function climateTool() {
    const SI = siteInfo(), t = SI.town;
    const checks = [], sum = [];
    if (!t) {
      checks.push(chk("Site", "Pick a location", "Table C-2", [{ t: "warn", s: "Type a town name and pick it from the list. NBC 2020 Table C-2 lists 680 locations." }]));
      return { checks, sum, head: { v: "–", u: "", badge: "No location" }, kv: [], gov: "Pick a location to see its NBC 2020 climatic design data.", svg: "" };
    }
    const rows = [["Province or territory", PROV[t.prov]], ["Elevation", t.elev + " m"], ["Latitude, longitude (approximate)", `${f(t.lat, 3)}, ${f(t.lon, 3)}`],
      ["January design temperature, 2.5%", t.tJan25 + " °C"], ["January design temperature, 1%", t.tJan1 + " °C"], ["July 2.5% dry / wet bulb", `${t.tJulDry} °C / ${t.tJulWet} °C`],
      ["Degree-days below 18 °C", t.dd], ["15-minute rain", t.r15 + " mm"], ["One-day rain, 1/50", t.r1d + " mm"], ["Annual rain", t.rAnn + " mm"], ["Moisture index", t.mi], ["Annual total precipitation", t.ppn + " mm"], ["Driving rain wind pressure, 1/5", t.drwp + " Pa"],
      ["Ground snow load, S<sub>s</sub> (1/50)", kPa(t.Ss, 1)], ["Associated rain load, S<sub>r</sub> (1/50)", kPa(t.Sr, 1)], ["Hourly wind pressure, 1/10", kPa(t.q10)], ["Hourly wind pressure, 1/50", kPa(t.q50)]];
    if (SI.addr) {
      const la = num("ldLat"), lo = num("ldLon"), near = TOWNS.map(x => ({ x, km: kmTo(x, la, lo) })).sort((a, b) => a.km - b.km).slice(0, 3);
      rows.unshift(["Site", `${esc(SI.addr)} (${f(la, 4)}, ${f(lo, 4)})`], ["Climatic values from", `${t.label}, the nearest Table C-2 location, about ${f(SI.km, 0)} km away`],
        ["Next nearest", near.slice(1).map(n => `${n.x.label} (${f(n.km, 0)} km, S<sub>s</sub> ${f(n.x.Ss, 1)}, q<sub>50</sub> ${f(n.x.q50, 2)})`).join("; ")]);
    }
    rows.forEach(r => sum.push(r));
    checks.push(chk("Climate", "Climatic design data", "NBC 2020 Appendix C, Table C-2", rows.map(([k, v]) => `${k}: ${v}`).concat(["Snow loads are for the location's elevation; adjust for sites at a different elevation (Appendix C). Wind pressures are for open terrain at 10 m."])));
    const hz = HZALL, P = SI.addr ? { lat: num("ldLat"), lon: num("ldLon") } : t;
    if (hz && hz.key === `${P.lat},${P.lon}`) {
      const L = ["Site designation: S<sub>a</sub>(0.2), S<sub>a</sub>(0.5), S<sub>a</sub>(1.0), S<sub>a</sub>(2.0), S<sub>a</sub>(5.0), S<sub>a</sub>(10), PGA (g), 2% in 50 years"];
      ["A", "B", "C", "D", "E"].forEach(s => { const v = hz.d[s]; L.push(`X<sub>${s}</sub>: ${[v.sa0p2, v.sa0p5, v.sa1p0, v.sa2p0, v.sa5p0, v.sa10p0, v.pga].map(x => f(x, 3)).join(", ")}`); });
      L.push(SI.addr ? `From NRCan's 6th-generation seismic hazard model (NBC 2020 Sentence 4.1.8.4.(1)) at the site (${f(P.lat, 4)}, ${f(P.lon, 4)}), ${hz.d.grid ? "interpolated from a 0.2° grid of NRCan values" : "from NRCan"}. Confirm with the <a href="${NRC_TOOL}" target="_blank" rel="noopener">NRCan tool</a> for the final design.`
        : `From NRCan's 6th-generation seismic hazard model (NBC 2020 Sentence 4.1.8.4.(1)) at the town's approximate coordinates (${f(t.lat, 3)}, ${f(t.lon, 3)}). For design, get the values for the project site's own coordinates from the <a href="${NRC_TOOL}" target="_blank" rel="noopener">NRCan tool</a>.`);
      checks.push(chk("Seismic", "Seismic hazard values (Part 4)", "4.1.8.4., NRCan", L));
      sum.push(["S<sub>a</sub>(0.2) / S<sub>a</sub>(1.0), site class C", `${f(hz.d.C.sa0p2, 3)} / ${f(hz.d.C.sa1p0, 3)} g`], ["PGA, site class C", f(hz.d.C.pga, 3) + " g"]);
    } else {
      checks.push(chk("Seismic", "Seismic hazard values (Part 4)", "4.1.8.4., NRCan", [HZERR ? { t: "warn", s: "Could not reach NRCan's seismic hazard service: " + HZERR } : "Loading the NRCan 2020 values for site classes A to E…"]));
      fetchAll(P);
    }
    return { checks, sum, head: { v: f(t.Ss, 1), u: "kPa S<sub>s</sub>", badge: SI.addr ? "Nearest: " + t.label : t.label }, kv: [["S<sub>s</sub> / S<sub>r</sub>", `${f(t.Ss, 1)} / ${f(t.Sr, 1)} kPa`], ["q<sub>1/10</sub> / q<sub>1/50</sub>", `${f(t.q10, 2)} / ${f(t.q50, 2)} kPa`], ["January 2.5%", t.tJan25 + " °C"], ["Elevation", t.elev + " m"]], gov: `NBC 2020 Table C-2 values for ${t.label}. <a href="https://www.openstreetmap.org/?mlat=${t.lat}&mlon=${t.lon}#map=11/${t.lat}/${t.lon}" target="_blank" rel="noopener">Map</a>`, svg: mapSVG(t) };
  }
  let HZALL = null, HZERR = "", HZBUSY = "";
  function fetchAll(t) {
    const key = `${t.lat},${t.lon}`; if (HZBUSY === key) return; HZBUSY = key; HZERR = "";
    hazardAll(t.lat, t.lon).then(d => { HZALL = { key, d }; }).catch(e => { HZERR = e.message || String(e); }).finally(() => { HZBUSY = ""; rerun(); });
  }
  const rerun = () => { const el = $("ldSs"); if (el) el.dispatchEvent(new Event("input", { bubbles: true })); };

  // ================= drawings =================
  const SV = (w, h, body, lbl) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${lbl}" font-family="JetBrains Mono, monospace" font-size="11">${body}</svg>`;
  const T = (x, y, s, o = "") => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="var(--ink)" ${o}>${s}</text>`;
  function snowSVG(p, alpha, roof) {
    const W = 760, Hh = 380, L = [];
    const x0 = 80, x1 = 680, yb = 320, span = x1 - x0;
    const steps = p.kind === "step";
    const lowY = 230, upY = steps ? 120 : 230;
    // building outline
    if (steps) { L.push(`<path d="M${x0} ${yb}V${upY}H${x0 + 150}V${lowY}H${x1}V${yb}Z" fill="var(--member)" stroke="var(--steel)"/>`); }
    else if (roof === "gable" && alpha > 0) { const rise = Math.min(Math.tan(alpha * Math.PI / 180) * span / 2, 90); L.push(`<path d="M${x0} ${yb}V${lowY}L${(x0 + x1) / 2} ${lowY - rise}L${x1} ${lowY}V${yb}Z" fill="var(--member)" stroke="var(--steel)"/>`); }
    else L.push(`<rect x="${x0}" y="${lowY}" width="${span}" height="${yb - lowY}" fill="var(--member)" stroke="var(--steel)"/>`);
    L.push(`<path d="M20 ${yb}H740" stroke="var(--steel)" stroke-dasharray="4 3"/>`);
    // load profile
    const maxS = Math.max(p.SU, p.S0 || 0, (p.gable && p.gable.Sdn) || 0) || 1, k = 70 / maxS;
    const band = (xa, xb, ya, sa, sb, col = "var(--accent)") => `<path d="M${xa} ${ya}L${xa} ${ya - sa * k}L${xb} ${ya - sb * k}L${xb} ${ya}Z" fill="${col}" fill-opacity="0.18" stroke="${col}"/>`;
    if (steps) {
      const lx = x0 + 150, sc = (x1 - lx) / Math.max(p.xd * 2.2, 12);
      const xdP = Math.min(lx + p.xd * sc, x1);
      L.push(band(x0, lx, upY, p.SU, p.SU));
      L.push(band(lx, xdP, lowY, p.S0, p.SU), band(xdP, x1, lowY, p.SU, p.SU));
      L.push(T(lx + 6, lowY - p.S0 * k - 6, `${f(p.S0, 2)} kPa`), T(xdP - 10, lowY + 16, `x<tspan font-size="8">d</tspan> = ${f(p.xd, 2)} m`, `text-anchor="middle"`));
      L.push(`<path d="M${lx} ${lowY + 4}V${lowY + 24}M${xdP} ${lowY + 4}V${lowY + 24}" stroke="var(--muted)"/>`);
      L.push(T(x0 + 75, upY - p.SU * k - 6, `${f(p.SU, 2)} kPa`, `text-anchor="middle"`), T(lx - 6, (upY + lowY) / 2, `h = ${f(p.h, 2)} m`, `text-anchor="end"`));
    } else if (p.gable) {
      const mid = (x0 + x1) / 2, rise = Math.min(Math.tan(alpha * Math.PI / 180) * span / 2, 90);
      L.push(`<path d="M${x0} ${lowY - 110}L${mid} ${lowY - rise - 110}" stroke="var(--muted)" stroke-dasharray="3 3"/>`);
      L.push(band(mid, x1, lowY - 30, p.gable.Sdn, p.gable.Sdn, "var(--bad)"), T(mid + 8, lowY - 36 - p.gable.Sdn * k, `unbalanced ${f(p.gable.Sdn, 2)} kPa (downwind)`));
      L.push(band(x0, mid, lowY - rise - 20, p.SU, p.SU), T(x0 + 4, lowY - rise - 26 - p.SU * k, `uniform ${f(p.SU, 2)} kPa`));
      L.push(T(mid, yb + 30, "wind →", `text-anchor="middle" fill="var(--muted)"`));
    } else if (p.kind === "proj") {
      const px = (x0 + x1) / 2 - 30, pw = 60, ph = Math.min(p.h * 25, 90), sc = 25;
      L.push(`<rect x="${px}" y="${lowY - ph}" width="${pw}" height="${ph}" fill="var(--plate)" stroke="var(--steel)"/>`);
      const xd = p.xd * sc;
      L.push(band(x0, px - xd, lowY, p.SU, p.SU), band(px - xd, px, lowY, p.SU, p.S0), band(px + pw, px + pw + xd, lowY, p.S0, p.SU), band(px + pw + xd, x1, lowY, p.SU, p.SU));
      L.push(T(px - 4, lowY - p.S0 * k - 6, `${f(p.S0, 2)} kPa`, `text-anchor="end"`), T(x0 + 4, lowY - p.SU * k - 6, `${f(p.SU, 2)} kPa`));
    } else {
      L.push(band(x0, x1, lowY, p.SU, p.SU), T((x0 + x1) / 2, lowY - p.SU * k - 8, `S = ${f(p.SU, 2)} kPa (ULS, uniform)`, `text-anchor="middle"`));
    }
    L.push(T(x0, yb + 18, `${f(p.w, 1)} m × ${f(p.l, 1)} m roof`, `fill="var(--muted)"`));
    return SV(W, Hh, L.join(""), "Roof snow load profile");
  }
  function windSVG(w, H, rise, D) {
    const Wv = 760, Hv = 400, L = [], x0 = 260, x1 = 500, yb = 330, hy = Math.min(200, 200), sc = hy / Math.max(H + rise, 1);
    const yt = yb - H * sc, yr = yb - (H + rise) * sc;
    L.push(`<path d="M${x0} ${yb}V${yt}L${(x0 + x1) / 2} ${yr}L${x1} ${yt}V${yb}Z" fill="var(--member)" stroke="var(--steel)"/>`, `<path d="M40 ${yb}H720" stroke="var(--steel)" stroke-dasharray="4 3"/>`);
    const mx = Math.max(Math.abs(w.ww), Math.abs(w.lw), Math.abs(w.r2), Math.abs(w.r3)) || 1, k = 90 / mx;
    const arrowsH = (x, dir, p, lbl) => { const len = Math.abs(p) * k; let s = ""; for (let i = 0; i < 5; i++) { const y = yt + (yb - yt) * (i + 0.5) / 5; const xa = dir > 0 ? x - len : x, xb = dir > 0 ? x : x + len; s += `<path d="M${xa} ${y}H${xb}" stroke="var(--accent)" stroke-width="1.6" marker-end="url(#ah)"/>`; } return s + T(dir > 0 ? x - len - 4 : x + len + 4, yt - 8, lbl, dir > 0 ? `text-anchor="end"` : ""); };
    L.push(`<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--accent)"/></marker></defs>`);
    L.push(arrowsH(x0, 1, w.ww, `${f(w.ww, 2)} kPa`), arrowsH(x1, -1, w.lw, `${f(w.lw, 2)} kPa`));
    // roof suction arrows (upward)
    [[x0, (x0 + x1) / 2, w.r2], [(x0 + x1) / 2, x1, w.r3]].forEach(([a, b, p]) => { const len = Math.abs(p) * k * 0.7; for (let i = 0; i < 3; i++) { const x = a + (b - a) * (i + 0.5) / 3, y = yt - (yt - yr) * (1 - Math.abs(x - (x0 + x1) / 2) / ((x1 - x0) / 2)); L.push(`<path d="M${x} ${y - 4}V${y - 4 - len}" stroke="var(--bad)" stroke-width="1.6"/>`); } L.push(T((a + b) / 2, yr - Math.abs(p) * k * 0.7 - 14, `${f(p, 2)} kPa`, `text-anchor="middle"`)); });
    L.push(T(120, yb + 26, "wind →", `fill="var(--muted)"`), T((x0 + x1) / 2, yb + 26, `H = ${f(H, 1)} m, depth ${f(D, 1)} m`, `text-anchor="middle" fill="var(--muted)"`));
    if (w.low) L.push(T((x0 + x1) / 2, Hv - 10, "Load case A, zones 1, 2, 3 and 4 (interior); end zones are higher", `text-anchor="middle" fill="var(--muted)"`));
    return SV(Wv, Hv, L.join(""), "Wind pressures on the building");
  }
  function seisSVG(h, Ta, lv, ST, V) {
    const W = 760, Hh = 400, L = [];
    // spectrum, left
    const gx = 60, gy = 40, gw = 300, gh = 280, Tmax = 4, Smax = Math.max(ST(0.2), 0.05) * 1.1;
    const X = t => gx + t / Tmax * gw, Y = s => gy + gh - s / Smax * gh;
    L.push(`<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="none" stroke="var(--rule)"/>`);
    let d = ""; for (let t = 0; t <= Tmax + 1e-9; t += 0.02) d += (d ? "L" : "M") + X(t).toFixed(1) + " " + Y(ST(Math.max(t, 0.01))).toFixed(1);
    L.push(`<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2"/>`);
    [0, 1, 2, 3, 4].forEach(t => L.push(T(X(t), gy + gh + 14, String(t), `text-anchor="middle" fill="var(--muted)"`)));
    L.push(T(gx + gw / 2, gy + gh + 30, "Period T (s)", `text-anchor="middle" fill="var(--muted)"`), T(gx - 8, gy - 10, "S(T), g", `fill="var(--muted)"`));
    const sa = ST(Ta); L.push(`<circle cx="${X(Math.min(Ta, Tmax))}" cy="${Y(sa)}" r="4" fill="var(--bad)"/>`, T(X(Math.min(Ta, Tmax)) + 6, Y(sa) - 6, `T<tspan font-size="8">a</tspan> = ${f(Ta, 2)} s, S = ${f(sa, 3)}`));
    // storey forces, right
    const bx = 470, bw = 120, by = 40, bh = 300, hn = lv[lv.length - 1].h, sc = bh / hn, Fm = Math.max(...lv.map(x => x.F)) || 1;
    L.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="var(--member)" stroke="var(--steel)"/>`, `<path d="M${bx - 30} ${by + bh}H${bx + bw + 150}" stroke="var(--steel)" stroke-dasharray="4 3"/>`);
    lv.forEach(x => { const y = by + bh - x.h * sc, len = 20 + 110 * x.F / Fm; L.push(`<path d="M${bx} ${y}H${bx + bw}" stroke="var(--steel)"/>`, `<path d="M${bx - len - 4} ${y}H${bx - 4}" stroke="var(--bad)" stroke-width="2"/>`, `<path d="M${bx - 10} ${y - 4}L${bx - 4} ${y}L${bx - 10} ${y + 4}" fill="none" stroke="var(--bad)" stroke-width="2"/>`); if (lv.length <= 12) L.push(T(bx + bw + 8, y + 4, `${f(x.F, 0)} kN`)); });
    L.push(T(bx + bw / 2, by + bh + 18, `V = ${f(V, 0)} kN`, `text-anchor="middle"`));
    return SV(W, Hh, L.join(""), "Design spectrum and storey forces");
  }
  function mapSVG(t) {
    // simple locator: Canada bounding box with the town as a dot
    const W = 760, H = 400, X = lon => 40 + (lon + 141) / (141 - 52) * 680, Y = lat => 20 + (83 - lat) / (83 - 41.5) * 360;
    const L = [`<rect x="40" y="20" width="680" height="360" fill="none" stroke="var(--rule)"/>`];
    TOWNS.forEach(o => L.push(`<circle cx="${X(o.lon).toFixed(1)}" cy="${Y(o.lat).toFixed(1)}" r="1.6" fill="var(--muted)" opacity="0.5"/>`));
    L.push(`<circle cx="${X(t.lon)}" cy="${Y(t.lat)}" r="6" fill="var(--bad)"/>`, T(X(t.lon) + 9, Y(t.lat) + 4, t.label));
    L.push(T(46, 372, "NBC 2020 Table C-2 locations (dots)", `fill="var(--muted)"`));
    return SV(W, H, L.join(""), "Location map");
  }

  // ================= glue for index.html =================
  const TYPES = ["snow", "wind", "seismic", "climate"];
  function design(I) {
    const r = I.type === "snow" ? snow() : I.type === "wind" ? wind() : I.type === "seismic" ? seismic() : climateTool();
    return { I, B: null, checks: r.checks, loads: r };
  }
  function render(R) {
    const r = R.loads;
    $("badge").className = "badge ok"; $("badge").textContent = r.head.badge;
    $("gauge").className = "gauge ldg"; $("gauge").style.setProperty("--p", "0");
    $("gaugeV").innerHTML = `${r.head.v}<small>${r.head.u}</small>`;
    $("miniBadge").className = "badge ok"; $("miniBadge").textContent = r.head.badge; $("miniVal").innerHTML = `${r.head.v} ${r.head.u}`;
    $("kv").innerHTML = r.kv.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    $("gov").innerHTML = r.gov;
    const btn = r.send ? sendButtons(R.I.type, r.send) : "";
    $("bars").innerHTML = `<h2 class="sec">${R.I.type === "climate" ? "Climatic design data" : "Design loads (specified)"}</h2><table class="ldt">${r.sum.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("")}</table>${btn}<p class="note">${R.I.type === "climate" ? "Source: NBC 2020 Division B Appendix C, Table C-2 (National Research Council of Canada); seismic values from NRCan." : "Specified loads; the load combinations of Table 4.1.3.2.-A apply the load factors."}</p>`;
    let last = "";
    $("sheet").innerHTML = r.checks.map((c, i) => {
      const head = c.g !== last ? `<p class="group-h">${c.g}</p>` : ""; last = c.g;
      const warn = c.lines.some(l => typeof l === "object" && l.t === "warn");
      const lines = c.lines.map(l => typeof l === "string" ? `<li>${l}</li>` : `<li class="${l.t}">${l.s}</li>`).join("");
      return head + `<details class="check" open><summary><span class="num">${String(i + 1).padStart(2, "0")}</span><span class="ttl">${c.title}<small>${c.clause}</small></span><span class="pill ${warn ? "warn" : "ok"}">${warn ? "Review" : "Load"}</span></summary><div class="calc"><ol>${lines}</ol></div></details>`;
    }).join("");
    { const I = siteInfo(); $("tbMem").innerHTML = `<small>Site</small>${I.addr ? esc(I.addr) : (I.town || { label: "entered values" }).label}`; }
  }
  function sendButtons(type, s) {
    if (type === "snow") return `<div class="btnrow ldsend"><button type="button" data-ldsend="beam">Use in beam analysis</button><button type="button" data-ldsend="frame">Use in portal frame</button></div>`;
    if (type === "wind") return `<div class="btnrow ldsend"><button type="button" data-ldsend="frame">Use in portal frame</button></div>`;
    return "";
  }
  // write loads into the analysis tool's load rows
  function sendTo(dest) {
    const R = window.CD && window.CD.design ? window.CD.design(window.CD.read()) : null; if (!R || !R.loads || !R.loads.send) return;
    const s = R.loads.send, type = R.I.type;
    const impK = imp() ? 0.0685218 : 1; // kN/m to kip/ft when imperial
    const go = () => {
      const rows = [];
      if (type === "snow") rows.push({ t: "udl", c: "S", s: "0", w: s.w });
      else { rows.push({ t: "latw", c: "W", s: "1", w: s.ww }); rows.push({ t: "latw", c: "W", s: String(Math.min(+$("anN").value + 1, 6)), w: s.lw }); if (s.roof < 0) rows.push({ t: "udl", c: "W", s: "0", w: s.roof }); }
      const free = []; for (let i = 1; i <= 6; i++) { const t = $("anT" + i).value, c = $("anC" + i).value; if (t === "none" || c === rows[0].c) free.push(i); }
      rows.forEach((r, k) => { const i = free[k]; if (!i) return; $("anT" + i).value = r.t; $("anC" + i).value = r.c; $("anS" + i).value = r.s; $("anW" + i).value = (r.w * impK).toFixed(3); if (r.t === "latw") { $("anA" + i).value = 0; $("anB" + i).value = 0; } });
      $("anT1").dispatchEvent(new Event("input", { bubbles: true }));
    };
    // switch tool synchronously (the site's router listens for popstate), then fill the rows
    history.pushState(null, "", dest === "beam" ? "#beam" : "#frame");
    window.dispatchEvent(new PopStateEvent("popstate"));
    go(); window.scrollTo(0, 0);
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-ldsend]"); if (b) sendTo(b.dataset.ldsend); });

  // ---------- inputs: town lookup and NRCan fetch ----------
  function fillTown(t, keepLL) {
    if (!t) return;
    $("ldSs").value = t.Ss; $("ldSr").value = t.Sr; $("ldQ50").value = t.q50; $("ldQ10").value = t.q10;
    if (!keepLL) { $("ldLat").value = t.lat; $("ldLon").value = t.lon; }
  }
  // pick an address (from the suggestion list or the device location): exact coordinates, climate from the nearest town
  function pickAddress(label, lat, lon) {
    $("ldTown").value = label; $("ldLat").value = (+lat).toFixed(5); $("ldLon").value = (+lon).toFixed(5);
    fillTown(nearestTown(+lat, +lon).t, true); getHazard(); rerun();
  }
  let fetchSeq = 0;
  function getHazard() {
    const lat = num("ldLat"), lon = num("ldLon"), msg = $("ldHzMsg");
    if (!isFinite(lat) || !isFinite(lon)) { msg.textContent = "Enter latitude and longitude first."; return; }
    const s = val("ldSite"); if (s === "F") { msg.textContent = "Site designation XF needs a site-specific evaluation (4.1.8.4.(4)); enter the values by hand."; return; }
    const siteArg = s === "V" ? num("ldVs") : s;
    const my = ++fetchSeq; msg.textContent = "Getting NRCan 2020 values…";
    hazard(lat, lon, siteArg).then(h => {
      if (my !== fetchSeq) return;
      [["ldSa02", "sa0p2"], ["ldSa05", "sa0p5"], ["ldSa10", "sa1p0"], ["ldSa20", "sa2p0"], ["ldSa50", "sa5p0"], ["ldSa100", "sa10p0"], ["ldPGA", "pga"]].forEach(([id, k]) => { $(id).value = h[k]; });
      const t = townAt(lat, lon);
      msg.innerHTML = h.grid ? `NRCan 2020 values at ${f(lat, 4)}, ${f(lon, 4)}, site class ${s}, interpolated from a 0.2° grid of NRCan values (typically within 1% of NRCan, up to about 6% near shorelines, in tests). Confirm with the <a href="${NRC_TOOL}" target="_blank" rel="noopener">NRCan seismic hazard tool</a> for the final design.`
        : h.nearestTown ? `No grid values here; using the built-in values of ${h.nearestTown}, about ${h.km} km away, site class ${s}. Get the exact values from the <a href="${NRC_TOOL}" target="_blank" rel="noopener">NRCan seismic hazard tool</a>.`
        : h.builtIn ? `NRCan 2020 values for ${t ? t.label : "this town"}, site class ${s}, at the town's approximate coordinates. For your exact site use the <a href="${NRC_TOOL}" target="_blank" rel="noopener">NRCan seismic hazard tool</a>.` : `NRCan 2020 values for ${f(lat, 3)}, ${f(lon, 3)}, site ${s === "V" ? "X" + f(siteArg, 0) : "class " + s}.`;
      rerun();
    }).catch(() => { if (my === fetchSeq) msg.innerHTML = `Built-in values cover the NBC towns with site classes A to E. For other coordinates or a measured V<sub>s30</sub>, get S<sub>a</sub>(T) from the <a href="${NRC_TOOL}" target="_blank" rel="noopener">NRCan 2020 seismic hazard tool</a> and type them in below.`; });
  }
  // ---------- location search: NBC towns first, then addresses and places from the Government of Canada geolocator ----------
  const GEO = "https://www.geolocator.api.geo.ca/?lang=en&q=";
  const norm = x => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function initSuggest() {
    const inp = $("ldTown"), box = $("ldSug"); let items = [], act = -1, seq = 0, timer = 0;
    const show = () => {
      box.innerHTML = items.map((it, k) => `<li role="option" id="ldSug${k}" data-k="${k}"${k === act ? ' class="on" aria-selected="true"' : ""}><span>${esc(it.label)}</span><small>${it.kind === "town" ? "NBC Table C-2 location" : esc(String(it.cat || "Address or place").replace(/([a-z])([A-Z])/g, "$1 $2"))}</small></li>`).join("");
      box.hidden = !items.length; inp.setAttribute("aria-expanded", String(!!items.length));
      if (act >= 0) inp.setAttribute("aria-activedescendant", "ldSug" + act); else inp.removeAttribute("aria-activedescendant");
    };
    const close = () => { items = []; act = -1; show(); };
    const choose = it => {
      close();
      if (it.kind === "town") { inp.value = it.t.label; fillTown(it.t); getHazard(); rerun(); }
      else pickAddress(it.label, it.lat, it.lon);
    };
    const towns = q => { const n = norm(q); return TOWNS.filter(t => norm(t.name).startsWith(n)).concat(TOWNS.filter(t => !norm(t.name).startsWith(n) && norm(t.label).includes(n))).slice(0, 4).map(t => ({ kind: "town", t, label: t.label })); };
    inp.addEventListener("input", () => {
      const q = inp.value.trim(); clearTimeout(timer); act = -1;
      if (q.length < 2) { close(); return; }
      items = towns(q); show();
      if (q.length < 3) return;
      const my = ++seq;
      timer = setTimeout(() => {
        fetch(GEO + encodeURIComponent(q)).then(r => r.json()).then(list => {
          if (my !== seq || document.activeElement !== inp) return;
          const seen = new Set(items.map(i => norm(i.label))), extra = [];
          (Array.isArray(list) ? list : []).forEach(x => {
            if (!isFinite(x.lat) || !isFinite(x.lng) || extra.length >= 6) return;
            const prov = (x.province || "").split(" / ")[0];
            let label = String(x.name || "").trim(); if (!label) return;
            if (prov && prov !== "None" && !label.includes(prov)) label += ", " + prov;
            const k = norm(label); if (seen.has(k)) return; seen.add(k);
            extra.push({ kind: "addr", label, lat: +x.lat, lon: +x.lng, cat: x.category });
          });
          items = towns(q).concat(extra); show();
        }).catch(() => {});
      }, 300);
    });
    inp.addEventListener("keydown", e => {
      if (box.hidden) return;
      if (e.key === "ArrowDown") { act = Math.min(items.length - 1, act + 1); show(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { act = Math.max(0, act - 1); show(); e.preventDefault(); }
      else if (e.key === "Enter") { if (items[Math.max(act, 0)]) { choose(items[Math.max(act, 0)]); e.preventDefault(); } }
      else if (e.key === "Escape") close();
    });
    box.addEventListener("mousedown", e => e.preventDefault()); // keep focus on the input
    box.addEventListener("click", e => { const li = e.target.closest("li[data-k]"); if (li) choose(items[+li.dataset.k]); });
    inp.addEventListener("blur", () => setTimeout(close, 150));
  }
  function init() {
    const dl = $("ldTowns"); if (!dl) return;
    initSuggest();
    const sel = $("eqSys");
    sel.innerHTML = SFRS.map(([g, list]) => `<optgroup label="${g}">${list.map(r => `<option value="${SFRS_FLAT.findIndex(x => x[0] === g && x[1] === r[0])}">${r[0]} (R<sub>d</sub> ${r[1]}, R<sub>o</sub> ${r[2]})</option>`.replace(/<\/?sub>/g, "")).join("")}</optgroup>`).join("");
    sel.value = "1";
    if (!$("ldSs").value) fillTown(climate($("ldTown").value));
    $("ldTown").addEventListener("change", () => { const t = climate(val("ldTown")); if (t) { fillTown(t); getHazard(); rerun(); } });
    $("ldGet").addEventListener("click", getHazard);
    $("ldSite").addEventListener("change", getHazard);
    $("ldHere").addEventListener("click", () => {
      if (!navigator.geolocation) { $("ldHzMsg").textContent = "This browser cannot share its location."; return; }
      navigator.geolocation.getCurrentPosition(p => {
        const la = p.coords.latitude, lo = p.coords.longitude;
        pickAddress(`My location (${la.toFixed(4)}, ${lo.toFixed(4)})`, la, lo);
      }, () => { $("ldHzMsg").textContent = "Location permission was refused."; });
    });
    if (!isFinite(num("ldSa02"))) setTimeout(getHazard, 0);
  }
  // simple 3D massing for the load tools (mm, y up): [x0, x1, y0, y1, z0, z1, colour, label]
  function model(R) {
    const t = R.I.type, M = 1000, B = [];
    const bldg = (L, Wd, H, lbl) => B.push([0, L * M, 0, H * M, 0, Wd * M, "#c9d2da", lbl]);
    if (t === "snow") {
      const w = num("snW"), l = num("snL"), h = Math.max(num("snHt") || 6, 2), S = R.loads.prof || {};
      bldg(l, w, h, "Building");
      const d = Math.max(150, (S.SU || 1) / Math.max(S.gam || 3, 1) * M);
      B.push([0, l * M, h * M, h * M + d, 0, w * M, "#e0f2fe", `Snow, ${f(S.SU, 2)} kPa`]);
      if (S.kind === "step") { const uh = h + S.h; B.push([0, l * M, 0, uh * M, -num("snUW") * M - (S.a || 0) * M, -(S.a || 0) * M, "#7d8a96", "Higher roof"]); B.push([0, l * M, h * M, h * M + S.S0 / S.gam * M, 0, Math.min(S.xd, w) * M, "#bae6fd", `Drift, peak ${f(S.S0, 2)} kPa`]); }
    } else if (t === "wind") {
      bldg(num("wdL"), num("wdW"), num("wdH"), "Building");
    } else if (t === "seismic") {
      const N = Math.max(1, Math.round(num("eqN") || 1)), h1 = num("eqH1"), ht = num("eqHt") || h1, Lb = 30, Wb = 20;
      for (let i = 0; i < N; i++) { const y0 = i === 0 ? 0 : h1 + (i - 1) * ht, y1 = h1 + i * ht; B.push([0, Lb * M, y0 * M, y1 * M - 250, 0, Wb * M, "#c9d2da", `Storey ${i + 1}`]); B.push([0, Lb * M, y1 * M - 250, y1 * M, 0, Wb * M, "#7d8a96", `Level ${i + 1}`]); }
    }
    return B;
  }
  const NBCL = { types: TYPES, design, render, init, getHazard, model };
  window.NBCL = NBCL;
  if ($("ldTowns")) init(); else document.addEventListener("DOMContentLoaded", init);
})();

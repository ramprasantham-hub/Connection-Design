# RSTRUCT Design Tools

Browser-based structural design and analysis tools for Canadian practice: steel connections to CSA S16-19 and the CISC Handbook, base plates and slabs on grade, and beam and portal frame analysis with NBCC 2020 load combinations. The home page groups the tools by category; each tool has its own link (for example `#shear`, `#beam`, `#frame`). Every check is shown step by step with its clause reference, and a scaled elevation draws both the supporting and supported members.

> **Disclaimer:** This is a prototype for checking, not design sign-off. Results are not verified and must be reviewed and sealed by a licensed professional engineer. Confirm every clause, section property, table value and resistance factor against the current CSA S16 and CISC Handbook before use.

## Connections

| Connection | Load | Supports |
|---|---|---|
| Shear tab (1–3 bolt lines, or welded to the beam web) | Shear | W column flange, W column web, HSS column, W girder (auto cope); W or through-bolted rectangular HSS beams |
| Clip angles, single or double (bolted or welded on each leg, 1–2 bolt lines in the beam leg) | Shear | W column flange, W column web, HSS column (welded), W girder |
| Seated connection: unstiffened angle seat (welded or bolted) or stiffened plate seat, per the CISC Handbook seated connection procedures (beam web yielding and crippling, angle bending, seat welds, Picard–Beaulieu tee weld, bolts in shear plus tension) | Shear | W column flange, W column web |
| Shear end plate (flexible end plate welded to the beam web; Handbook limits t 6–10 mm, g 100–150 mm; clipped plate option) | Shear | W column flange, W column web, W girder |
| Hanger: tension tee with prying (Kulak, Fisher and Struik equations as in the CISC Handbook), bolt force with prying, stem yielding and stem welds | Tension | Rigid flange above |
| Bolted flange plate | Moment + shear | W column flange, HSS column (wall checks per AISC K1 / CIDECT guidance) |
| Extended end plate (4E) | Moment + shear | W column flange, HSS column wall (blind or through-bolts; wall checks per CIDECT DG9, guidance) |
| Beam and column splices | Moment + shear (+ axial for columns) | Bolted flange and web plates, milled-end bearing |
| Base plate | Axial + shear + moment | W column on concrete pier, 4 anchor rods; moment by rectangular stress block (AISC DG1 method, guidance) |
| HSS to HSS | Shear (+ moment when welded to a column) | HSS beam to HSS column or HSS girder: welded all round, welded shear tab with through-bolted beam, or end plate with through-bolts; HSS wall checks per AISC 360 Ch. K / CIDECT (guidance) |
| Slab on grade | Column / post load | Plain slab: Westergaard/Ioannides interior, edge and corner stress vs MOR/SF, deflection, punching (ACI 318 plain concrete) and bearing (A23.3 10.8). Reinforced slab: Meyerhof/TR34 yield-line capacity with A23.3 mat moments, A23.3 13.3.4 punching, minimum steel and ductility checks; guidance |
| Brace gusset (slotted HSS) | Axial | Gusset at W beam to W column flange or HSS column wall (uniform force method; HSS wall per AISC K1, guidance) |

## Member design

| Tool | Covers |
|---|---|
| Beam-column design | Pick a shape family (W, WWF, HP, M, S, C, MC, WT, single angle, double angle, square, rectangular and round HSS, pipe), then a size from the CISC Handbook dimension tables. Properties are computed from the dimensions (fillets, flange slopes and HSS corners included). S16-19 checks: class (Tables 1 and 2), compression with flexural, torsional and flexural-torsional buckling (Cl. 13.3, effective area for class 4), tension (Cl. 13.2), moment with lateral-torsional buckling (Cl. 13.5, 13.6, Wagner coefficient for tees and double angles), shear (Cl. 13.4.1.1), and axial plus bending (Cl. 13.8.2, 13.8.3, 13.9). Single angles loaded through one leg use the AISC 360 E5 equivalent slenderness (guidance). Auto-size picks the lightest size in the family. The Custom family is a section builder: welded I (equal or unequal flanges), welded box, welded tee, built-up channel, solid rectangle, round bar or round tube from plate dimensions, with live section properties (A, I, S, Z, r, J, C_w, shear centre, Wagner β_x). Custom sections can be saved (browser storage, and inside saved designs) and used in beam and portal frame analysis. |

## Analysis

| Tool | Covers |
|---|---|
| Beam analysis | Simply supported, cantilever and continuous beams (pinned, roller, fixed or free ends); point, full and partial uniform, linear and moment loads by case (D, L, S, W); NBCC 2020 combinations with pattern live load; shear, moment and deflection diagrams; reactions; any Handbook shape family (W, WWF, HP, M, S, C, MC, WT, L, 2L, HSS, pipe) checked with the full member design tool checks (class, compression, tension, bending with lateral-torsional buckling, shear, Cl. 13.8 and 13.9 interaction) for the governing combination, plus deflection |
| Portal frame analysis | 1–5 bays, pinned or fixed bases, gravity loads on beams, lateral point and uniform loads on columns (checked both directions); notional loads and U₂ amplification (S16 Cl. 8.4); moment, shear, axial and deflected-shape diagrams; beam and column shapes from any Handbook family, checked with the full member design tool checks (Cl. 13.8, 13.9) for each combination, and wind drift |

## Design loads (NBCC 2020)

| Tool | Covers |
|---|---|
| Climatic data | NBC 2020 Appendix C Table C-2 for all 680 listed towns (design temperatures, degree-days, rain, ground snow S_s and rain S_r, wind q10 and q50) plus the NRCan 2020 seismic hazard (S_a(T), PGA) for site classes A to E at each town |
| Snow load | NBC 4.1.6: importance, C_b (large roofs), wind exposure C_w, slope C_s (slippery or not), gable unbalanced load, drift at a step to a higher roof and behind projections (Cases I to III), partial loading; line load on a member, sent to beam or portal frame analysis |
| Wind load | NBC 4.1.7: exposure C_e (open, rough, intermediate), topography C_t (hills, escarpments), internal pressure categories 1 to 3, low-building C_gC_p zones (Fig. 4.1.7.6) or the general static method (Cl. 4.1.7.5), cladding pressures by tributary area, dynamic-sensitivity check; column line loads sent to the portal frame |
| Seismic load | NBC 4.1.8: S(T) design spectrum from NRCan 2020 values (built in for every Table C-2 town, or typed in from the NRCan tool), Seismic Category, Table 4.1.8.9 SFRS (R_d, R_o, height limits) for steel, concrete, timber, masonry and cold-formed steel, T_a formulas, M_v, base shear limits, F_t and storey force distribution |

Snow and wind are our own implementation of NBC 2020 Part 4; nothing is copied from third-party calculators. The Location box searches NBC towns and, through the Government of Canada geolocator, street addresses and postal codes. For an address, snow and wind values come from the nearest Table C-2 town (named in the calculation), and the seismic values are interpolated from a 0.2° grid of NRCan 2020 values in `hz/` (2° tiles, loaded on demand; typically within 1% of NRCan, up to about 6% near shorelines, in tests). To confirm the final values, use the [NRCan 2020 seismic hazard tool](https://earthquakescanada.nrcan.gc.ca/hazard-alea/interpolat/nbc2020-cnb2020-en.php). Data files: `nbc-climate.js`, `nbc-seismic.js`; logic: `loads.js`.

## Glossary

Terms in the inputs, results and calculation sheet have a dotted underline: tap or hover to see a plain-language explanation with its S16-19 clause. The full searchable glossary (across connections, base plates, slab on grade, member design, analysis and design loads) is at `#glossary`, linked from the home page and from every tool. Entries are in `glossary-terms.js`; the behaviour is in `glossary.js` and `glossary.css`. Underlining can be switched off on the glossary page.

Every design can be printed as a calculation report (Print report button, or Save as PDF). Planned: moment base plates on HSS columns, concrete breakout, weak-axis end plates.

Units: switch between metric (SI) and imperial at the top of the page. Calculations always run in SI because CSA S16 is written in SI; imperial mode converts inputs, results and drawing dimensions.

## Running

It is a single static page with no build step. The 3D view loads Three.js r128 from a CDN. Open `index.html` in a browser, or serve the folder with GitHub Pages.

# CISC Connection Designer

A browser-based steel connection design tool following CSA S16-19 (limit states design) and the CISC Handbook of Steel Construction. Every check is shown step by step with its clause reference, and a scaled elevation draws both the supporting and supported members.

> **Disclaimer:** This is a prototype for checking, not design sign-off. Results are not verified and must be reviewed and sealed by a licensed professional engineer. Confirm every clause, section property, table value and resistance factor against the current CSA S16 and CISC Handbook before use.

## Connections

| Connection | Load | Supports |
|---|---|---|
| Shear tab | Shear | W column flange, W column web, HSS column, W girder (auto cope); W or through-bolted rectangular HSS beams |
| Double angle | Shear | W column flange, W column web, HSS column (welded), W girder |
| Bolted flange plate | Moment + shear | W column flange, HSS column (wall checks per AISC K1 / CIDECT guidance) |
| Extended end plate (4E) | Moment + shear | W column flange |
| Beam and column splices | Moment + shear (+ axial for columns) | Bolted flange and web plates, milled-end bearing |
| Base plate | Axial + shear + moment | W column on concrete pier, 4 anchor rods; moment by rectangular stress block (AISC DG1 method, guidance) |
| Brace gusset (slotted HSS) | Axial | Gusset at W beam to W column flange (uniform force method) |

Planned: printable reports, end plates and brace gussets on HSS columns.

Units: switch between metric (SI) and imperial at the top of the page. Calculations always run in SI because CSA S16 is written in SI; imperial mode converts inputs, results and drawing dimensions.

## Running

It is a single static page with no build step. The 3D view loads Three.js r128 from a CDN. Open `index.html` in a browser, or serve the folder with GitHub Pages.

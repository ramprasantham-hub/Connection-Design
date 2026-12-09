# CISC Connection Designer

A browser-based steel connection design tool following CSA S16-19 (limit states design) and the CISC Handbook of Steel Construction. Every check is shown step by step with its clause reference, and a scaled elevation draws both the supporting and supported members.

> **Disclaimer:** This is a prototype for checking, not design sign-off. Results are not verified and must be reviewed and sealed by a licensed professional engineer. Confirm every clause, section property, table value and resistance factor against the current CSA S16 and CISC Handbook before use.

## Connections

| Connection | Load | Supports |
|---|---|---|
| Shear tab | Shear | W column flange, W column web, HSS column, W girder (auto cope) |
| Double angle | Shear | W column flange, W column web, HSS column (welded), W girder |
| Bolted flange plate | Moment + shear | W column flange |
| Extended end plate (4E) | Moment + shear | W column flange |
| Brace gusset (slotted HSS) | Axial | Gusset at W beam to W column flange (uniform force method) |

Planned: HSS members, beam and column splices, base plates, printable reports and imperial units.

## Running

It is a single static page with no build step. Open `index.html` in a browser, or serve the folder with GitHub Pages.

# Third-party 3D props

The following GLB models were downloaded from Sketchfab and are redistributed
under **Creative Commons Attribution (CC BY)**. Full machine-readable metadata
lives beside each file in `*.attribution.json`.

| File | Title | Author | License | Source |
| --- | --- | --- | --- | --- |
| `samurai_armor.glb` | Samurai Armor | Hurricane | CC Attribution | https://sketchfab.com/3d-models/none-7466f23c306a4b65920bfe8164e0e7c5 |
| `stone_lantern.glb` | Hakone Gardens Stone Lantern | lord.xiphos | CC Attribution | https://sketchfab.com/3d-models/none-2c94940fb10a4b3899f19eb0f07b79db |
| `torii_gate.glb` | Japanese Torii Gate | Sahir Virmani | CC Attribution | https://sketchfab.com/3d-models/none-2027a248de1b4b70985ff97e708fb50d |

In-game placement:
- `torii_gate.glb` — vermilion gate spanning the hill path at `z = 64`.
- `stone_lantern.glb` — two carved stone lanterns along the main street.
- `samurai_armor.glb` — display armour on a plinth just inside the Black Gate.

Each model is normalised to a target height and grounded at its pivot in
`src/models.js`; all other geometry, textures, audio and code in this project
are procedurally generated at runtime.

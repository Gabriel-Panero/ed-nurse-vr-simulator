# Undressed body for the patient (offline build)

Roberto's Rocketbox avatar has his clothes built into the mesh, so the undressed body is built
separately from the **MakeHuman** base mesh, targets, skeleton and weights (all CC0), fitted to his
skeleton and packed next to the avatar (`assets/patients/Male_Adult_03/bare/`). The app shows it when
the nurse asks him to undress; his own head (with its expressions) stays on top.

```bash
git clone --depth 1 https://github.com/makehumancommunity/makehuman tools/bare-body/makehuman   # CC0 assets
python3 -m http.server 8080            # from the repository root
python3 tools/bare-body/export_avatar.py   # skeleton + meshes of the loaded patient -> work/rb.json
python3 tools/bare-body/mh_shape.py        # male, 58 years, average muscle, a little heavy
python3 tools/bare-body/fit.py             # fit to the skeleton, Rocketbox weights, neck joined into the head
python3 tools/bare-body/tex.py             # procedural skin textures (tone matched), briefs, areolae, pores
python3 tools/bare-body/pack.py            # writes bare.bin / bare.json / textures into assets/
```
Needs Python 3 with numpy and Pillow; `export_avatar.py` also needs Playwright and Chrome.

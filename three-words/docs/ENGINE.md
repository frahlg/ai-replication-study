# Motorn: så bygger du en scen

Allt ligger i `app/`. Vanliga ES-moduler, three r184 i `app/vendor/three`, inget byggsteg. Skriv kompakt, läsbar kod.
Kommentarer på svenska, få och nyttiga. Läs `app/js/engine/*.js` och `app/js/lib/*.js` innan du börjar: det är kort kod.

## Kontraktet

```js
import * as THREE from 'three';
import { POST } from '../engine/core.js';
import { clamp, ramp, ramp5, bump, lerp, smooth, outExpo, rng } from '../engine/math.js';
import { rail, aim } from '../engine/rig.js';

export default class {
  constructor(ctx, mod) { this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.05, 2000); this.post = { ...POST }; }
  async load() { /* bygg geometri, texturer, läs data: await this.ctx.json('year') */ }
  update(t, w, f) { /* sätt allt som ska synas vid tiden t */ }
  // valfritt: render(rt, w, f) om scenen behöver egna pass (spegling m.m.). Rita sist till rt.
  dispose() {}
  static explore = { bad: { at: 'c', title: { sv: '…', en: '…' }, hint: { sv: '…', en: '…' }, controls: [{ key: 'temp', type: 'range', min: 5, max: 90, step: 1, value: 40, unit: '°C', label: { sv: 'Badvattnet', en: 'Bath water' } }] } };
}
```

**`update(t, w, f)` är en ren funktion.** Samma t och w ger samma bild, i vilken ordning som helst. Filmen ritas i
bitar, spolas baklänges och pausas. Därför: inget `Math.random()`, ingen klocka, inget "förra bildrutan".
Slump: `rng(frö)` eller hash i shader. Partiklar: läget räknas ur t med sluten formel, eller förberäknas i `load()`.

* `t` är scenens egen tid i sekunder, 0 vid scenens början. Den kan gå från −2 till `f.len` + 2 (övergångar) och ska se rimlig ut där.
* `w` är världens tid. Den fortsätter när filmen står stilla. Vågor, ånga, dallring och blinkande markörer använder `w`. Handling och kamera använder `t`.
* `f.id` säger vilken scen modulen ska spela (en modul kan spela flera). `f.len` längd.
* `f.seg.a.t0`, `f.seg.a.t1` … när varje replik börjar och slutar. `f.ev.bang` … händelser som bild och ljud ska träffa **exakt**.
  Räkna alltid från `f.seg` och `f.ev`, aldrig med hårdkodade sekunder: pauserna kan ändras.
* `f.film` true när filmen renderas. `f.jit` 0..1 delbild, använd som extra slumpfrö i brusiga strålgångar så att bruset medelvärdesbildas.
* `f.explore` true när publiken utforskar scenen. Då står `t` stilla, `w` går, `f.orbit` = `{yaw, pitch, dolly}` från musen (skicka till `aim(..., {orbit: f.orbit})`) och reglagen ligger i `ctx.user[key]`. Använd reglagen bara när `f.explore` är true.
* `f.rewind` true när scenen spolas baklänges. Göm all text då.

`ctx`: `r` (renderaren), `core` (`core.w`, `core.h`, `core.aspect`), `overlay`, `q` (kvalitet: `particles` 0.35–1, `shadow`, `tex`, `mirror`, `fft`, `ocean`),
`lang`, `tr({sv, en})`, `num(tal, decimaler)` (svenska: 1 006,5 och riktigt minustecken), `json('namn')`, `shared('nyckel', fabrik)`, `user`, `pointer` `{x, y 0..1, on, down}`.

Sätt `this.camera.aspect = this.ctx.core.aspect` i varje update (gör `aim` efteråt, den uppdaterar projektionen). `aim` öppnar bildvinkeln på smala skärmar.

## Ljus och bild

Allt är linjär HDR. Rita ljusstyrkor som de är: en lampa kan vara 8, en himmel 0.3. Ingen `toneMapping`, inget `colorspace_fragment`: sista passet sköter exponering, AgX och sRGB.
`this.post` styr sista passet per bildruta: `exposure, bloom, knee, radius, contrast, saturation, lift, gamma, gain, vignette, grain, ca, dof, focus, dofMax, fade, fadeColor, paint, paintInk`.
Skärpedjup: `dof` är bländaren (0 av, 0.5–40 beroende på skala), `focus` avståndet i meter till det som ska vara skarpt.
AgX dämpar färg i högdagrar. Vill du ha riktigt vitt: ljusstyrka över cirka 6. Vill du ha mättad färg: håll den under 1.

Vanliga material (`MeshPhysicalMaterial`, `MeshStandardMaterial`) fungerar. Ge dem en reflektionskarta: `studioEnv(ctx, 'nyckel', {boxes, bg})` i `lib/studio.js`.
Egna shaders: `new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, … })` med `out vec4 o;`. Delade bitar i `engine/glsl.js`: `COMMON, HASH, NOISE, BLACKBODY`.
Många lika saker: `InstancedMesh` eller `InstancedBufferGeometry`, läge i vertexshadern. Helskärmspass: `Pass` och `hdrTarget` i `core.js`.
Hav: `OceanSim`, `OceanSurface`, `Mirror` i `lib/ocean.js`, exempel på hela kedjan i `app/js/lab/engine.js`. Himmel: `lib/sky.js`. Text på saker: `drawTexture` i `lib/studio.js`.

## Text i bild

`ctx.overlay.put('unik nyckel', { text | html, cls, x, y, a, ax, ay, words:{t, step, dur}, scale, blur, w, style })` i varje update där texten ska synas. Det som inte läggs ut göms.
`x, y` är 0..1 av bilden, `ax/ay` förankring (`'0%'` vänster kant, `'-100%'` höger kant). `a` är opaciteten.
Klasser: `title` (EB Garamond, störst), `head`, `quote`, `sub` (kursiv); `num`, `num m`, `num s`, `lab`, `cap`, `src` (Barlow). Färger: `warm`, `cold`, `yellow`, `ink` (mörk text på ljus botten), `dim`. Flera rader: `wrap` och `w`. Enhet efter tal: `<span class="unit">GWh</span>`.
Peka på saker i 3D: `overlay.project(punkt, camera)` ger `{x, y, z, vis}`.
Nycklar ska börja med scenens id: `bad.kg`.
**Fria ytor:** de nedersta 15 % är undertexter. Övre högra hörnet (14 × 9 %) är knappar. Lägg ingen text där.
Text i bild upprepar aldrig repliken ord för ord. Få ord, stora tal. Den ska hinna läsas: minst 2 s. Allt på både svenska och engelska via `ctx.tr`.
Inga tankstreck i texten, inga versaler med spärrning, inga prickar mellan ord, inga utropstecken.

## Titta på det du gör

```
node tools/shot.mjs --page lab.html --solo js/scenes/bad.js --as bad --t 2,8,14.5,20,26,37 --cols 3 --size 960x540 --out work/bad/a.jpg
```
Tiderna är scenens egna. `--size 1920x1080 --t 14.5` för en enda skarp bild. `--n 8` filmkvalitet. `--q ultra|high|med|low`. `--lang en`. `--size 430x860` mobil.
`--explore --set '{"temp":80}'` utforskarläget. `--nocc` utan undertexter. Kommandot skriver ut tid per bild och alla fel från sidan.
Kör bara ett sådant kommando åt gången. Flera samtidigt kan låsa grafikkortet.

## Gränser

* Högst cirka 10 ms per bild i 1280 × 720, kvalitet `high`, mätt av `shot.mjs` (från andra bilden: den första bygger shaders). `ultra` får kosta fyra gånger så mycket. `low` ska gå på en telefon.
* `load()` högst cirka 3 s. Inga nya nätverksanrop, inga externa filer, inga nedladdningar.
* Högst cirka 300 MB grafikminne per scen. Frigör i `dispose()`.


## Ljud i utforskaren: `ctx.snd`

I filmen är ljudet färdigblandat och `ctx.snd` är tyst. När publiken utforskar en scen (`f.explore`) får scenen spela på egna ljud. Anropen gör ingenting i film, verktygsläge och labb, så de kan stå kvar överallt.

* `ctx.snd.play('bang', { gain, rate, pan, at })`: ett ljud ur `app/audio/fx/`: bang, lantern, bulb, bottle, sign, crack, paper, nail, stone_row, freeze, spotlight, applause, focus, enter, batteries, batteries_off, fill, cube, glass_plane, probe, pencil, exhaust. Den öppna kopian saknar filerna, och där är `play` och `train` tysta.
* `ctx.snd.bell(hz, { gain, pan, sec, at })`: en liten klocka. Skalan i filmen är G-dur, pentatoniskt: 392 · 2^(n/12) med n i 0, 2, 4, 7, 9, 12 …
* `ctx.snd.train('bang', hz, gain)`: samma ljud hz gånger i sekunden. Anropa varje bildruta medan det ska låta. Vid 100 Hz har smällarna blivit en ton.
* `ctx.snd.string(hz, off, gain)`: en knäppt sträng, `off` halvtoner falsk. 0 är rent.
* `ctx.snd.sure(gain)`: den säkra tonen.

Spela på en händelse (ett klick, ett reglage som passerar ett steg), aldrig på varje bildruta (utom `train`). Minns senaste värdet själv: `if (n !== this.n0) { this.n0 = n; ctx.snd.bell(...) }`.

## Laddningen

Webbläsaren bygger grafikkod (shaders) en i taget, första gången den ritas. Därför skickar spelaren en färdig lista med all kod till
grafikkortet så fort sidan öppnas (`app/js/engine/forvarm.js`), och allt byggs samtidigt medan vattnet rör sig. Listan görs om med
`node tools/shaders.mjs` (två filer i `app/data/`, `shaders-high.json` och `shaders-low.json`) när någon scens shaders har ändrats.
En gammal lista gör ingen skada, den hjälper bara mindre. Safari bygger ändå en i taget och hoppar över listan.

## MSAA-målen
three r184 kastar MSAA-buffertens färg efter varje `r.render` till samma mål. En scen med egna pass måste därför rita allt som ska till `rt` i ett enda anrop.

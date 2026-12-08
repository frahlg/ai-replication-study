# LinkedIn Post Drafts — Version 3.0 Empirical Audit & Foundation-Model Discovery (Dec 2026)

Both versions below use strictly verified numbers cross-checked by `v3/scripts/verify_paper_numbers.py` against `v3/results/`.

---

## Version A: English (Main Viral Technical Post)

One year ago, a 45-minute Claude Opus 4.5 replication of my 5-year PhD ship fuel study went viral here on LinkedIn. Its headline claim: *simple quadratic regression beats modern GBDTs and deep learning.*

This week, we ran **Gemini 4 Neon + Google Colab Tesla T4 GPUs** to audit that viral AI study from first principles—trace back to the raw 2014 M/S *Birka Stockholm* ship logs, challenge every claim, and test 2026 **foundation models** on the real data.

Here is what we actually found (and why unverified AI science is dangerous):

**1. We recovered the "missing" 2014 data bit-for-bit.**
Claude claimed the original telemetry wasn't available and built a quadratic synthetic simulator. We pulled the primary MATLAB & Excel archives from our 2015–2018 GitHub repos—matching all **`30,622`** 15-min rows down to **`8.88e-16` m³/h**.

**2. The "Polynomial Mirage" & Phantom Tables.**
Once evaluated on real ship sensors instead of Claude's quadratic generator, the leaderboard completely inverted: LightGBM and Extra Trees cut MSE by **42.8%** vs. `Poly(2)`. Worse, executing Claude's own Revision 2.0 scripts proved **4 of 6 means in Table III fall outside actual 10-seed `[min, max]` ranges** (stds inflated up to `12.8×`), and noise sensitivity was **22× larger** than Table IV claimed. (Our 2018 PhD paper wasn't spotless either—our audit caught a swapped `r2_score` bug and an AE2 vs. AE3 typo on p. 4!)

**3. 2026 Foundation Models realize a decade-old PhD dream.**
Back during my PhD many years ago, I already had the vision of using deep learning to build a holistic ship energy model (even leaving an early `torch_nn.ipynb` in the 2018 repo). Testing 2026 models on real M/S *Birka Stockholm* telemetry delivers:
- **`TabICLv2` (zero tuning):** New SOTA **`R² = 0.99905`** on 16 engine sensors, and **4.3×–5.0× lower error than trees with just 3 days of cold-start ship data**.
- **`Chronos-2` (zero shot):** **`R² = 0.980`** 24-hour whole-ship fuel forecasts (`3.84%` daily bunker error) with **exact `80.0%` uncertainty calibration** (vs. `60.2%` overconfident LightGBM).
- **PI-NAM Virtual Flow Meters:** Disaggregates 2 shared booster lines into 8 per-engine meters (`R² = 0.9980`), independently recovering **`218.9 g/kWh` SFOC** without ever seeing electrical load during training.

**4. Real-world impact via 319-day counterfactual back-simulation (no toy theory):**
- **79.0 tonnes/year HFO saved** (`2.14%`), avoiding **246.0 tonnes CO₂/year**
- **EUR 60,678/year** in combined bunker + 2026 EU ETS savings, while cutting AE starts by **64%** (`2,881 → 1,037`)
- **30-minute causal anomaly detection** pinpointing an undocumented Oct 3–18, 2014 AE3 HFO switch at **`2014-10-03 00:30:00`** (`51.5 m³` unattributed flow).

Every number is locked to SHA-256 checksums, Colab execution logs, and automated tests. Read the full audit paper & code in the repo!

#MarineEngineering #MaritimeAI #FoundationModels #DataScience #ReproducibleScience #Decarbonization #Shipping #Gemini4Neon #TabICL #Chronos2

---

## Version B: Swedish / Svenska

För ungefär ett år sedan blev min post ganska viral här på LinkedIn när vi lät Claude Opus 4.5 replikera fem års forskning från min doktorandtid på fartyget M/S *Birka Stockholm* på ~45 minuter. Slutsatsen då: *"enkel andragrads-polynomial regression slår moderna trädmodeller och neurala nätverk."*

Nu, ett år senare, har vi gjort om hela studien från grunden med **Gemini 4 Neon** och **Google Colab (Tesla T4)** — gått ända ner i grundkällorna från 2014, granskat både min gamla ECOS 2018-artikel och Claudes AI-studie i sömmarna, och byggt en modern **foundation-model energimodell** med konkret praktisk fartygsnytta.

Resultaten visar tydligt skillnaden mellan övertygande AI-text och verifierad forskning:

1️⃣ **Vi återskapade originaldatan bit-för-bit (`30,622` rader, `8.88e-16` precision)**
Claude antog att originaldatan saknades och byggde en syntetisk simulator baserad på andragradstermer — vilket skapade en *"Polynomial Mirage"*. På den riktiga fartygsdatan vänds rankingen upp och ner: gradient boosting och neurala nät krossar polynomial regression med **42,8 % lägre MSE**.

2️⃣ **Forensisk granskning avslöjade "spöktabeller" och gamla buggar**
När vi faktiskt körde Claudes egna osedda Rev 2.0-skript låg **4 av 6 påstådda medelvärden i Tabell III utanför det verkliga `[min, max]`-spannet**, och bruskänsligheten var **22× större** än angivet. (Granskningen hittade dessutom en omvänd `r2_score`-bugg och en AE2/AE3-förväxling på s. 4 i min egen artikel från 2018!)

3️⃣ **En doktorandidé blir verklighet med 2026 års Foundation Models**
Redan under min doktorandtid för många år sedan fanns idén om att använda deep learning för en helhetsmodell av fartygets energi (vi hittade t.o.m. mitt gamla `torch_nn.ipynb`-test i repot från 2018). Idag med 2026 års foundation models på M/S *Birka Stockholm*:
* **`TabICLv2` (utan tuning):** Nytt rekord **`R² = 0.99905`**, och **4,3×–5,0× lägre fel än trädmodeller efter bara 3 dagars kallstartsdata**.
* **`Chronos-2` (zero-shot):** **`R² = 0.980`** på 24-timmars bränsleprognos med **exakt `80.0 %` konfidenskalibrering**.
* **PI-NAM virtuella flödesmätare:** Separerar 2 gemensamma bränsleledningar ner till 8 enskilda motorer (`R² = 0.9980`) och återskapar verkliga SFOC-kurvor (`218,9 g/kWh`) utan att någonsin se eleffekten under träning.

4️⃣ **Konkret verklig nytta via 319-dagars bakåtsimulering:**
Hade modellen körts ombord i drift (med dagens ~EUR 550/t bränsle + EU ETS EUR 70/t CO₂):
* **79.0 ton HFO/år sparat** (`2,14 %`), motsvarande **246.0 ton CO₂/år** och **EUR 60,678/år**
* **64 % färre hjälpmotorstarter** (`2,881 → 1,037`) med säkerhetsbegränsad DP-optimering
* **30 minuters detektionstid** vid anomalin `2014-10-03 00:30:00` när AE3 tillfälligt kördes på HFO i 16 dagar (`51,5 m³` oförklarat flöde).

All kod, Colab-loggar, SHA-256-hashar och det nya IEEE-manuskriptet finns öppet i repot. Framtiden för AI i forskningen är inte snabb kodgenerering — det är domänkunskap + AI + stenhård empirisk verifiering.

#Sjöfart #MaritimeAI #Forskning #FoundationModels #Decarbonization #Gemini4Neon #Reproducerbarhet #Energioptimering

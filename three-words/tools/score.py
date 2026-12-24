"""Klipplistan för musiken. Alla tider hänger på händelserna i app/data/timeline.json, så den följer med när manus ändras.

Varje bit: file (i work/music/cues), at (filmens sekunder), frm och to (sekunder i filen), pk (nivå i dB för de starkaste tre sekunderna),
env (kurva: [(filmens sekund, dB)]), fi och fo (in- och uttoning i sekunder).
"""
def cut(file, at, frm=0.0, to=None, pk=-24, env=None, fi=.02, fo=1.5, tejp=0): return dict(file=file, at=at, frm=frm, to=to, pk=pk, env=env or [], fi=fi, fo=fo, tejp=tejp)  # tejp: de sista sekunderna saktar in som ett bandspelarstopp

def score(T, START, END, G):
    S = []; add = lambda *a, **k: S.append(cut(*a, **k))
    # Tre ord skrivs. Två pianotoner, sedan nästan ingenting.
    add("01a-ord-2", 0, pk=-29, fo=2)
    # Ljusen: ur ingenting till filmens första topp
    s = START("ljus"); add("01b-ljus-3", s, pk=-14, env=[(s, 0), (T("ljus", "wave"), 3), (T("ljus", "wave") + 3, 7), (T("ljus", "full"), 1), (T("ljus", "full") + 4, 0)], fo=2)
    # Natten på Ålands hav: filmens tema, första gången
    s = START("fartyg"); add("02-fartyg-1", s, pk=-24, env=[(s, 0), (G("fartyg", "e", "t1"), 0), (END("fartyg"), -4)], fo=1.5)
    # Ner i maskin, och så håller allt andan
    s = START("maskin"); add("03-maskin-1", s, pk=-20, env=[(s, -5), (s + 4, 0), (START("cylinder"), 0), (START("cylinder") + 2, -8), (T("cylinder", "spray"), -16)], fi=1.2, fo=.8)
    # Smällen, kraften, och bränslet som rinner genom henne
    s = T("cylinder", "bang"); add("04-kraft-2", s, pk=-16, env=[(s, 0), (G("cylinder", "b") - .3, 0), (G("cylinder", "b") + .5, -5), (T("cylinder", "full"), -3), (T("cylinder", "full") + .8, 0), (G("cylinder", "c", "t1"), -2), (START("glas") + 1.5, -7), (G("glas", "d"), -9), (END("glas"), -16)], fo=1.2)
    # Badkaret: en liten vals som blir ljummen
    s = T("bad", "pour") - .6; add("05-vals-2", s, pk=-24, env=[(s, 0), (G("bad", "e"), -1), (G("bad", "f"), -4), (G("bad", "g"), -7), (END("bad"), -12)], fo=1.5)
    # Ett års körning reser sig ur marken: hela satsen är ett enda crescendo som når toppen när sista raden står
    y = T("aret", "yearDone"); add("06-landskap-2", y - 19.0, frm=17.45, pk=-13, env=[(START("aret"), -13), (T("aret", "day"), -9), (T("aret", "year"), -7), (T("aret", "year") + 2.5, -4), (y, 0), (y + 1, 3), (y + 9, 3)], fi=2.0, fo=1.5)
    # Löparskorna till brevlådan: två torra pluck som svar på skämtet, och så är vätskornas mönster igång
    s = START("vatskor"); add("07-vatskor-2", s - 1.715, to=1.70, pk=-24, fo=.1)
    add("07-vatskor-2", s, to=T("vatskor", "winner") - s, pk=-22, fo=.05)
    add("07-vatskor-2", G("vatskor", "c", "t1", .22), frm=15.42, to=17.0, pk=-23, fo=.15)
    d = G("vatskor", "d") + .1; add("07-vatskor-2", d, frm=20.50, pk=-25, env=[(d, -2), (G("vatskor", "e"), 0), (END("vatskor") - 2.5, 0), (END("vatskor") - .8, -14)], fo=2.5)
    # Åtta vänner och två notor: mönstret gissar tills allt låser, och kuben stänger av musiken
    s = T("notan", "guess") - 15.98; stop = T("notan", "box") + .9; a = max(s, T("vaxjo", "slut") + .45); add("08-notan-2", a, frm=a - s, to=stop - s, pk=-20, fi=.08, env=[(s, -4), (T("notan", "guess"), -3), (T("notan", "fit") - 1.5, 0), (T("notan", "fit") + 2, 0), (G("notan", "d"), -2), (stop, -1)], fo=.03)
    # En pappa vid en skärm: temat ensamt på piano
    add("09-skarm-1", START("skarm"), pk=-25, fo=2)
    # Givaren faller
    s = START("halet"); add("10-halet-2", s, pk=-19, env=[(s, -7), (T("halet", "fall"), -3), (T("halet", "zero"), 0), (T("halet", "zero") + 2, -5)], fo=1.5)
    # Tomrummet, maskinen som aldrig varierar, tre sekunder riktig natt, och så maskinen igen
    add("11-ai-1", T("halet", "bottom"), to=13.4, pk=-31, fi=1, fo=2)
    a = G("ai", "b") - .45; r = T("ai", "real"); f = T("ai", "fake"); o = T("ai", "open")
    add("11-ai-1", a - .04, frm=15.70, to=15.70 + r - a, pk=-21, env=[(a, -5), (T("ai", "gen"), -3), (r, 0)], fo=.03)
    add("02-fartyg-1", r, to=f - r, pk=-20, fo=.3)
    add("11-ai-1", f, frm=31.40, to=31.40 + o - f, pk=-20, fo=.03)
    # Mars, och en final som är alldeles för säker på sin sak
    s = START("mars"); add("12-mars-2", s, to=23.6, pk=-21, env=[(s, 0), (END("mars") - 1, 0), (END("mars") + .6, -10)], fo=.8)
    # Det falska slutet: eftertexterna rullar till en stor final, och strax före "But" saktar bandet in och stannar, precis när texten i bild gör det (mars-falskt.js: BROMS .42)
    s = START("tillbaka") - .12; w = G("tillbaka", "b") - .06; add("12b-final-2", s, to=w - s, pk=-13, env=[(s, -5), (G("tillbaka", "a") + .3, -8), (G("tillbaka", "a", "t1") - .2, -4), (G("tillbaka", "a", "t1") + .4, 0)], fo=.02, tejp=.42)
    # Efter felet: ett ackord när den andra flaskan ställs ned, ett till när felet är hittat
    add("13-tva-2", T("tillbaka", "two") - .03, to=11.8, pk=-24, fo=2)
    add("13-tva-2", T("tillbaka", "found") - .1, frm=11.95, pk=-24, fo=2)
    # Trähallen i Kalmar: enstaka toner före spiken, stråkarna kommer efter
    s = START("spiken"); u = T("spiken", "nailUp"); b = G("spiken", "b"); w = T("spiken", "two"); o = T("spiken", "open")          # tyst medan spiken väntar, och tyst när listan syns
    add("14-spiken-3", s, to=w - s + .8, pk=-20, env=[(s, 2), (u - .8, 0), (u + .3, -60), (b - .4, -60), (b + 1.2, -5), (w - 1, -3), (w + .6, -40)], fi=.1, fo=.3)
    e = END("spiken"); add("14-spiken-2", o, frm=45.2 - (e + 1.8 - o), to=45.2, pk=-17, env=[(o, -7), (G("spiken", "d", "t1") - 1, -2), (e - 1.2, 0), (e + 1.6, -8)], fi=1.8, fo=2)
    # Gryning. Musiken tystnar i frågan, och kommer hem i svaret.
    s = START("igen"); add("15-gryning-3", s, pk=-15, env=[(s, -5), (G("igen", "a", "t1"), -4), (G("igen", "b"), -4), (G("igen", "c"), -2), (G("igen", "c", "t1") + .3, 0), (T("igen", "four") + 1, -4)], fo=2)
    add("16-slut-3", T("igen", "credits"), pk=-25, fi=.12, fo=3)
    return S

#!/usr/bin/env python3
"""Partitions des 3 musiques « tech » de KapitalStores (T1, T2, T3), écrites note par note.
Reprend l'outillage de maison-kodda (scripts/motion/compose.py) et les règles de son cours (docs/musique-cours.md de Kodda).
Sortie, par morceau X : scripts/motion/music/X/<pupitre>.mid (un fichier MIDI par pupitre, rendu par FluidSynth)
et scripts/motion/music/X/score.json (toutes les notes + accords chiffrés, pour mix.py et music_check.py).

  python3 scripts/motion/compose.py            → écrit A, B, C

Chaque note : beat (début, en temps), dur (temps), midi, vel, stem (pupitre), voice (rôle : mel, bass, v1..v4, perc, fx).
Instants clés (src/motion/protos/t1.ts, t2.ts, t3.ts) :
  T1  100 BPM, 24 temps : cotes aux temps 3, 6, 9, 12 (une note de vibraphone chacune), prix 15-17, accord final et éclair au temps 20
  T2  112,5 BPM, 28 temps : même ossature que la musique « Rythmé » de Kodda (validée par Khalidou), transposée en do mineur :
      le produit tombe au temps 8 (entrée du log drum), tampon du prix au temps 18 (sommet), accord final au temps 27
  T3  96 BPM, 22 temps : sauts de la boîte aux temps 1 et 2, ouverture au temps 3, le produit se pose au temps 8 (le groupe entre),
      cartes 10-16, prix 16-18, accord final au temps 18, éclair au temps 19
  python3 scripts/motion/compose.py      → écrit T1, T2, T3 dans scripts/motion/music/
"""
import json
import os
import random
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'music')
PPQ = 960
NAMES = 'C C# D Eb E F F# G Ab A Bb B'.split()


def name(m):
    return f'{NAMES[m % 12]}{m // 12 - 1}'


# ————— écriture MIDI (SMF format 0, écrit ici : pas de dépendance) —————
def vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append(0x80 | (n & 0x7F))
        n >>= 7
    return bytes(reversed(out))


def write_mid(path, bpm, program, channel, notes, ccs=()):
    """notes : (beat, dur, midi, vel) ; ccs : (beat, controller, value). Tempo exact en µs par noire."""
    ev = []
    for b, d, m, v in notes:
        t0, t1 = round(b * PPQ), round((b + d) * PPQ)
        ev.append((t0, 1, bytes([0x90 | channel, m, max(1, min(127, int(v)))])))
        ev.append((max(t0 + 1, t1), 0, bytes([0x80 | channel, m, 0])))  # note-off avant note-on au même instant
    for b, c, val in ccs:
        ev.append((round(b * PPQ), 0, bytes([0xB0 | channel, c, val])))
    ev.sort(key=lambda e: (e[0], e[1]))
    us = round(60_000_000 / bpm)
    data = b'\x00\xFF\x51\x03' + us.to_bytes(3, 'big')
    if channel != 9:
        data += b'\x00' + bytes([0xC0 | channel, program])
    data += b'\x00' + bytes([0xB0 | channel, 7, 110]) + b'\x00' + bytes([0xB0 | channel, 10, 64])
    last = 0
    for t, _, msg in ev:
        t = max(t, last)
        data += vlq(t - last) + msg
        last = t
    data += b'\x00\xFF\x2F\x00'
    with open(path, 'wb') as f:
        f.write(b'MThd' + struct.pack('>IHHH', 6, 0, 1, PPQ) + b'MTrk' + struct.pack('>I', len(data)) + data)


class Song:
    def __init__(self, key, bpm, beats, scale, seed):
        self.key, self.bpm, self.beats, self.scale = key, bpm, beats, scale
        self.notes, self.chords, self.stems = [], [], {}
        self.rng = random.Random(seed)

    def stem(self, sid, program, channel, kind='gm'):
        self.stems[sid] = {'program': program, 'channel': channel, 'kind': kind}

    def chord(self, b0, b1, sym, pcs):
        self.chords.append({'b0': b0, 'b1': b1, 'sym': sym, 'pcs': sorted(set(p % 12 for p in pcs))})

    def n(self, stem, beat, dur, m, vel, voice, hum_ms=0.0, **kw):
        dt = self.rng.uniform(-hum_ms, hum_ms) / 1000 * self.bpm / 60 if hum_ms else 0.0
        e = {'beat': round(max(0.0, beat + dt), 5), 'grid': beat, 'dur': dur, 'midi': m, 'vel': int(vel), 'stem': stem, 'voice': voice}
        e.update(kw)
        self.notes.append(e)

    def save(self, sid, title):
        d = os.path.join(OUT, sid)
        os.makedirs(d, exist_ok=True)
        for st, info in self.stems.items():
            if info['kind'] != 'gm':
                continue
            ns = [(e['beat'], e['dur'], e['midi'], e['vel']) for e in self.notes if e['stem'] == st]
            ccs = info.get('ccs', [])
            write_mid(os.path.join(d, f'{st}.mid'), self.bpm, info['program'], info['channel'], ns, ccs)
        json.dump({'id': sid, 'title': title, 'key': self.key, 'bpm': self.bpm, 'beats': self.beats, 'scale': self.scale,
                   'stems': self.stems, 'chords': self.chords, 'notes': sorted(self.notes, key=lambda e: (e['beat'], e['midi']))},
                  open(os.path.join(d, 'score.json'), 'w'), indent=0)


def transpose(s, up, ren=None, floor=40):
    """Transpose toute la partition (sauf batterie et effets) ; les notes de basse sous floor remontent d'une octave."""
    for e in s.notes:
        if e['stem'] in ('drums', 'fx'):
            continue
        e['midi'] += up
        if e['stem'] in ('bass', 'logdrum') and e['midi'] < floor:
            e['midi'] += 12
    s.scale = [(p + up) % 12 for p in s.scale]
    for c in s.chords:
        c['pcs'] = sorted({(p + up) % 12 for p in c['pcs']})
        if ren:
            c['sym'] = ren.get(c['sym'], c['sym'])


def song_b():
    """Musique « Rythmé » de Maison Kodda (scripts/motion/compose.py de maison-kodda), copiée telle quelle."""
    s = Song('A mineur', 112.5, 28, [9, 11, 0, 2, 4, 5, 7, 8], 7)  # mineur harmonique : sol# sensible sur E7
    s.stem('keys', 4, 0)       # Rhodes (Electric Piano 1)
    s.stem('lead', 0, 1)       # piano acoustique : le thème
    s.stem('pad', 89, 2)       # Warm Pad, discret
    s.stem('drums', 0, 9)      # GM : 36 kick, 37 side stick, 39 clap, 46 open hat, 70 maracas, 82 shaker, 62/63/64 congas
    s.stem('logdrum', 0, 0, 'synth')
    s.stem('fx', 0, 0, 'synth')
    st = .25  # double croche
    sw = lambda k: k * st + (.04 if k % 2 else 0)  # swing ≈ 58 % sur les doubles croches impaires (en temps)
    #          mesure : (chiffrage, fondamentale du log drum, voicing du Rhodes)
    AM9 = ('Am9', 45, [60, 64, 67, 71])     # C E G B   (3 5 7 9) : tierces empilées, aucune seconde mineure
    FM9 = ('Fmaj9', 41, [60, 64, 67, 69])   # C E G A   (5 7 9 3)
    DM11 = ('Dm11', 50, [60, 65, 67, 69])   # C F G A   (7 3 11 5)
    E7 = ('E7(b9)', 40, [59, 62, 65])       # B D F     (5 7 b9) ; la sensible sol# est dans le thème
    bars = [AM9, FM9, DM11, E7, AM9, FM9, DM11]
    for i, (sym, root, v) in enumerate(bars):
        b0 = 4 * i
        if i < 6:
            s.chord(b0, b0 + 4, sym, [root] + v + ([68] if sym.startswith('E7') else []))  # E7 : sol# (sensible) dans le thème
    s.chord(24, 26, 'Dm11', [50, 60, 65, 67, 69])
    s.chord(26, 27, 'E7(b9)', [40, 59, 62, 65, 68])
    s.chord(27, 28, 'Am', [45, 57, 60, 64])
    # Rhodes : accord tenu sur le 1 (doux) + stabs syncopés (« 3-3-2 » : doubles 3, 6, 10, 14), plus forts à partir de la 3D
    for i, (sym, root, v) in enumerate(bars):
        b0 = 4 * i
        segs = [(0, 16, v)] if i < 6 else [(0, 8, DM11[2]), (8, 12, E7[2])]
        for k0, k1, vv in segs:
            for j, m in enumerate(vv):
                s.n('keys', b0 + k0 * st + j * .02, (k1 - k0) * st * .9, m, 44 if i else 38, f'v{j + 1}', 4)
            for k in (3, 6, 10, 14):
                if k0 <= k < k1 and not (i == 6 and k >= 10):
                    for j, m in enumerate(vv):
                        s.n('keys', b0 + sw(k) + j * .015, st * 1.4, m, (58 if i >= 2 else 48) + 2 * j, f'v{j + 1}', 5)
    for j, m in enumerate([57, 60, 64]):  # accord final : la mineur (la do mi) sous le la4 du thème
        s.n('keys', 27 + j * .02, 1.0, m, 62, f'v{j + 1}')
    # Nappe : mesures 3 à 6 (sous la 3D et la grille), voix médianes du Rhodes
    for i in range(2, 6):
        for m in bars[i][2][:3]:
            s.n('pad', 4 * i, 4, m, 40 if i < 4 else 48, 'pad')
    # Thème (piano) : question (m2) / réponse (m3) / question tendue sur la dominante (m4) / sommet (m5, do6 sur le prix) / réponse (m6) / cadence (m7)
    #   rythme de base : doubles 0, 3, 6, 10, 12 (« 3-3-4-2 », le motif tient sur une seule note)
    theme = {1: [(0, 3, 76), (3, 3, 79), (6, 4, 81), (10, 2, 79), (12, 4, 76)],              # Fmaj9 : mi sol la sol mi
             2: [(0, 3, 74), (3, 3, 76), (6, 4, 72), (10, 2, 71), (12, 4, 69)],              # Dm11 : ré mi do si la (réponse qui descend)
             3: [(0, 3, 76), (3, 3, 80), (6, 4, 83), (10, 2, 80), (12, 4, 76)],              # E7 : mi sol# si sol# mi (même rythme, sensible)
             4: [(0, 3, 76), (3, 3, 79), (6, 2, 81), (8, 6, 84), (14, 2, 83)],               # Am9 : mi sol la DO6 (sommet sur le temps 18) si
             5: [(0, 3, 81), (3, 3, 79), (6, 4, 76), (10, 2, 72), (12, 4, 76)],              # Fmaj9 : la sol mi do mi (appel)
             6: [(0, 3, 77), (3, 3, 76), (6, 2, 74), (8, 2, 71), (10, 2, 68), (12, 4, 69)]}  # Dm11 → E7(b9) → Am : fa mi ré si sol# LA
    for i, ph in theme.items():
        for k, d, m in ph:
            v = 92 if (i == 4 and k == 8) else 80 if k in (0, 8, 12) else 72
            s.n('lead', 4 * i + sw(k), d * st * .95, m, v, 'mel', 6)
            if i == 4:  # sommet : doublure à l'octave inférieure (épaissit sans dépasser do6)
                s.n('lead', 4 * i + sw(k), d * st * .95, m - 12, v - 22, 'mel_dbl', 6)
    # Log drum (= la basse) : fondamentale longue, rebond à l'octave en glissant, quinte, silence (cours § amapiano)
    #   (double, intervalle, durée en doubles, glissé depuis la note précédente)
    pat = [(0, 0, 3, False), (3, 0, 2, False), (6, 12, 2, True), (8, 7, 2, False), (11, 12, 2, True), (13, 0, 3, True)]
    for i in range(2, 7):
        sym, root, _ = bars[i]
        for k, iv, d, gl in pat:
            if i == 6 and k >= 8:
                continue
            m = root + iv if root + iv <= 57 else root - 5 if iv == 12 else root + iv - 12  # registre MIDI 40-57 (ré : l'octave devient la quinte grave)
            s.n('logdrum', 4 * i + sw(k), d * st, m, 100 if k in (0, 8) else 84, 'bass', 3, glide=gl)
    s.n('logdrum', 24 + sw(8), .5, 40, 96, 'bass', glide=False)     # E2 sous E7(b9)
    s.n('logdrum', 24 + sw(10), .5, 47, 80, 'bass', glide=True)     # B2
    s.n('logdrum', 27, 1.0, 45, 104, 'bass', glide=False)           # A2 final
    # Batterie
    D = lambda b, m, v, hum=3: s.n('drums', b, .25, m, v, 'perc', hum)
    for i in range(7):
        b0 = 4 * i
        for k in range(16):  # maracas en doubles croches swinguées, accent sur le contretemps
            if i == 6 and k > 12:
                break
            D(b0 + sw(k), 70, (74 if k % 4 == 2 else 50 if k % 2 == 0 else 38) - (14 if i == 0 else 0), 4)
        if i == 1:
            for k in (0, 8):
                D(b0 + k * st, 36, 70)
        if i >= 2:
            for k in (0, 4, 8, 12):  # four-on-the-floor doux : le log drum tient le grave
                if not (i == 6 and k == 12):
                    D(b0 + k * st, 36, 84 if k == 0 else 72)
            for k in (2, 6, 10, 14):
                if not (i == 6 and k >= 10):
                    D(b0 + sw(k), 46, 46)
            for k in (4, 12):
                if not (i == 6 and k == 12):
                    D(b0 + k * st, 37, 78)
            D(b0 + sw(7) if i in (3, 5) else b0 + sw(15), 37, 50)
        if i >= 4:  # congas en clave (temps 2, « a » du 2, « et » du 3, 4)
            for k, m in ((4, 63), (7, 62), (10, 64), (12, 63)):
                if not (i == 6 and k >= 10):
                    D(b0 + sw(k), m, 64)
    D(18, 39, 100)   # clap sur le prix
    D(18, 36, 92)
    D(27, 36, 104)   # coup final
    D(27, 39, 84)
    s.n('fx', 6, 2, 0, 90, 'fx', kind='riser')
    s.n('fx', 18, 2, 0, 90, 'fx', kind='riser')
    return s




# ————— T1 « Fiche technique » : mi mineur, 100 BPM, 24 temps — calme et précis —————
#   Rhodes doux, arpège de guitare claire en croches (la « mesure » qui avance), basse au doigt, vibraphone : une note
#   par cote (temps 3, 6, 9, 12), petite ligne qui monte ; batterie légère (charleston fermé, rim, grosse caisse douce).
def song_t1():
    s = Song('E mineur', 100.0, 24, [4, 6, 7, 9, 11, 0, 2], 11)
    s.stem('keys', 4, 0)        # Electric Piano 1 (Rhodes)
    s.stem('arp', 27, 1)        # guitare électrique claire : arpège
    s.stem('bass', 33, 2)       # basse au doigt
    s.stem('vibes', 11, 3)      # vibraphone : la mélodie (une note par cote)
    s.stem('drums', 0, 9)
    #          temps   chiffrage  basse  voicing (v1..v4)               arpège (notes de l'accord, registre médium)
    prog = [(0, 4, 'Em9', 40, [55, 59, 62, 66], [71, 74, 76, 79]),       # G B D F#  ; arpège B D E G (au-dessus du fa#)
            (4, 8, 'Cmaj9', 48, [55, 59, 62, 64], [64, 67, 71, 74]),     # G B D E ; arpège E G B D (pas de do contre le si)
            (8, 12, 'G6/9', 43, [55, 59, 62, 64], [62, 67, 69, 71]),     # G B D E ; arpège D G A B
            (12, 14, 'Dsus4', 50, [55, 57, 62, 64], [62, 67, 69, 74]),   # G A D E (sus4 + 9)
            (14, 16, 'D/F#', 42, [54, 57, 62, 64], [62, 66, 69, 74]),    # F# A D E
            (16, 20, 'Em7', 40, [55, 59, 62], [64, 67, 71, 74]),                # G B D ; arpège E G B D, sous la mélodie
            (20, 24, 'Em(add9)', 40, [55, 59, 64, 66], [71, 76, 78, 83])]  # accord final, sur l'éclair (temps 20)
    for b0, b1, sym, bass, v, arp in prog:
        s.chord(b0, b1, sym, [bass] + v + arp)
    for k, (b0, b1, sym, bass, v, arp) in enumerate(prog):
        last = b0 == 20
        for j, m in enumerate(v):  # Rhodes : accord tenu, très doux, légèrement roulé
            s.n('keys', b0 + j * .03, b1 - b0 - .05, m, (40 if k == 0 else 50) + (8 if last else 0), f'v{j + 1}', 3)
        # basse : fondamentale sur le 1, rebond sur le « et » du 2 (à partir de la mesure 2) ; ronde sur l'accord final
        if b0 >= 4:
            if last:
                s.n('bass', b0, 4, bass, 92, 'bass')
            else:
                s.n('bass', b0, 1.4, bass, 86, 'bass', 4)
                if b1 - b0 >= 4:
                    s.n('bass', b0 + 2.5, .4, bass, 66, 'bass', 4)
                    s.n('bass', b0 + 3, .9, bass, 76, 'bass', 4)
                else:
                    s.n('bass', b0 + 1, .9, bass, 70, 'bass', 4)
        # arpège en croches : monte puis redescend ; entre au temps 2, s'arrête avant l'accord final
        if not last:
            order = [0, 1, 2, 3, 2, 1, 0, 2]
            for i in range(int((b1 - b0) * 2)):
                b = b0 + i * .5
                if b < 2:
                    continue
                m = arp[order[i % len(order)]]
                s.n('arp', b, .45, m, (54 if i % 2 else 64) - (6 if b < 4 else 0), f'v{order[i % len(order)] + 1}', 5)
    # un dernier arpège qui monte sur l'accord final
    for i, m in enumerate([71, 76, 78, 83]):
        s.n('arp', 20 + i * .25, 4 - i * .25, m, 60 - 4 * i, f'v{i + 1}')
    # Vibraphone : la mélodie, une note par cote puis le prix et l'accord final
    #   si4 (Em9) – mi5 (Cmaj9) – sol5 (G6/9) – fa#5 (Dsus4 → c'est la 3ce de D, on la joue sur D/F# au temps 14) – mi5 (Em9, prix)
    mel = [(3, 2.5, 71, 76), (6, 1.5, 76, 78), (7.5, .5, 74, 64), (9, 2.5, 79, 82), (12, 2, 76, 74),
           (14, 2, 78, 80), (16, 1.5, 71, 74), (17.5, .5, 74, 64), (18, 2, 71, 70), (20, 4, 76, 84)]
    for b, d, m, v in mel:
        s.n('vibes', b, d, m, v, 'mel', 3)
    # Batterie : charleston fermé en croches dès le temps 2, rim sur 2 et 4 dès la mesure 2, grosse caisse sur 1 et le « et » du 3
    D = lambda b, m, v, hum=3: s.n('drums', b, .25, m, v, 'perc', hum)
    for i in range(int(20 * 2)):
        b = i * .5
        if b >= 2:
            D(b, 42, 58 if i % 2 == 0 else 40)
    for bar in range(1, 5):
        b0 = 4 * bar
        D(b0, 36, 78); D(b0 + 2.5, 36, 62)
        D(b0 + 1, 37, 60); D(b0 + 3, 37, 60)
    D(15, 36, 80); D(16, 36, 86); D(16, 49, 60)   # le prix : petite cymbale
    D(20, 36, 90); D(20, 49, 72)                  # accord final
    s.n('fx', 13, 3, 0, 70, 'fx', kind='riser')   # montée discrète vers le prix
    s.stem('fx', 0, 0, 'synth')
    # 17 déc. : tout descend de 5 demi-tons (mi mineur → si mineur) — Khalidou trouvait des notes trop aiguës (arpège jusqu'au si5,
    # vibraphone jusqu'au sol5) ; la basse qui passerait sous mi2 remonte d'une octave (inaudible sur un téléphone en dessous)
    transpose(s, -5, ren={'Em9': 'Bm9', 'Cmaj9': 'Gmaj9', 'G6/9': 'D6/9', 'Dsus4': 'Asus4', 'D/F#': 'A/C#', 'Em7': 'Bm7', 'Em(add9)': 'Bm(add9)'})
    s.key = 'B mineur'
    return s


# ————— T3 « Unboxing » : fa majeur, 96 BPM, 22 temps — chaleureux, afro-pop léger —————
#   Marimba en croches (ostinato), coups de bois quand la boîte saute (temps 1 et 2) et s'ouvre (3), montée jusqu'au temps 8 ;
#   le produit se pose : le groupe entre (basse, guitare nylon sur les contretemps, shaker, clap, flûte) ; accord final au temps 18.
def song_t3():
    s = Song('F majeur', 96.0, 22, [5, 7, 9, 10, 0, 2, 4], 5)
    s.stem('marimba', 12, 0)
    s.stem('guitar', 24, 1)     # guitare nylon
    s.stem('bass', 33, 2)
    s.stem('flute', 73, 3)
    s.stem('celesta', 8, 4)
    s.stem('drums', 0, 9)
    s.stem('fx', 0, 0, 'synth')
    #          temps  chiffrage  basse  voicing guitare            marimba (ostinato)
    prog = [(0, 4, 'Fadd9', 41, [57, 60, 65, 67], [65, 69, 72, 67]),
            (4, 6, 'Gm7', 43, [58, 62, 65, 67], [67, 70, 74, 65]),
            (6, 7, 'C7sus4', 48, [58, 60, 65, 67], [65, 67, 72, 70]),
            (7, 8, 'C7', 48, [58, 60, 64, 67], [64, 67, 72, 70]),
            (8, 12, 'F', 41, [57, 60, 65, 69], [65, 69, 72, 69]),
            (12, 16, 'Dm7', 50, [57, 60, 62, 65], [62, 65, 69, 72]),
            (16, 17, 'Bbmaj7', 46, [53, 57, 62, 65], [62, 65, 69, 70]),
            (17, 18, 'C7', 48, [58, 60, 64, 67], [64, 67, 70, 72]),
            (18, 22, 'F', 41, [57, 60, 65, 69], [65, 69, 72, 77])]
    for b0, b1, sym, bass, v, mar in prog:
        s.chord(b0, b1, sym, [bass] + v + mar)
    for b0, b1, sym, bass, v, mar in prog:
        # marimba : croches, motif 1-2-3-2 sur les notes de l'accord ; plus doux pendant l'intro
        if b0 < 18:
            for i in range(int((b1 - b0) * 2)):
                m = mar[[0, 1, 2, 1, 3, 1, 2, 1][i % 8]]
                s.n('marimba', b0 + i * .5, .45, m, (62 if b0 >= 8 else 50) + (8 if i % 4 == 0 else 0), f'v{[0, 1, 2, 1, 3, 1, 2, 1][i % 8] + 1}', 4)
        if b0 >= 8:
            # guitare nylon : accord étouffé sur les contretemps (le « et » de chaque temps)
            if b0 < 18:
                for i in range(int(b1 - b0)):
                    for j, m in enumerate(v):
                        s.n('guitar', b0 + i + .5 + j * .012, .3, m, 54, f'v{j + 1}', 4)
            # basse : fondamentale sur le 1, quinte ou octave avant le temps suivant
            if b1 - b0 >= 4 and b0 < 18:
                s.n('bass', b0, 1.5, bass, 90, 'bass', 3)
                s.n('bass', b0 + 1.5, .5, bass + 12 if bass + 12 <= 62 else bass, 70, 'bass', 3)
                s.n('bass', b0 + 2, 1.5, bass, 84, 'bass', 3)
                s.n('bass', b0 + 3.5, .5, bass + 7, 72, 'bass', 3)
            elif b0 < 18:
                s.n('bass', b0, .9, bass, 86, 'bass', 3)
    s.n('bass', 18, 4, 41, 96, 'bass')
    # accord final : guitare égrenée + marimba
    for j, m in enumerate([57, 60, 65, 69]):
        s.n('guitar', 18 + j * .06, 3.9, m, 66, f'v{j + 1}')
    for j, m in enumerate([65, 69, 72]):
        s.n('marimba', 18 + j * .08, 1.5, m, 70, f'v{j + 1}')
    # flûte : thème simple, question (F) / réponse (Dm7), sommet sol5 au temps 17 (C7), résolution fa5 au temps 18
    mel = [(8, 1, 72, 80), (9, .5, 69, 72), (9.5, .5, 72, 74), (10, 1.5, 74, 80), (11.5, .5, 72, 70),
           (12, 1, 69, 82), (13, .5, 72, 72), (13.5, .5, 74, 72), (14, 1.5, 77, 78), (15.5, .5, 72, 70),
           (16, 1, 70, 80), (17, 1, 79, 88), (18, 3, 77, 84)]
    for b, d, m, v in mel:  # 17 déc. : à la hauteur écrite (la4–sol5) ; une octave plus haut, elle sifflait (notes trop aiguës)
        s.n('flute', b, d * .95, m, v, 'mel', 5)
    # la flûte reste au-dessus du marimba : une note de marimba plus haute que la flûte au même moment est retirée
    # (la descendre d'une octave ferait un saut de plus d'une octave dans sa voix)
    fl = [e for e in s.notes if e['stem'] == 'flute']
    def above_flute(e):
        over = [f for f in fl if f['beat'] < e['beat'] + e['dur'] and e['beat'] < f['beat'] + f['dur']]
        return e['stem'] == 'marimba' and over and e['midi'] > min(f['midi'] for f in over)
    s.notes = [e for e in s.notes if not above_flute(e)]
    # célesta : étincelles quand le produit se pose (8) et à la fin (18)
    for t0 in (8, 18):
        for j, m in enumerate([65, 69, 72, 77]):  # une octave plus bas qu'avant : le célesta GM sonne déjà une octave au-dessus
            s.n('celesta', t0 + j * .12, 1.2, m, 58 - 6 * j, 'sparkle')
    # percussions : bois (sauts et ouverture), puis groove
    D = lambda b, m, v, hum=3: s.n('drums', b, .25, m, v, 'perc', hum)
    D(1, 76, 92); D(2, 76, 96); D(3, 77, 100); D(3.5, 77, 70)
    for i in range(16):  # shaker en doubles croches pendant la montée, qui grossit
        D(4 + i * .25, 82, 30 + i * 3)
    for bar in range(8, 18, 4):
        for k in range(16 if bar + 4 <= 18 else 8):
            D(bar + k * .25, 82, 52 if k % 2 == 0 else 36, 4)  # 17 déc. : shaker plus discret (aigus)
        for k in (0, 2):
            if bar + k < 18:
                D(bar + k, 36, 86)
        for k in (1, 3):
            if bar + k < 18:
                D(bar + k, 39, 66)
    D(8, 49, 70); D(18, 36, 96); D(18, 49, 80)
    s.n('fx', 4, 4, 0, 88, 'fx', kind='riser')
    return s


def song_t2():
    """Ossature de la musique « Rythmé » de Kodda (amapiano léger, validée par Khalidou), transposée de la mineur à sol mineur.
    17 déc. : mi mineur (−5) au lieu de do mineur (+3) — Khalidou trouvait des notes trop aiguës (thème jusqu'à ré#6) ;
    tout descend de 8 demi-tons : thème si4–sol5 ; le log drum qui passerait sous mi2 remonte d'une octave."""
    s = song_b()
    up = -5  # 17 déc. (2e retour) : mi mineur, encore 3 demi-tons plus bas — thème si4–sol5
    for e in s.notes:
        if e['stem'] not in ('drums', 'fx'):
            e['midi'] += up
    for e in s.notes:  # log drum : rien sous mi2 (inaudible sur un téléphone) — les notes plus graves remontent d'une octave
        if e['stem'] == 'logdrum' and e['midi'] < 40:
            e['midi'] += 12
    s.key = 'E mineur'
    s.scale = [(p + up) % 12 for p in s.scale]
    ren = {'Am9': 'Em9', 'Fmaj9': 'Cmaj9', 'Dm11': 'Am11', 'E7(b9)': 'B7(b9)', 'Am': 'Em'}
    for c in s.chords:
        c['pcs'] = sorted({(p + up) % 12 for p in c['pcs']})
        c['sym'] = ren.get(c['sym'], c['sym'])
    return s


if __name__ == '__main__':
    for sid, fn, title in (('T1', song_t1, 'Fiche technique'), ('T2', song_t2, 'Drop rythmé'), ('T3', song_t3, 'Unboxing')):
        fn().save(sid, title)
        print('écrit', os.path.join(OUT, sid))

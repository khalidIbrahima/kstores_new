#!/usr/bin/env python3
"""Vérifications objectives de scripts/motion/music.py (on n'écoute pas : on mesure). Utilise numpy.
  python3 scripts/motion/music_check.py tune [module.py]        justesse de chaque instrument (FFT + interpolation, en cents)
  python3 scripts/motion/music_check.py notes notes.json         harmonie : notes hors accord/gamme, secondes mineures entre voix voisines, note la plus grave
  python3 scripts/motion/music_check.py spec fichier.(wav|m4a)   équilibre spectral : énergie < 120 Hz vs > 200 Hz (dB)
  python3 scripts/motion/music_check.py score music/X/score.json  partition (compose.py) : gamme, notes de l'accord, conduite des voix,
                                                                  registre, sommet unique, analyse mesure par mesure (chiffrage + mélodie)
  python3 scripts/motion/music_check.py gm                      justesse des échantillons FluidR3 utilisés (rendu d'une note isolée)
  python3 scripts/motion/music_check.py bands fichier.wav       énergie par bande (dB) : grave/bas-médium/médium/présence/aigu
"""
import importlib.util
import json
import os
import subprocess
import sys

import numpy as np

SR = 44100


def load(path):
    spec = importlib.util.spec_from_file_location('music', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def f0(sig, start, length, expect):
    """Fondamentale mesurée près de `expect` : fenêtre de Hann, zéro-padding ×16, interpolation parabolique sur log |X|."""
    x = np.asarray(sig[int(start * SR):int((start + length) * SR)], float)
    x = x - x.mean()
    nfft = 1 << int(np.ceil(np.log2(len(x) * 16)))
    X = np.abs(np.fft.rfft(x * np.hanning(len(x)), nfft)) + 1e-12
    fr = np.arange(len(X)) * SR / nfft
    band = np.where((fr > expect * 2 ** (-.6 / 12)) & (fr < expect * 2 ** (.6 / 12)))[0]
    k = band[np.argmax(X[band])]
    a, b, c = np.log(X[k - 1:k + 2])
    p = .5 * (a - c) / (a - 2 * b + c)
    return (k + p) * SR / nfft


def tune(path):
    m = load(path)
    m.random.seed(1)
    hz = m.hz
    tests = [('epiano', lambda n: m.epiano(n, 1.2, .5, 1.0), [53, 62, 69, 76, 84], .15, .9),
             ('bell', lambda n: m.bell(n, 1.8, .5), [74, 78, 81, 86, 90], .1, 1.0),
             ('pluck', lambda n: m.pluck(n, .9, .8, .5), [60, 65, 72, 77, 81, 88], .03, .4),
             ('logdrum', lambda n: m.logdrum(n, .5, 1.0), [33, 41, 45, 48, 55], .06, .4)]
    tests.append(('bass', lambda n: m.bass(n, 1.5, .5), [38, 41, 45, 50, 53], .1, 1.2) if hasattr(m, 'bass')
                 else ('sub', lambda n: m.sub(n, 1.5, .5), [29, 33, 38, 41, 46], .1, 1.2))
    worst = 0
    for name, fn, notes, s, l in tests:
        row = []
        for n in notes:
            c = 1200 * np.log2(f0(fn(n), s, l, hz(n)) / hz(n))
            worst = max(worst, abs(c))
            row.append(f'{n}:{c:+.1f}')
        print(f'{name:8s} ' + '  '.join(row) + '  (cents)')
    print(f'écart max {worst:.1f} cents')


NAMES = 'C C# D D# E F F# G G# A A# B'.split()


def notes(path):
    d = json.load(open(path))
    ev, chords, scale = d['notes'], d['chords'], set(d['scale'])
    low = min(ev, key=lambda e: e[1])
    print(f'note la plus grave : MIDI {low[1]} ({NAMES[low[1] % 12]}{low[1] // 12 - 1}, {440 * 2 ** ((low[1] - 69) / 12):.1f} Hz) à {low[0]:.2f} s ({low[3]})')
    bass = [e[1] for e in ev if e[3] in ('bass', 'logdrum')]
    if bass:
        inr = sum(40 <= b <= 52 for b in bass) / len(bass)
        print(f'basse : {len(bass)} notes, MIDI {min(bass)}–{max(bass)}, {inr:.0%} entre 40 et 52')
    chord_at = lambda t: next((set(c) for t0, t1, c in chords if t0 <= t + .01 < t1), set())  # tolérance : micro-décalages (humanisation ±6 ms)
    out_chord, out_scale, m2 = [], [], set()
    for t, p, dur, inst in ev:
        pc = p % 12
        if pc not in chord_at(t):
            (out_chord if pc in scale else out_scale).append((round(t, 2), p, inst))
    for t in sorted({round(e[0], 3) for e in ev}):  # à chaque attaque : voix qui sonnent (durée efficace)
        on = sorted({(e[1]) for e in ev if e[0] <= t + 1e-3 and t < e[0] + e[2] - 1e-3})
        for a, b in zip(on, on[1:]):
            if b - a == 1:
                who = [e[3] for e in ev if e[1] in (a, b) and e[0] <= t + 1e-3 and t < e[0] + e[2] - 1e-3]
                m2.add((round(t, 2), a, b, '+'.join(sorted(set(who)))))
    print(f'notes hors gamme : {len(out_scale)} {out_scale[:8]}')
    print(f'notes hors accord mais dans la gamme (passage/mélodie) : {len(out_chord)} {out_chord[:12]}')
    print(f'secondes mineures entre voix voisines : {len(m2)} {sorted(m2)[:10]}')


def spec(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32)
    P = np.abs(np.fft.rfft(x)) ** 2
    fr = np.fft.rfftfreq(len(x), 1 / SR)
    db = lambda a, b: 10 * np.log10(P[(fr >= a) & (fr < b)].sum() + 1e-20)
    lo, hi, sub = db(20, 120), db(200, SR / 2), db(0, 40)
    print(f'{os.path.basename(path)} : <120 Hz − >200 Hz = {lo - hi:+.1f} dB ; <40 Hz − >200 Hz = {sub - hi:+.1f} dB')


CHORD_VOICES = {'v1', 'v2', 'v3', 'v4', 'v5', 'v6'}


def nm(m):
    return f'{NAMES[m % 12]}{m // 12 - 1}'


def score(path):
    """Contrôle d'une partition compose.py. Temps en temps (beats), sur la grille (sans l'humanisation)."""
    d = json.load(open(path))
    ev = [e for e in d['notes'] if e['voice'] not in ('perc', 'fx')]
    scale, chords = set(d['scale']), d['chords']
    sounding = lambda t, pred: [e for e in ev if pred(e) and e['grid'] <= t + 1e-6 < e['grid'] + e['dur'] - 1e-6]
    chord_at = lambda t: next((c for c in chords if c['b0'] <= t + 1e-6 < c['b1']), None)
    beat_len = 1.0 if d['bpm'] < 100 else 1.0  # temps forts : 1 et 3 de la mesure ; temps : chaque entier
    problems = []
    # 1. registre
    low = min(ev, key=lambda e: e['midi'])
    print(f"[{d['id']}] {d['title']} — {d['key']}, {d['bpm']:.2f} BPM, {d['beats']} temps")
    print(f"  note la plus grave : {nm(low['midi'])} (MIDI {low['midi']}, {low['stem']}/{low['voice']}) → {'OK' if low['midi'] > 38 else 'TROP GRAVE'}")
    if low['midi'] <= 38:
        problems.append('note ≤ MIDI 38')
    # 2. gamme
    out_scale = [(e['grid'], nm(e['midi']), e['stem']) for e in ev if e['midi'] % 12 not in scale]
    acc = [x for x in out_scale if not (chord_at(x[0]) and NAMES.index(x[1][:-1]) in chord_at(x[0])['pcs'])]
    print(f'  hors gamme : {len(out_scale)} (dont hors accord aussi : {len(acc)}) {out_scale[:6]}')
    problems += ['hors gamme et hors accord'] * len(acc)
    # 3. accords : toutes les voix d'accompagnement (voix d'accord, basse, nappe, kumbengo) sur les notes de l'accord sur les temps
    bad = []
    for e in ev:
        if e['voice'] in CHORD_VOICES | {'bass', 'pad'}:
            c = chord_at(e['grid'])
            if c and e['midi'] % 12 not in c['pcs']:
                bad.append((round(e['grid'], 2), nm(e['midi']), e['stem'], e['voice'], c['sym']))
        if e['voice'] == 'kumbengo' and abs(e['grid'] - round(e['grid'])) < 1e-6:
            c = chord_at(e['grid'])
            if c and e['midi'] % 12 not in c['pcs']:
                bad.append((round(e['grid'], 2), nm(e['midi']), e['stem'], e['voice'], c['sym']))
    print(f'  accompagnement hors accord : {len(bad)} {bad[:6]}')
    problems += ['accompagnement hors accord'] * len(bad)
    # 4. mélodie : notes de l'accord sur les temps forts ; notes étrangères ailleurs (passage, broderie, appoggiature)
    mel = sorted([e for e in ev if e['voice'] == 'mel'], key=lambda e: e['grid'])
    strong, weak_nct, appo = [], [], []
    for i, e in enumerate(mel):
        c = chord_at(e['grid'])
        isct = c and e['midi'] % 12 in c['pcs']
        on_beat = abs(e['grid'] - round(e['grid'])) < 1e-6
        strong_beat = on_beat and round(e['grid']) % 2 == 0
        nxt = mel[i + 1] if i + 1 < len(mel) else None
        cn = nxt and chord_at(nxt['grid'])
        resolves = nxt and abs(nxt['midi'] - e['midi']) <= 2 and cn and nxt['midi'] % 12 in cn['pcs']
        if not isct and strong_beat and resolves:  # appoggiature : dissonance sur le temps fort, résolue par degré conjoint
            appo.append((round(e['grid'], 2), nm(e['midi']), '→', nm(nxt['midi'])))
        elif not isct:
            (strong if strong_beat else weak_nct).append((round(e['grid'], 2), nm(e['midi']), c['sym'] if c else '-'))
    nct_ok = all(abs(a[0] - b[0]) > 0 for a, b in zip(weak_nct, weak_nct[1:]))
    print(f'  mélodie : {len(mel)} notes ; hors accord sur temps fort non résolue : {len(strong)} {strong} ; appoggiatures résolues : {appo} ; notes étrangères sur temps faibles : {weak_nct}')
    problems += ['mélodie hors accord sur temps fort'] * len(strong)
    # mouvement conjoint et sommet unique
    steps = [abs(b['midi'] - a['midi']) for a, b in zip(mel, mel[1:])]
    conj = sum(s <= 2 for s in steps) / max(1, len(steps))
    top = max(e['midi'] for e in mel)
    tops = [e['grid'] for e in mel if e['midi'] == top]
    print(f"  mouvement conjoint : {conj:.0%} ; plus grand saut : {max(steps)} demi-tons ; sommet {nm(top)} : {len(tops)}× à {[round(t / d['beats'], 2) for t in tops]} de la durée")
    if len(tops) != 1:
        problems.append('sommet non unique')
    # 5. voix extrêmes (mélodie / basse) : quintes et octaves consécutives (parallèles ou contraires)
    times = sorted({round(e['grid'], 4) for e in ev if e['voice'] in ('mel', 'bass')})
    pairs = []
    for t in times:
        m = [e for e in mel if e['grid'] <= t + 1e-6 < e['grid'] + e['dur'] - 1e-6]
        b = sounding(t, lambda e: e['voice'] == 'bass')
        if m and b:
            pairs.append((t, m[-1]['midi'], min(x['midi'] for x in b)))
    par = []
    for (t0, m0, b0), (t1, m1, b1) in zip(pairs, pairs[1:]):
        i0, i1 = (m0 - b0) % 12, (m1 - b1) % 12
        if m0 != m1 and b0 != b1 and i0 == i1 and i0 in (0, 7):
            par.append((t0, t1, f'{nm(b0)}-{nm(m0)} → {nm(b1)}-{nm(m1)}', 'octaves' if i0 == 0 else 'quintes'))
    print(f'  quintes/octaves consécutives entre voix extrêmes : {len(par)} {par}')
    problems += ['quintes/octaves parallèles'] * len(par)
    # 6. croisements : la mélodie sous une voix d'accord qui sonne
    cross = []
    for e in mel:
        under = [x for x in sounding(e['grid'], lambda x: x['voice'] in CHORD_VOICES and x['stem'] != 'strings_hi') if x['midi'] > e['midi']]
        if under:
            cross.append((round(e['grid'], 2), nm(e['midi']), [nm(x['midi']) for x in under]))
    print(f'  croisements mélodie / voix d\'accord : {len(cross)} {cross[:5]}')
    problems += ['croisement'] * len(cross)
    # 7. voix internes : sauts > octave ; secondes mineures entre voix d'accord voisines
    leaps = []
    for st in {e['stem'] for e in ev}:
        for v in CHORD_VOICES:
            seq = sorted([e for e in ev if e['stem'] == st and e['voice'] == v], key=lambda e: e['grid'])
            for a, b in zip(seq, seq[1:]):
                if abs(b['midi'] - a['midi']) > 12:
                    leaps.append((st, v, round(b['grid'], 2), nm(a['midi']), nm(b['midi'])))
    m2 = set()
    for t in sorted({round(e['grid'], 4) for e in ev}):
        on = sorted({x['midi'] for x in sounding(t, lambda x: x['voice'] in CHORD_VOICES | {'bass'})})
        for a, b in zip(on, on[1:]):
            if b - a == 1:
                m2.add((t, nm(a), nm(b)))
    print(f'  sauts > octave dans les voix internes : {len(leaps)} {leaps[:5]}')
    print(f'  secondes mineures entre voix d\'accord voisines : {len(m2)} {sorted(m2)[:5]}')
    problems += ['saut interne'] * len(leaps) + ['seconde mineure'] * len(m2)
    # 8. chiffrage vérifié : les classes de hauteur jouées par l'accompagnement dans chaque segment = celles du chiffrage
    print('  analyse :')
    for c in chords:
        seg = [e for e in ev if c['b0'] - 1e-6 <= e['grid'] < c['b1'] - 1e-6]
        acc_pcs = {e['midi'] % 12 for e in seg if e['voice'] in CHORD_VOICES | {'bass', 'pad'}}
        bass = sorted([e for e in seg if e['voice'] == 'bass'], key=lambda e: e['grid'])
        m = [nm(e['midi']) + ('' if abs(e['grid'] - round(e['grid'])) < 1e-6 else '') for e in mel if c['b0'] - 1e-6 <= e['grid'] < c['b1'] - 1e-6]
        ok = acc_pcs <= set(c['pcs'])
        print(f"    temps {c['b0']:>5.2f}-{c['b1']:<5.2f} {c['sym']:8s} basse {'-'.join(dict.fromkeys(nm(e['midi']) for e in bass)) or '—':14s} "
              f"jouées {' '.join(NAMES[p] for p in sorted(acc_pcs))} {'✓' if ok else '✗'} | mélodie : {' '.join(m) or '—'}")
        if not ok:
            problems.append(f"chiffrage {c['sym']}")
    print(f'  BILAN : {len(problems)} problème(s) {sorted(set(problems))}')
    return problems


GM_TESTS = [(0, [50, 62, 74, 83]), (4, [57, 64, 71]), (11, [74, 81]), (32, [41, 46, 50]), (42, [40, 47, 50]), (46, [58, 65, 72, 81]),
            (107, [58, 65, 72, 77]), (48, [55, 62, 69]), (49, [55, 62]), (73, [69, 77, 82]), (89, [57, 64]),
            (27, [64, 71, 79]), (12, [62, 69, 77]), (24, [57, 65, 69]), (8, [77, 84]), (33, [40, 48, 55])]


def gm(sf='/usr/share/sounds/sf2/FluidR3_GM.sf2'):
    """Rend une note isolée de chaque programme utilisé et mesure sa fondamentale (cents)."""
    import tempfile
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from compose import write_mid
    worst = 0
    for prog, notes in GM_TESTS:
        row = []
        for n in notes:
            with tempfile.TemporaryDirectory() as td:
                mid, wav = os.path.join(td, 'n.mid'), os.path.join(td, 'n.wav')
                write_mid(mid, 60, prog, 0, [(0, 1.5, n, 100)])
                subprocess.run(['fluidsynth', '-ni', '-q', '-R', '0', '-C', '0', '-r', str(SR), '-F', wav, sf, mid], check=True, capture_output=True)
                raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', wav, '-f', 'f32le', '-ac', '1', '-'], capture_output=True).stdout
            x = np.frombuffer(raw, np.float32)
            c = 1200 * np.log2(f0(x, .15, .8, 440 * 2 ** ((n - 69) / 12)) / (440 * 2 ** ((n - 69) / 12)))
            worst = max(worst, abs(c))
            row.append(f'{n}:{c:+.1f}')
        print(f'programme {prog:3d}  ' + '  '.join(row) + '  (cents)')
    print(f'écart max {worst:.1f} cents')


def bands(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32)
    P = np.abs(np.fft.rfft(x)) ** 2
    fr = np.fft.rfftfreq(len(x), 1 / SR)
    tot = P.sum()
    out = []
    for a, b, lab in ((20, 60, 'sub'), (60, 120, 'grave'), (120, 250, 'bas-méd'), (250, 2000, 'médium'), (2000, 6000, 'présence'), (6000, 20000, 'aigu')):
        out.append(f'{lab} {10 * np.log10(P[(fr >= a) & (fr < b)].sum() / tot + 1e-20):+.1f}')
    print(f'{os.path.basename(path)} : ' + ' | '.join(out) + ' dB (part de l\'énergie totale)')


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'tune':
        tune(sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'music.py'))
    elif cmd == 'notes':
        notes(sys.argv[2])
    elif cmd == 'score':
        bad = sum(len(score(p)) for p in sys.argv[2:])
        sys.exit(1 if bad else 0)
    elif cmd == 'gm':
        gm()
    elif cmd == 'bands':
        for p in sys.argv[2:]:
            bands(p)
    else:
        for p in sys.argv[2:]:
            spec(p)

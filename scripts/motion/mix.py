#!/usr/bin/env python3
"""Rendu et mixage des musiques « tech » (T1, T2, T3) à partir des partitions de compose.py (repris de maison-kodda).
  python3 scripts/motion/mix.py T1 sortie.wav [--sf /chemin/FluidR3_GM.sf2] [--stems dossier]
Étapes : chaque pupitre .mid → FluidSynth (FluidR3_GM, réverbe et chorus internes coupés) → WAV ;
log drum et montées synthétisés ici (le log drum n'existe pas en General MIDI) ;
mixage « par les chiffres » : chaque pupitre est réglé à un niveau RMS cible relatif (dB), égalisé (passe-haut / passe-bas / cloche),
placé (pan), envoyé dans une réverbe à convolution (réponse impulsionnelle synthétique) ; bus : graves < 150 Hz en mono,
passe-haut 35 Hz, limiteur à crête vraie (suréchantillonnage ×4), normalisation à −14 LUFS (BS.1770-4).
Dépendances : numpy, scipy, fluidsynth (apt), ffmpeg.
"""
import argparse
import json
import math
import os
import subprocess
import tempfile

import numpy as np
from scipy import signal

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
SF_DEFAULT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


# ————— filtres (RBJ) —————
def sos(kind, f, q=.707, gain_db=0.0, order=2):
    if kind in ('hp', 'lp'):
        return signal.butter(order, f, 'highpass' if kind == 'hp' else 'lowpass', fs=SR, output='sos')
    A, w = 10 ** (gain_db / 40), 2 * math.pi * f / SR
    al, c = math.sin(w) / (2 * q), math.cos(w)
    if kind == 'peak':
        b, a = [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]
    elif kind == 'lowshelf':
        sq = 2 * math.sqrt(A) * al
        b = [A * ((A + 1) - (A - 1) * c + sq), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - sq)]
        a = [(A + 1) + (A - 1) * c + sq, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - sq]
    else:  # highshelf
        sq = 2 * math.sqrt(A) * al
        b = [A * ((A + 1) + (A - 1) * c + sq), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - sq)]
        a = [(A + 1) - (A - 1) * c + sq, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - sq]
    return np.array([[b[0] / a[0], b[1] / a[0], b[2] / a[0], 1.0, a[1] / a[0], a[2] / a[0]]])


def eq(x, chain):
    for spec in chain:
        x = signal.sosfilt(sos(*spec), x, axis=-1)
    return x


# ————— loudness BS.1770-4 et crête vraie —————
def lufs(st):
    G, Q, fc = 3.99984385397, .7071752369554193, 1681.9744509555319
    K, Vh, Vb = math.tan(math.pi * fc / SR), 10 ** (G / 20), (10 ** (G / 20)) ** .499666774155
    a0 = 1 + K / Q + K * K
    pre = ([(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0])
    Q, fc = .5003270373253953, 38.13547087613982
    K = math.tan(math.pi * fc / SR)
    a0 = 1 + K / Q + K * K
    rlb = ([1.0, -2.0, 1.0], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0])
    z = signal.lfilter(*rlb, signal.lfilter(*pre, st, axis=-1), axis=-1)
    blk, hop = int(.4 * SR), int(.1 * SR)
    ms = np.array([(z[:, s:s + blk] ** 2).mean(axis=1).sum() for s in range(0, st.shape[1] - blk, hop)])
    lk = -0.691 + 10 * np.log10(ms + 1e-20)
    g1 = ms[lk > -70]
    rel = -0.691 + 10 * np.log10(g1.mean()) - 10
    return -0.691 + 10 * np.log10(ms[lk > rel].mean())


def true_peak_db(st):
    up = signal.resample_poly(st, 4, 1, axis=-1)
    return 20 * np.log10(np.abs(up).max() + 1e-12)


def limiter(st, ceil_db, look=.004, rel=.08):
    """Limiteur à anticipation : gain = min(1, plafond / crête suréchantillonnée), lissé (attaque = anticipation, relâchement exponentiel)."""
    ceil = 10 ** (ceil_db / 20)
    up = np.abs(signal.resample_poly(st, 4, 1, axis=-1)).max(axis=0)
    pk = up.reshape(-1, 4).max(axis=1)[:st.shape[1]]
    L = int(look * SR)
    from scipy.ndimage import minimum_filter1d  # minimum glissant ±L : le gain baisse AVANT la crête (anticipation)
    need = minimum_filter1d(np.minimum(1.0, ceil / np.maximum(pk, 1e-9)), size=2 * L + 1)
    g = np.empty_like(need)
    kr = 1 - math.exp(-1 / (rel * SR))
    ka = 1 - math.exp(-1 / (.0015 * SR))
    v = 1.0
    for i, n in enumerate(need):
        v = v + (ka if n < v else kr) * (n - v)
        g[i] = min(v, n)
    return st * g


# ————— instruments synthétisés —————
def logdrum(notes, n_total, bpm):
    """Log drum : FM 2 opérateurs (porteuse = fondamentale, modulante ×2 = une octave au-dessus), indice élevé pendant
    quelques ms puis bas ; « coup » de hauteur +5 demi-tons qui retombe en ~25 ms, ou GLISSÉ depuis la note précédente en 45 ms ;
    enveloppe : attaque 2 ms, décroissance ≈ 180 ms ; saturation douce pour les harmoniques (lisible sur téléphone)."""
    out = np.zeros(n_total)
    prev = None
    for e in sorted(notes, key=lambda e: e['beat']):
        t0 = e['beat'] * 60 / bpm
        dur = e['dur'] * 60 / bpm
        n = int((dur + .12) * SR)
        t = np.arange(n) / SR
        f = hz(e['midi'])
        if e.get('glide') and prev is not None:
            ratio = hz(prev) / f
            fr = f * ratio ** np.exp(-t / .015)  # glissé exponentiel : 95 % du chemin en 45 ms
        else:
            fr = f * 2 ** (5 / 12 * np.exp(-t / .008))
        ph = 2 * np.pi * np.cumsum(fr) / SR
        idx = 2.2 * np.exp(-t / .012) + .35
        y = np.sin(ph + idx * np.sin(2 * ph))
        env = (1 - np.exp(-t / .002)) * np.exp(-t / .18)
        tail = np.clip((dur + .12 - t) / .06, 0, 1)
        y = np.tanh(1.8 * y * env) / np.tanh(1.8) * tail * (e['vel'] / 127)
        i0 = int(t0 * SR)
        seg = out[i0:i0 + n]
        seg += y[:len(seg)]
        prev = e['midi']
    return eq(out, [('lp', 2400, .707, 0, 2), ('hp', 38, .707, 0, 2)])


def riser(notes, n_total, bpm, rng):
    out = np.zeros(n_total)
    for e in notes:
        t0, dur = e['beat'] * 60 / bpm, e['dur'] * 60 / bpm
        n = int(dur * SR)
        k = np.arange(n) / n
        x = rng.standard_normal(n)
        # bruit filtré par un passe-bande qui monte de 500 Hz à 7 kHz
        y = np.zeros(n)
        for a, b in ((0, .25), (.25, .5), (.5, .75), (.75, 1.0)):
            i0, i1 = int(a * n), int(b * n)
            fc = 500 * (14 ** ((a + b) / 2))
            y[i0:i1] = signal.sosfilt(signal.butter(2, [fc / 1.6, fc * 1.6], 'bandpass', fs=SR, output='sos'), x)[i0:i1]
        y *= k ** 2.2 * (e['vel'] / 127)
        i0 = int(t0 * SR)
        out[i0:i0 + n] += y[:len(out[i0:i0 + n])]
    return out


# ————— réverbe à convolution (réponse synthétique : bruit décorrélé G/D, décroissance exponentielle, amortissement des aigus) —————
def impulse(t60, predelay, damp_hz, rng):
    n = int((t60 + .1) * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal((2, n)) * np.exp(-6.91 * t / t60)
    ir = signal.sosfilt(signal.butter(1, damp_hz, 'lowpass', fs=SR, output='sos'), ir, axis=-1)
    ir = signal.sosfilt(signal.butter(2, 250, 'highpass', fs=SR, output='sos'), ir, axis=-1)  # retour de réverbe sans grave (cours § mixage)
    ir[:, :int(.004 * SR)] *= np.linspace(0, 1, int(.004 * SR))
    ir = np.pad(ir, ((0, 0), (int(predelay * SR), 0)))
    return ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True))


def pan(mono, p):
    a = (p + 1) * math.pi / 4
    return np.vstack([mono * math.cos(a), mono * math.sin(a)]) * math.sqrt(2)


def render_gm(mid, sf, n_total):
    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, 'o.wav')
        subprocess.run(['fluidsynth', '-ni', '-q', '-R', '0', '-C', '0', '-g', '0.5', '-r', str(SR), '-O', 'float', '-F', wav, sf, mid],
                       check=True, capture_output=True)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', wav, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).T.astype(np.float64)
    out = np.zeros((2, n_total))
    out[:, :min(n_total, x.shape[1])] = x[:, :n_total]
    return out


def aac_true_peak(st, kbps=160):
    """Crête vraie (dBFS) du signal une fois encodé en AAC puis décodé, comme le fichier servi par le site."""
    with tempfile.TemporaryDirectory() as td:
        src, enc = os.path.join(td, 'a.f32'), os.path.join(td, 'a.m4a')
        np.clip(st.T, -1, 1).astype(np.float32).tofile(src)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', src, '-c:a', 'aac', '-b:a', f'{kbps}k', enc], check=True)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', enc, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return true_peak_db(np.frombuffer(raw, np.float32).reshape(-1, 2).T.astype(np.float64))


def rms_db(x):
    a = np.abs(x).sum(axis=0) if x.ndim == 2 else np.abs(x)
    active = a > a.max() * 1e-3
    return 10 * np.log10((x[..., active] ** 2).mean() + 1e-20)


# ————— v2 (17 déc.) : corrections après écoute de Khalidou (« je pense que tu fais mal le mixage ») —————
# Mesures du mix v1 (bandes d'octave rapportées à 1 kHz) : bas-médium 500 Hz jusqu'à +6 dB (son « en carton »),
# 63 Hz à −9/−12 dB (pas de grave), 8–16 kHz à −14/−22 dB (son étouffé) ; mélodie 3 à 8 dB au-dessus de la batterie ;
# batterie écrêtée de 6 à 9 dB puis limiteur actif 85 % du temps (transitoires écrasées).
# Corrections : niveaux revus, écrêtage de batterie léger, basse « pompée » par le kick (sidechain), compresseur de bus doux,
# égalisation du bus vers une courbe cible par octave (FIR à phase linéaire, ±6 dB au plus), limiteur moins sollicité.

TARGET = {63: 3, 125: 3, 250: 1, 500: 0, 1000: 0, 2000: -2, 4000: -4, 8000: -7, 16000: -13}  # dB par octave, rapporté à 1 kHz


def octave_balance(st):
    f, P = signal.welch(st.mean(axis=0), SR, nperseg=16384)
    band = lambda c: P[(f >= c / 2 ** .5) & (f < c * 2 ** .5)].sum()
    ref = band(1000)
    return {c: 10 * np.log10(band(c) / ref + 1e-20) for c in TARGET}


def match_eq(st, max_db=6.0, max_boost_low=4.0):
    """Égaliseur du bus vers TARGET : écart mesuré par octave, borné, interpolé en log-fréquence, FIR à phase linéaire."""
    bal = octave_balance(st)
    cs = sorted(TARGET)
    corr = []
    for c in cs:
        d = (TARGET[c] - bal[c]) * .8  # 80 % de l'écart : on corrige sans tout aplatir
        hi = max_boost_low if c <= 125 else 2.0 if c >= 2000 else max_db  # grave ≤ +4 dB ; aigus ≤ +2 dB par passe (17 déc. : « notes trop aiguës »)
        corr.append(float(np.clip(d, -max_db, hi)))
    corr = np.array(corr) - np.interp(np.log2(1000), np.log2(cs), corr)  # 1 kHz inchangé
    n = 4097
    fr = np.linspace(0, SR / 2, 2049)
    g_db = np.interp(np.log2(np.maximum(fr, 20)), np.log2(cs), corr, left=corr[0], right=corr[-1])
    h = signal.firwin2(n, fr / (SR / 2), 10 ** (g_db / 20), fs=2)
    out = np.vstack([signal.fftconvolve(st[0], h)[n // 2:n // 2 + st.shape[1]], signal.fftconvolve(st[1], h)[n // 2:n // 2 + st.shape[1]]])
    return out, dict(zip(cs, corr.round(1)))


def env_follow(x, att, rel):
    ka, kr = 1 - math.exp(-1 / (att * SR)), 1 - math.exp(-1 / (rel * SR))
    out = np.empty_like(x)
    v = 0.0
    for i, s in enumerate(x):
        v += (ka if s > v else kr) * (s - v)
        out[i] = v
    return out


def sidechain_gain(kick, depth_db=4.0, rel=.09):
    """Gain (≤ 1) qui baisse le grave quand le kick frappe : enveloppe du kick (< 120 Hz), normalisée, → −depth dB au plus."""
    lo = signal.sosfilt(signal.butter(4, 120, 'lowpass', fs=SR, output='sos'), kick.mean(axis=0))
    e = env_follow(np.abs(lo), .002, rel)
    e /= e.max() + 1e-12
    return 10 ** (-depth_db * np.clip(e, 0, 1) / 20)


def glue(st, thr_db=-15.0, ratio=2.0, att=.03, rel=.15):
    """Compresseur de bus doux (détection RMS stéréo liée) : tient le mix ensemble sans écraser les attaques."""
    lvl = np.sqrt(np.maximum(env_follow((st ** 2).mean(axis=0), att, rel), 1e-12))
    db = 20 * np.log10(lvl)
    gr = np.minimum(0, (thr_db - db) * (1 - 1 / ratio))
    return st * 10 ** (gr / 20), float(gr.min())


# Réglages de mixage par morceau : pupitre → (niveau RMS relatif dB, pan, égaliseur, envoi réverbe, largeur)
#   égaliseur : (type, f, Q, gain dB, ordre) ; « hp » sur tout ce qui n'est pas la basse (le grave reste à la basse)
MIX = {
    'T1': {'t60': 1.6, 'pre': .02, 'damp': 9000, 'ceil': -1.5, 'fade': .35, 'clip': {'drums': 2.5}, 'duck': ('bass',),
           'stems': {'keys': (-8, 0, [('hp', 150, .7, 0, 2), ('peak', 400, 1.0, -3, 0)], .3, 1.0),
                     'arp': (-8, -.25, [('hp', 200, .7, 0, 2), ('highshelf', 5000, .7, 1.5, 0)], .3, .8),
                     'bass': (-3, 0, [('hp', 35, .7, 0, 2), ('peak', 700, 1.0, 2, 0), ('lp', 3000, .7, 0, 2)], .02, 0),
                     'vibes': (-2, .2, [('hp', 300, .7, 0, 2), ('peak', 500, 1.0, -2, 0)], .4, .6),
                     'drums': (-4, 0, [('hp', 45, .7, 0, 2), ('peak', 400, 1.2, -3, 0), ('highshelf', 6000, .7, 0, 0)], .08, .7),
                     'fx': (-18, 0, [('hp', 300, .7, 0, 2)], .5, 1.0)}},
    'T2': {'t60': 1.1, 'pre': .012, 'damp': 9000, 'ceil': -2.0, 'fade': .2, 'clip': {'drums': 3, 'lead': 1.5}, 'duck': ('logdrum',),
           'stems': {'keys': (-5, 0, [('hp', 180, .7, 0, 2), ('peak', 350, 1.0, -2, 0)], .22, 1.0),
                     'lead': (-3, .1, [('hp', 200, .7, 0, 2), ('peak', 450, 1.0, -2, 0), ('highshelf', 5000, .7, 2, 0)], .25, .6),
                     'pad': (-15, 0, [('hp', 250, .7, 0, 2), ('lp', 6000, .7, 0, 2)], .4, 1.0),
                     'drums': (-2, 0, [('hp', 45, .7, 0, 2), ('peak', 400, 1.2, -3, 0), ('highshelf', 6000, .7, 0, 0)], .06, .8),
                     'logdrum': (0, 0, [('peak', 700, 1.0, 2.5, 0)], .03, 0),
                     'fx': (-16, 0, [('hp', 300, .7, 0, 2)], .5, 1.0)}},
    'T3': {'t60': 1.4, 'pre': .015, 'damp': 9000, 'ceil': -1.5, 'fade': .3, 'clip': {'drums': 2.5}, 'duck': ('bass',),
           'stems': {'marimba': (-5, -.15, [('hp', 150, .7, 0, 2), ('peak', 400, 1.0, -3, 0)], .22, .8),
                     'guitar': (-8, .25, [('hp', 180, .7, 0, 2)], .2, .8),
                     'bass': (-2, 0, [('hp', 35, .7, 0, 2), ('peak', 700, 1.0, 2, 0), ('lp', 3000, .7, 0, 2)], .02, 0),
                     'flute': (-4, .1, [('hp', 300, .7, 0, 2)], .35, .5),
                     'celesta': (-12, 0, [('hp', 400, .7, 0, 2)], .5, 1.0),
                     'drums': (-3, 0, [('hp', 45, .7, 0, 2), ('peak', 400, 1.2, -3, 0), ('highshelf', 6000, .7, 0, 0)], .07, .8),
                     'fx': (-15, 0, [('hp', 300, .7, 0, 2)], .5, 1.0)}},
}
DUR = {'T1': 24 * 60 / 100, 'T2': 28 * 60 / 112.5, 'T3': 22 * 60 / 96}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('which')
    ap.add_argument('out')
    ap.add_argument('--sf', default=SF_DEFAULT)
    ap.add_argument('--stems', default=None)
    a = ap.parse_args()
    X = a.which.upper()
    d = json.load(open(os.path.join(HERE, 'music', X, 'score.json')))
    cfg = MIX[X]
    n = int(round(DUR[X] * SR))
    rng = np.random.default_rng(7)
    bus = np.zeros((2, n))
    sends = np.zeros((2, n))
    report = []
    parts = {}
    for sid, (lvl, p, chain, send, width) in cfg['stems'].items():
        info = d['stems'][sid]
        if info['kind'] == 'gm':
            x = render_gm(os.path.join(HERE, 'music', X, f'{sid}.mid'), a.sf, n)
        else:
            ns = [e for e in d['notes'] if e['stem'] == sid]
            mono = logdrum(ns, n, d['bpm']) if sid == 'logdrum' else riser(ns, n, d['bpm'], rng)
            x = np.vstack([mono, mono])
        x = eq(x, chain)
        if sid in ('logdrum', 'bass', 'cello'):  # saturation parallèle : harmoniques 2-3 pour que la basse s'entende sur un téléphone
            k = np.abs(x).max() + 1e-9
            x = x + .35 * np.tanh(3 * x / k) * k * .3
        if sid == 'drums':  # les échantillons GM de batterie ont des attaques très raides (sauts de 1,5 d'un échantillon à l'autre)
            x = eq(x, [('lp', 12000, .707, 0, 4)])  # 12 kHz, 4e ordre : le side stick GM a des pics d'un échantillon que l'AAC fait déborder
        clip = cfg.get('clip', {}).get(sid)
        if clip and sid == 'drums':  # batterie : limiteur à anticipation (gain lissé) plutôt qu'un écrêtage, qui crée des aigus
            # que l'AAC fait déborder (mesuré : +2,6 dBFS après encodage sur un coup de T2)
            x = limiter(x, 20 * np.log10(np.abs(x).max() + 1e-12) - clip, look=.002, rel=.05)
        elif clip:  # écrêtage doux des transitoires : −clip dB sous la crête du pupitre
            thr = np.abs(x).max() * 10 ** (-clip / 20)
            x = thr * np.tanh(x / thr)
        mid, side = (x[0] + x[1]) / 2, (x[0] - x[1]) / 2
        x = np.vstack([mid + width * side, mid - width * side])
        if p:
            m = (x[0] + x[1]) / 2
            x = pan(m, p) * .5 + x * .5
        g = 10 ** ((lvl - 18 - rms_db(x)) / 20)  # tous les pupitres ramenés à −18 dB RMS + niveau relatif
        x *= g
        report.append(f'{sid} {lvl:+d} dB')
        parts[sid] = (x, send)
    # sidechain : la basse (ou le log drum) baisse de 4 dB à chaque coup de kick, le grave reste net
    if 'drums' in parts:
        sc = sidechain_gain(parts['drums'][0])
        for sid in cfg.get('duck', ()):
            if sid in parts:
                parts[sid] = (parts[sid][0] * sc, parts[sid][1])
    for sid, (x, send) in parts.items():
        bus += x
        sends += x * send
    if a.stems:
        os.makedirs(a.stems, exist_ok=True)
        for sid, (x, _) in parts.items():
            np.save(os.path.join(a.stems, f'{X}-{sid}.npy'), x.astype(np.float32))
    ir = impulse(cfg['t60'], cfg['pre'], cfg['damp'], rng)
    wet = np.vstack([signal.fftconvolve(sends[0], ir[0])[:n], signal.fftconvolve(sends[1], ir[1])[:n]])
    bus = bus + wet
    # bus : passe-haut 35 Hz (4e ordre), graves mono sous 150 Hz (passe-haut sur le côté), légère cloche de présence
    bus = eq(bus, [('hp', 35, .707, 0, 4)])
    mid, side = (bus[0] + bus[1]) / 2, (bus[0] - bus[1]) / 2
    side = eq(side, [('hp', 150, .707, 0, 2)])
    bus = np.vstack([mid + side, mid - side])
    # équilibre tonal vers la courbe cible, puis compresseur de bus doux
    applied = dict.fromkeys(TARGET, 0.0)
    for _ in range(3):  # trois passes : chaque passe corrige 80 % de l'écart restant (bornes cumulées ±6 dB, +4 dB dans le grave)
        room = {c: (4.0 if c <= 125 else 6.0) - applied[c] for c in TARGET}
        cut = min(6.0 + applied[c] for c in TARGET)  # pas plus de −6 dB cumulés sur une octave (un creux plus profond sonne creux)
        bus, step = match_eq(bus, max_db=max(0.5, min(6.0, cut)), max_boost_low=min(room[63], room[125]))
        applied = {c: applied[c] + step[c] for c in TARGET}
        if any(applied[c] > 2.0 for c in (2000, 4000, 8000, 16000)):
            break  # aigus : +2 dB cumulés au plus
    bus *= 10 ** ((-14 - lufs(bus)) / 20)
    bus, glue_gr = glue(bus)
    report.append('EQ bus ' + ' '.join(f'{c}:{v:+.1f}' for c, v in applied.items()) + f' ; compresseur {glue_gr:.1f} dB max')
    # fin : la dernière note sonne, un fondu très court évite le clic sur la dernière image
    nf = int(cfg['fade'] * SR)
    bus[:, -nf:] *= np.linspace(1, 0, nf) ** 1.5
    ni = int(.03 * SR)  # 30 ms d'entrée : une attaque forte pile sur l'échantillon 0 fait déborder l'AAC (+1,0 dBFS mesuré au 1er bloc)
    bus[:, :ni] *= np.sin(np.linspace(0, np.pi / 2, ni)) ** 2
    # normalisation −14 LUFS avec limiteur à crête vraie (itérations : gain, limiteur, remesure)
    g = 1.0
    for _ in range(5):
        y = limiter(bus * g, cfg['ceil'])
        g *= 10 ** ((-14.0 - lufs(y)) / 20)
    y = limiter(bus * g, cfg['ceil'])
    # Contrôle après encodage AAC (comme sur le site, 160 kb/s) : un transitoire très brillant (crash, clap) peut dépasser
    # 0 dBFS une fois encodé alors que le WAV est à −2 dBTP (mesuré : T2, +2,6 dBFS à 5,875 s). On baisse le plafond du
    # limiteur jusqu'à ce que la crête vraie décodée reste sous −1 dBFS.
    ceil = cfg['ceil']
    for _ in range(6):
        tp = aac_true_peak(y)
        if tp <= -1.0:
            break
        ceil -= max(.3, tp + 1.0)
        g2 = g
        for _ in range(3):
            y = limiter(bus * g2, ceil)
            g2 *= 10 ** ((-14.0 - lufs(y)) / 20)
        y = limiter(bus * g2, ceil)
    gr = 20 * np.log10(np.abs(y).max() / (np.abs(bus * g).max() + 1e-12))
    print(f'   plafond du limiteur {ceil:.1f} dB, crête vraie après AAC {aac_true_peak(y):.2f} dBFS')
    pcm = np.clip(y.T, -1, 1)
    with tempfile.NamedTemporaryFile(suffix='.f32') as tf:
        pcm.astype(np.float32).tofile(tf.name)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', tf.name, '-c:a', 'pcm_s24le', a.out], check=True)
    print(f'{X} : {n / SR:.3f} s, {lufs(y):.2f} LUFS, crête vraie {true_peak_db(y):.2f} dBTP, réduction max du limiteur {gr:.1f} dB → {a.out}')
    print('   ' + ', '.join(report))


if __name__ == '__main__':
    main()

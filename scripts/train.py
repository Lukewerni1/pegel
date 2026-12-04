"""Juno trainieren: ein KI-Stand je Halbjahr (nur mit Kursen, die es zu dem Zeitpunkt schon gab) + ehrlicher Test im Halbjahr danach.
python scripts/train.py <datenordner> <ausgabeordner public/models> [cache-ordner]
Ausgabe: snap_<datum>.json je Stand, index.json (Liste + Testergebnisse), chk_*.bin für den Gleichheits-Test Browser <-> Training."""
import os, sys, json, time, struct, hashlib, subprocess, datetime
import numpy as np, lightgbm as lgb

DATA, OUT = sys.argv[1], sys.argv[2]
CACHE = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(os.path.abspath(DATA)), 'pegel_cache')
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
os.makedirs(OUT, exist_ok=True); os.makedirs(CACHE, exist_ok=True)
t00 = time.time()
def log(*a): print(f'[{(time.time()-t00)/60:6.1f} min]', *a, flush=True)
def ts(y, m, d=1): return datetime.datetime(y, m, d, tzinfo=datetime.timezone.utc).timestamp()
def day(t): return datetime.datetime.fromtimestamp(t, datetime.timezone.utc).strftime('%d.%m.%Y')

# ---------- Datensatz ----------
files = sorted(f for f in os.listdir(DATA) if f.endswith('.npy'))
sig = hashlib.md5(open(os.path.join(ROOT, 'src/ai/core.js'), 'rb').read() + open(os.path.join(HERE, 'build.mjs'), 'rb').read() +
                  json.dumps([(f, os.path.getsize(os.path.join(DATA, f))) for f in files]).encode()).hexdigest()
mp = os.path.join(CACHE, 'meta.json')
if os.path.exists(mp) and json.load(open(mp)).get('sig') == sig:
    X = np.load(os.path.join(CACHE, 'X.npy')); M = np.load(os.path.join(CACHE, 'M.npy')); meta = json.load(open(mp)); log('Datensatz aus Zwischenspeicher')
else:
    p = subprocess.Popen(['node', '--max-old-space-size=6000', os.path.join(HERE, 'build.mjs'), DATA], stdout=subprocess.PIPE, bufsize=1 << 24)
    def rd(n):
        b = bytearray()
        while len(b) < n:
            c = p.stdout.read(n - len(b))
            if not c: raise EOFError
            b += c
        return bytes(b)
    Xs, Ms = [], []
    while True:
        mc, n, f = struct.unpack('<3i', rd(12))
        if mc == 99: meta = json.loads(rd(n)); break
        Xs.append(np.frombuffer(rd(n * f * 4), np.float32).reshape(n, f)); Ms.append(np.frombuffer(rd(n * mc * 8), np.float64).reshape(n, mc))
    if p.wait(): raise SystemExit('build.mjs fehlgeschlagen')
    X = np.concatenate(Xs); del Xs
    M = np.concatenate(Ms); del Ms
    meta['sig'] = sig; np.save(os.path.join(CACHE, 'X.npy'), X); np.save(os.path.join(CACHE, 'M.npy'), M); json.dump(meta, open(mp, 'w'))
F = meta['F']; series = meta['series']
# Nachrichten-Merkmale anhängen (NEWS=1): vorher node scripts/newsx.mjs <cache> <gdelt-ordner>
if os.environ.get('NEWS') == '1':
    nj = json.load(open(os.path.join(CACHE, 'NX.json')))
    assert nj['n'] == len(X) and nj['sig'] == meta['sig'], 'NX.f32 passt nicht zum Datensatz – newsx.mjs neu laufen lassen'
    NX = np.fromfile(os.path.join(CACHE, 'NX.f32'), np.float32).reshape(len(X), -1)
    if os.environ.get('NEWSCOLS'):  # nur ausgewählte Nachrichten-Merkmale (Rest neutral = 0)
        keep = [int(k) for k in os.environ['NEWSCOLS'].split(',')]
        for k in range(NX.shape[1]):
            if k not in keep: NX[:, k] = np.where(NX[:, k] == -9, -9, 0)
    X = np.hstack([X, NX]); del NX
    meta = dict(meta, F=X.shape[1], names=meta['names'] + nj['names']); F = meta['F']
    log(f'mit {len(nj["names"])} Nachrichten-Merkmalen ({nj["hours"]} Nachrichten-Stunden)')
SID, TFI, TT, CLS, RL, RS, DL, DS, CC = (M[:, k] for k in range(9))
TFSEC = np.array([900, 3600, 14400, 86400])[TFI.astype(int)]
HOLDS = np.array([meta['HOLD'][str(s)] for s in (900, 3600, 14400, 86400)])[TFI.astype(int)] * TFSEC
END = TT + HOLDS                          # spätestes mögliches Trade-Ende
CLSN = ['crypto', 'stock', 'cmd', 'fx']; TFN = ['15m', '1h', '4h', '1d']
G = (CLS * 4 + TFI).astype(np.int16)
def gname(g): return f'{CLSN[g // 4]}|{TFN[g % 4]}'
MKT = np.array([hash(s['cls'] + s['name']) % (1 << 30) for s in series])[SID.astype(int)]
DATA_END = float(TT.max())
log(f'{len(X):,} Zeilen x {F} Merkmale, Daten bis {day(DATA_END)}', meta['stats'])
Y = np.clip(np.stack([RL, RS]), -1.5, 4).astype(np.float32)
cnt = np.bincount(G, minlength=16).astype(float); W = np.sqrt(cnt.sum() / np.maximum(cnt, 1))[G].astype(np.float32)

PARAMS = dict(objective='huber', alpha=1.5, learning_rate=0.05, num_leaves=31, min_data_in_leaf=2000, feature_fraction=0.7,
              bagging_fraction=0.7, bagging_freq=1, lambda_l2=10.0, verbose=-1, num_threads=10, seed=7)
ROUNDS = int(os.environ.get('ROUNDS', 450))
LEVELS = {'vorsichtig': 0.015, 'normal': 0.05, 'aktiv': 0.12}
FLOOR = {'vorsichtig': 0.15, 'normal': 0.08, 'aktiv': 0.03}

def fit(tr, va):
    out = []
    dtr = lgb.Dataset(X[tr], Y[0, tr], weight=W[tr], free_raw_data=True, params=dict(PARAMS)).construct()
    dva = lgb.Dataset(X[va], Y[0, va], weight=W[va], reference=dtr).construct()
    for s in range(2):
        dtr.set_label(Y[s, tr]); dva.set_label(Y[s, va])
        b = lgb.train(PARAMS, dtr, ROUNDS, valid_sets=[dva], callbacks=[lgb.early_stopping(50, verbose=False)])
        out.append((b, b.best_iteration or ROUNDS))
    return out

def pred(md, rows): return np.stack([b.predict(X[rows], num_iteration=it) for b, it in md])

def thresholds(P, rows):
    q = P.max(0); g = G[rows]; th = {}
    for lv, cov in LEVELS.items():
        glob = max(FLOOR[lv], float(np.quantile(q, 1 - cov)))
        th[lv] = {'*': glob}
        for k in np.unique(g):
            m = g == k
            th[lv][gname(int(k))] = max(FLOOR[lv], float(np.quantile(q[m], 1 - cov))) if m.sum() >= 300 else glob
    return th

def portfolio(rows, P, th, lv, risk=0.01, maxpos=6, maxcr=3):
    if not len(rows): return dict(ret=0.0, dd=0.0, trades=0, win=0.0, avgR=0.0)
    q = P.max(0); side = np.where(P[0] >= P[1], 0, 1)
    thr = np.array([th[lv].get(gname(int(k)), th[lv]['*']) for k in G[rows]])
    sel = np.where(q >= thr)[0]; sel = sel[np.argsort(TT[rows[sel]], kind='stable')]
    eq = peak = 1.0; dd = 0.0; busy = {}; openp = []; Rs = []
    for k in sel:
        i = rows[k]; t = TT[i]; keep = []
        for e, pnl, cr in openp:
            if e <= t: eq += pnl; peak = max(peak, eq); dd = max(dd, 1 - eq / peak)
            else: keep.append((e, pnl, cr))
        openp = keep; mk = int(MKT[i]); cr = CLS[i] == 0
        if busy.get(mk, -1) > t or len(openp) >= maxpos or (cr and sum(1 for x in openp if x[2]) >= maxcr): continue
        s = side[k]; R = (RL if s == 0 else RS)[i]; end = t + (DL if s == 0 else DS)[i]
        busy[mk] = end; openp.append((end, eq * risk * (0.5 if eq < peak * 0.9 else 1) * R, cr)); Rs.append(R)
    for e, pnl, cr in sorted(openp): eq += pnl; peak = max(peak, eq); dd = max(dd, 1 - eq / peak)
    Rs = np.array(Rs)
    return dict(ret=round(eq - 1, 4), dd=round(dd, 4), trades=len(Rs), win=round(float((Rs > 0).mean()), 3) if len(Rs) else 0.0, avgR=round(float(Rs.mean()), 3) if len(Rs) else 0.0)

def buyhold(rows):
    r = []
    for s in np.unique(SID[rows]):
        m = rows[SID[rows] == s]
        if len(m) > 1: o = m[np.argsort(TT[m])]; r.append(CC[o[-1]] / CC[o[0]] - 1)
    return round(float(np.mean(r)), 4) if r else 0.0

def f32floor(x):
    t = np.float32(x)
    if float(t) > x: t = np.nextafter(t, np.float32(-np.inf), dtype=np.float32)
    return float(np.format_float_scientific(t, unique=True))
def export(b, it):
    d = b.dump_model(num_iteration=it); trees, init = [], 0.0
    for tr in d['tree_info']:
        root = tr['tree_structure']
        if 'leaf_value' in root: init += root['leaf_value']; continue
        f_, th_, l_, r_, nv_, v_ = [], [], [], [], [], []
        def walk(nd):
            if 'leaf_index' in nd:
                li = nd['leaf_index']
                while len(v_) <= li: v_.append(0.0)
                v_[li] = round(nd['leaf_value'], 6); return ~li
            i = nd['split_index']
            while len(f_) <= i: f_.append(0); th_.append(0.0); l_.append(0); r_.append(0); nv_.append(0.0)
            assert nd['decision_type'] == '<='
            f_[i] = nd['split_feature']; th_[i] = f32floor(nd['threshold']); nv_[i] = float('%.4g' % nd['internal_value'])
            l_[i] = walk(nd['left_child']); r_[i] = walk(nd['right_child']); return i
        assert walk(root) == 0
        trees.append(dict(f=f_, th=th_, l=l_, r=r_, v=v_, nv=nv_))
    return dict(init=init, trees=trees)

# ---------- Halbjahres-Stände ----------
cuts = []; y, m = 2022, 7
while ts(y, m) < DATA_END: cuts.append(ts(y, m)); y, m = (y, 7) if m == 1 else (y + 1, 1)
cuts.append(DATA_END + 1)                  # aktueller Stand mit allen Daten
index = []
for C in cuts:
    final = C > DATA_END
    va = np.where((END < C) & (TT >= C - 150 * 86400))[0]; tr = np.where(TT < C - 153 * 86400 - HOLDS)[0]
    tr = tr[END[tr] < C - 150 * 86400]
    nxt = C + 184 * 86400; te = np.where((TT >= C) & (TT < nxt))[0]
    if len(tr) < 100000: log('überspringe', day(C)); continue
    md = fit(tr, va); Pva = pred(md, va); th = thresholds(Pva, va)
    test = None
    if len(te) > 1000 and not final:
        Pte = pred(md, te); test = dict(start=C, end=float(min(nxt, DATA_END)), levels={}, groups={})
        for lv in LEVELS:
            test['levels'][lv] = dict(alle=portfolio(te, Pte, th, lv), **{c: portfolio(te[CLS[te] == k], Pte[:, CLS[te] == k], th, lv) for k, c in enumerate(CLSN) if (CLS[te] == k).sum() > 500})
        test['bh'] = dict(alle=buyhold(te), **{c: buyhold(te[CLS[te] == k]) for k, c in enumerate(CLSN) if (CLS[te] == k).sum() > 500})
        for k in np.unique(G[te]):
            mm = G[te] == k
            if mm.sum() > 300: test['groups'][gname(int(k))] = portfolio(te[mm], Pte[:, mm], th, 'normal')
    cid = datetime.datetime.fromtimestamp(min(C, DATA_END), datetime.timezone.utc).strftime('%Y%m%d')
    imp = sum(b.feature_importance('gain', iteration=it) for b, it in md); imp = (imp / max(imp.sum(), 1)).round(4).tolist()
    snap = dict(id=cid, cutoff=float(min(C, DATA_END)), trainEnd=float(TT[tr].max()), rows=int(len(tr)), F=F, names=meta['names'],
                long=export(*md[0]), short=export(*md[1]), th=th, imp=imp, test=test, final=final)
    txt = json.dumps(snap, separators=(',', ':'))
    open(os.path.join(OUT, f'snap_{cid}.json'), 'w').write(txt)
    index.append(dict(id=cid, cutoff=snap['cutoff'], trainEnd=snap['trainEnd'], rows=snap['rows'], test=test, final=final, size=len(txt)))
    if test: log(f'Stand {day(C)}: Test bis {day(test["end"])}: ' + '  '.join(f'{lv} {test["levels"][lv]["alle"]["ret"]*100:+.1f}% ({test["levels"][lv]["alle"]["trades"]} Tr.)' for lv in LEVELS) + f'  Halten {test["bh"]["alle"]*100:+.1f}%')
    else: log(f'Stand {day(min(C, DATA_END))} (aktuell), Bäume {md[0][1]}/{md[1][1]}, {len(txt)/1e6:.2f} MB')
    if final:
        k = va[-2000:]; pred(md, k).astype(np.float64).tofile(os.path.join(CACHE, 'chk_P.f64')); X[k].astype(np.float32).tofile(os.path.join(CACHE, 'chk_X.f32'))
        json.dump(dict(id=cid), open(os.path.join(CACHE, 'chk.json'), 'w'))
    del md
json.dump(dict(at=int(time.time()), dataEnd=DATA_END, F=F, names=meta['names'], levels=LEVELS, snaps=index), open(os.path.join(OUT, 'index.json'), 'w'), separators=(',', ':'))
log('fertig')

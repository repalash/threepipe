"""eurorack-vco: the spec's section 4 checks, from a CLI run of the geometry with measure/inspect/validate appended.

    python3 demos/eurorack-vco/check.py tmp/eurorack-vco/check-out.json
"""
import json, math, sys

r = json.load(open(sys.argv[1]))
res = r['results']
meas = [x['data'] for x in res if x.get('op') == 'measure']
bounds = {b['name']: b for b in meas[0]}
overlaps = meas[1]['overlaps']
topo = {t['name']: t for t in meas[2]}
panel = [x['data'] for x in res if x.get('op') == 'inspect'][-1]
validate = [x['data'] for x in res if x.get('op') == 'validate'][-1]

W, H, T = 60.60, 128.5, 2.0
rows = []
def check(name, got, want, tol):
    ok = all(abs(g - w) <= tol for g, w in zip(got, want))
    rows.append((name, ', '.join(f'{g:.3f}' for g in got), ', '.join(f'{w:.3f}' for w in want), f'±{tol}', 'PASS' if ok else 'FAIL'))

check('panel size', bounds['panel']['size'], [W, H, T], 0.05)

# holes: the panel's vertices round each expected centre (panel local coords are centred)
verts = panel['vertices']
cx, cy = W / 2, H / 2
def hole(x, y, r):
    ring = [v for v in verts if abs(math.hypot(v[0] + cx - x, v[1] + cy - y) - r) < 0.08]
    mx = sum(v[0] for v in ring) / len(ring) + cx
    my = sum(v[1] for v in ring) / len(ring) + cy
    rr = sum(math.hypot(v[0] + cx - mx, v[1] + cy - my) for v in ring) / len(ring)
    return mx, my, rr
for x in (7.5, 7.5 + 9 * 5.08):
    for y in (3.0, H - 3.0):
        mx, my, rr = hole(x, y, 1.6)
        check(f'mount hole ({x:.2f}, {y:.1f}) centre, Ø', [mx, my, rr * 2], [x, y, 3.2], 0.05)
check('panel holes (genus)', [topo['panel']['genus']], [15], 0)

knobs = {'knob-tune': (15.24, 100), 'knob-fine': (45.72, 100), 'knob-fm': (15.24, 74), 'knob-pw': (45.72, 74)}
for n, (x, y) in knobs.items():
    b = bounds[n]
    c = [(b['min'][i] + b['max'][i]) / 2 for i in range(2)]
    check(f'{n} centre', c, [x, y], 0.05)
    check(f'{n} Ø, height', [b['size'][0], b['size'][2]], [12.7, 16.0], 0.1)
    check(f'{n} gap above panel', [b['min'][2] - T], [1.0], 0.01)

jacks = {'jack-voct': (10.16, 40), 'jack-fmin': (30.48, 40), 'jack-pwin': (50.80, 40), 'jack-saw': (10.16, 18), 'jack-sqr': (30.48, 18), 'jack-sin': (50.80, 18)}
for n, (x, y) in jacks.items():
    b = bounds[f'{n}-nut']
    c = [(b['min'][i] + b['max'][i]) / 2 for i in range(2)]
    check(f'{n} centre', c, [x, y], 0.05)
    check(f'{n} nut Ø, thickness', [b['size'][0], b['size'][2]], [8.0, 1.5], 0.1)
    check(f'{n} nut on panel', [b['min'][2]], [T], 0.01)
for i in range(4):
    check(f'screw-{i} on panel', [bounds[f'screw-{i}']['min'][2]], [T], 0.01)
b = bounds['led']
check('led centre', [(b['min'][0] + b['max'][0]) / 2, (b['min'][1] + b['max'][1]) / 2], [30.48, 87], 0.05)

# overlaps: box overlaps of parts that pass through a panel hole are by design; anything else fails
through = ('-shaft', '-bushing', 'led', '-bore')
real = [o for o in overlaps if not (o['a'] == 'panel' and o['b'].endswith(through)) and not (o['b'] == 'panel' and o['a'].endswith(through))
        and not ({o['a'], o['b']} <= {n for n in bounds} and o['a'].split('-')[:2] == o['b'].split('-')[:2])]
rows.append(('overlaps (beyond parts through holes and a part with its own pieces)', str(len(real)), '0', '', 'PASS' if not real else 'FAIL'))

# consistent winding is also true when every face points inward: a closed outward surface encloses positive volume
inward = [n for n, t in topo.items() if t['closed'] and t['volume'] <= 0]
rows.append(('closed objects face outward (volume > 0)', f'{len(topo) - len(inward)} of {len(topo)}', 'all', '', 'PASS' if not inward else 'FAIL ' + ', '.join(inward)))

tris = sum(t['tris'] for t in topo.values())
rows.append(('triangles, LOD0', str(tris), '<= 40000', '', 'PASS' if tris <= 40000 else 'FAIL'))
rows.append(('validate', validate['verdict'], 'PASS', '', 'PASS' if validate['verdict'] == 'PASS' else 'FAIL'))
closed = [n for n, t in topo.items() if not t['closed'] or not t['consistentWinding']]
rows.append(('closed and consistently wound', f'{len(topo) - len(closed)} of {len(topo)}', 'all', '', 'PASS' if not closed else 'FAIL ' + ', '.join(closed)))

print('| Check | Got | Want | Tolerance | Result |\n| --- | --- | --- | --- | --- |')
for row in rows: print('| ' + ' | '.join(row) + ' |')
fails = [r for r in rows if not r[4].startswith('PASS')]
print(f'\n{len(rows) - len(fails)} of {len(rows)} pass')
if real: print('overlaps:', json.dumps(real)[:600])

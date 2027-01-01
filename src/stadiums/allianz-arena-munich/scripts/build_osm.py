"""Convert Overpass JSON (osm_raw.json) into a compact local-metre scene file for the Allianz Arena.
Data (c) OpenStreetMap contributors, ODbL. Origin = centre of the pitch. x = east, z = south, then turned
15.5 degrees so that the pitch's long axis lies on z, as the app lays out the bowl.

Query (overpass-api.de), around:1100,48.2188,11.6247: way[building], way[highway], way[railway], way[leisure],
way[landuse], way[natural], way[waterway], way[amenity=parking], node[natural=tree]; out tags geom.

Run from this folder:  python3 build_osm.py path/to/osm_raw.json"""
import json, math, random, sys

lat0, lon0 = 48.2188, 11.6247
OY = -0.5  # pitch centre in metres north of (lat0, lon0)
TURN = math.radians(15.5)
R = 1050

def xy(p):
    x = (p['lon'] - lon0) * 111320 * math.cos(math.radians(lat0))
    z = -((p['lat'] - lat0) * 110574 - OY)
    c, s = math.cos(TURN), math.sin(TURN)
    return round(x * c - z * s, 1), round(x * s + z * c, 1)

def in_arena(x, z):
    return abs(x) < 120 and abs(z) < 142

flat = lambda pts: [v for p in pts for v in p]
out = {'b': [], 'r': [], 'g': [], 'w': [], 'k': [], 'water': [], 't': []}

for e in json.load(open(sys.argv[1]))['elements']:
    t = e.get('tags', {})
    if e['type'] == 'node':
        if t.get('natural') == 'tree':
            x, z = xy(e)
            if math.hypot(x, z) < R and not in_arena(x, z): out['t'].append([x, z])
        continue
    g = [xy(p) for p in e.get('geometry', [])]
    if len(g) < 2 or not any(math.hypot(x, z) < R for x, z in g): continue
    ring = g[:-1] if g[0] == g[-1] else g
    area = g[0] == g[-1] and len(g) > 3
    if 'building' in t and area:
        cx = sum(p[0] for p in ring) / len(ring); cz = sum(p[1] for p in ring) / len(ring)
        if in_arena(cx, cz) or t['building'] in ('stadium', 'grandstand'): continue
        try: h = float(t['height'].split()[0])
        except (KeyError, ValueError):
            try: h = float(t['building:levels']) * 3.3
            except (KeyError, ValueError): h = 4 if t['building'] == 'roof' else 5 + random.Random(e['id']).random() * 7
        out['b'].append({'p': flat(ring), 'h': round(h, 1)})
    elif 'highway' in t and not area:
        if t.get('tunnel') == 'yes' or t['highway'] in ('proposed', 'construction'): continue
        ow = t.get('oneway') in ('yes', 'true', '1', '-1') or t['highway'] == 'motorway'
        pts = g[::-1] if t.get('oneway') == '-1' else g
        c = t['highway'].replace('_link', '')
        out['r'].append({'c': {'track': 'footway', 'path': 'footway', 'cycleway': 'footway', 'steps': 'footway'}.get(c, c),
                         'p': flat(pts), 'o': 1 if ow else 0})
    elif 'railway' in t:
        if t.get('tunnel') != 'yes' and t['railway'] in ('subway', 'rail', 'light_rail'):
            out['r'].append({'c': 'rail', 'p': flat(g)})
    elif area and in_arena(sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)):
        continue  # our own pitch and apron are drawn here; OSM's would cover them
    elif area and (t.get('natural') == 'water' or 'water' in t):
        out['water'].append({'p': flat(ring)})
    elif area and t.get('amenity') == 'parking' and t.get('parking') != 'underground':
        out['k'].append({'p': flat(ring)})
    elif area and (t.get('natural') in ('wood', 'scrub') or t.get('landuse') == 'forest'):
        out['w'].append({'p': flat(ring)})
    elif area and (t.get('leisure') in ('park', 'garden', 'playground', 'pitch', 'nature_reserve')
                   or t.get('landuse') in ('grass', 'meadow', 'recreation_ground', 'village_green')
                   or t.get('natural') in ('grassland', 'heath')):
        if t.get('leisure') != 'nature_reserve': out['g'].append({'p': flat(ring)})

json.dump(out, open('../data/osm.json', 'w'), separators=(',', ':'))
print({k: len(v) for k, v in out.items()})

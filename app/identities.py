"""Resolve source IDs to a single catalog entry without deleting the source archives."""
from collections import defaultdict
from itertools import combinations
import json
from pathlib import Path

_REVIEWED = json.loads((Path(__file__).resolve().parents[1]/"samples"/"equibase_identities.json").read_text())

from .genetics import validate_graph
from .verification import normalized_name


def catalog(horses, runners):
    nodes = {h['id']: dict(h) for h in horses}
    by_name = defaultdict(list)
    for h in nodes.values():
        by_name[normalized_name(h['name'])].append(h)
    parents = ('sire_id', 'dam_id')
    aliases = {}
    earliest = {}
    for h in horses:
        if h.get('birth_year'):
            for key in parents:
                pid = h.get(key)
                earliest[pid] = min(earliest.get(pid,9999),h['birth_year'])

    def parent(h, key):
        return normalized_name(nodes.get(h.get(key), {}).get('name'))

    def quality(h):
        return (h['id'] in runners, sum(bool(h.get(k)) for k in parents),
                bool(h.get('birth_year')), h.get('sex') != 'U', bool(h.get('featured')),
                h.get('source_id') == 'uy-studbook', h['id'])

    def match(a, b):
        if a['id'] in runners and b['id'] in runners:
            return False
        for key in ('sex', 'birth_year'):
            x, y = a.get(key), b.get(key)
            if x and y and 'U' not in (x,y) and x != y:
                return False
        for x,y in ((a,b),(b,a)):
            if (x.get('birth_year') or 0) >= earliest.get(y['id'],9999):
                return False
            if x.get('birth_year') and any((nodes.get(y.get(k),{}).get('birth_year') or 0)>=x['birth_year'] for k in parents):
                return False
        shared = 0
        for key in parents:
            x, y = parent(a,key), parent(b,key)
            if x and y:
                if x != y:
                    return False
                shared += 1
        year = a.get('birth_year') and a['birth_year'] == b.get('birth_year')
        x, y = a.get('birth_country'), b.get('birth_country')
        if x and y and x != y and shared != 2:
            return False
        # Different registries often retain only the frontier of the tree.
        if year and a.get('source_id') != b.get('source_id') and a.get('sex') == b.get('sex') != 'U':
            return True
        return shared == 2 or (shared == 1 and (year or (x and x == y) or
            'us-equibase' in (a.get('source_id'), b.get('source_id'))))

    for group in by_name.values():
        if len(group) < 2:
            continue
        # Never let a partial record bridge incompatible namesakes.
        for a in sorted(group, key=quality, reverse=True):
            if a['id'] in aliases:
                continue
            others = [b for b in group if b is not a and b['id'] not in aliases and match(a,b)]
            if not others or not all(match(b,c) for b,c in combinations(others,2)):
                continue
            for b in others:
                aliases[b['id']] = a['id']
                a['featured'] = a.get('featured') or b.get('featured')
                for key in (*parents,'birth_year','birth_country','coat','sex'):
                    if not a.get(key) or a.get(key) == 'U':
                        if b.get(key):
                            a[key] = b[key]
                a.setdefault('other_records', []).append({k:b.get(k) for k in ('id','source_url','country')})

    # Individually reviewed Equibase sire references do not carry a birth year.
    for ident,ref in _REVIEWED.items():
        target = aliases.get(ref['target'],ref['target'])
        a,b = nodes.get(ident), nodes.get(target)
        if not a or not b or ident in aliases or ident in runners:
            continue
        if normalized_name(a['name']) != ref['name'] or normalized_name(b['name']) != ref['name']:
            continue
        if b.get('birth_year') != ref['year'] or a.get('birth_year') or a.get('dam_id') or a.get('sire_id'):
            continue
        if a.get('sex') != b.get('sex') or a.get('sex') != 'M':
            continue
        if b['birth_year'] >= earliest.get(ident,9999):
            continue
        aliases[ident] = target
        b.setdefault('other_records', []).append({k:a.get(k) for k in ('id','source_url','country')})
    rows = []
    for ident,h in nodes.items():
        if ident in aliases:
            continue
        for key in parents:
            if h.get(key) in aliases:
                h[key] = aliases[h[key]]
        rows.append(h)
    validate_graph(rows)
    return rows, aliases

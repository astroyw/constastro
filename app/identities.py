"""Resolve source IDs to a single catalog entry without deleting the source archives."""
from collections import defaultdict
from itertools import combinations
import json
import re
from pathlib import Path

_REVIEWED = json.loads((Path(__file__).resolve().parents[1]/"samples"/"equibase_identities.json").read_text())

from .genetics import validate_graph
from .verification import normalized_name


def catalog(horses, runners):
    nodes = {h['id']: dict(h) for h in horses}
    horses = list(nodes.values())

    def name_key(name):
        return re.sub(r"[^A-Z0-9]", "", normalized_name(name))
    by_name = defaultdict(list)
    for h in nodes.values():
        key = name_key(h['name'])
        if key and h.get('source_id') in ('ar-studbook','uy-studbook','us-equibase','hk-jockeyclub','jp-netkeiba'):
            by_name[key].append(h)
    parents = ('sire_id', 'dam_id')
    aliases = {}
    earliest = {}
    for h in horses:
        if h.get('birth_year'):
            for key in parents:
                pid = h.get(key)
                earliest[pid] = min(earliest.get(pid,9999),h['birth_year'])

    def parent(h, key):
        return name_key(nodes.get(h.get(key), {}).get('name'))

    def base_name(h):
        name = normalized_name(h['name'])
        return name_key(re.sub(r'\s+(?:II|III|IV|\(\d+\)|\([A-Z]{2,3})$', '', name))

    def registry_equivalent(a,b):
        # Some historical imports used the registry's country as birthplace.
        # Only tolerate this or an appended numeral with independent family evidence.
        if {a.get('source_id'),b.get('source_id')} != {'ar-studbook','uy-studbook'}:
            return False
        if not a.get('birth_year') or a['birth_year']!=b.get('birth_year'):
            return False
        if a.get('sex') not in ('M','H','C') or a['sex']!=b.get('sex'):
            return False
        exact = 0
        for k in parents:
            left, right = nodes.get(a.get(k)), nodes.get(b.get(k))
            if not left or not right:
                return False
            if parent(a,k)==parent(b,k):
                exact += 1
                continue
            if left.get('birth_year') and right.get('birth_year') and left['birth_year']!=right['birth_year']:
                return False
            if not base_name(left) or base_name(left)!=base_name(right):
                return False
        return exact >= 1

    # A matching child with both parents documented connects sparse ancestor records.
    linked = set()
    for group in by_name.values():
        for a,b in combinations(group,2):
            if not a.get('birth_year') or a['birth_year'] != b.get('birth_year'):
                continue
            if a.get('sex') != b.get('sex') or a.get('source_id') == b.get('source_id'):
                continue
            if all(parent(a,k) and parent(a,k)==parent(b,k) for k in parents):
                for k in parents:
                    linked.add(frozenset((a[k],b[k])))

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
        if registry_equivalent(a,b):
            return True
        shared = 0
        for key in parents:
            x, y = parent(a,key), parent(b,key)
            if x and y:
                if x != y:
                    return False
                shared += 1
        year = a.get('birth_year') and a['birth_year'] == b.get('birth_year')
        x, y = a.get('birth_country'), b.get('birth_country')
        if frozenset((a['id'],b['id'])) in linked:
            return True
        if x and y and x != y:
            return False
        # Different registries often retain only the frontier of the tree.
        if year and a.get('sex') == b.get('sex') != 'U' and (
            a.get('source_id') != b.get('source_id') or shared or
            (not any(a.get(k) for k in parents)) != (not any(b.get(k) for k in parents))
        ):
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
            if any(match(b,c) for b in others for c in group
                   if c is not a and c not in others and c['id'] not in aliases):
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

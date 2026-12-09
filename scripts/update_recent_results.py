"""Refresh recent official meetings for the horses already in Linaje."""
import json
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urljoin
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import db, uruguay
from app.argentina import campaign_report, parse_campaign, parse_profile
from app.campaigns import parse_maronas_campaign, verify_identity
from app.scraper import ScrapeError, fetch_public, fetch_public_json, source_by_id
from app.verification import normalized_name
from scripts.collect_campaigns import archive, safe_save


def argentina(start, end, nodes):
    base = 'https://www.studbook.org.ar'
    source = source_by_id('ar-studbook')
    def page(url):
        return BeautifulSoup(fetch_public(url, source), 'html.parser')
    calendar = page(base + '/reuniones')
    meetings = set()
    profiles = {}
    def collect_links(document):
        for link in document.select('a[href*="/reuniones/detalle/"]'):
            path = link['href']
            match = re.search(r'/detalle/\d+/(\d{8})', path)
            if match and start.strftime('%Y%m%d') <= match[1] <= end.strftime('%Y%m%d'):
                meetings.add(urljoin(base, path))
    collect_links(calendar)
    if not meetings:
        raise ValueError('Sin reuniones verificables en el calendario argentino')
    visited = set()
    while meetings - visited:
        url = min(meetings - visited)
        document = page(url)
        visited.add(url)
        collect_links(document)
        for row in document.select('table.data tbody tr'):
            link = row.select_one('a[href*="/ejemplares/perfil/"]')
            if not link:
                continue
            match = re.search(r'/perfil/(\d+)', link['href'])
            if match and 'ar-studbook:' + match[1] in nodes:
                profiles['ar-studbook:' + match[1]] = urljoin(base, link['href'])
    for ident, url in profiles.items():
        html = fetch_public(url, source)
        horse = next(h for h in parse_profile(html, url, max_generations=1, allow_missing_ids=True) if h['id'] == ident)
        if normalized_name(horse['name']) != normalized_name(nodes[ident]['name']):
            continue
        results = parse_campaign(html, url, quarantine_conflicts=True)
        safe_save(results)
        db.save_campaign_review(ident, source['id'], campaign_report(html, url, results))


def maronas(start, end, nodes):
    source = source_by_id('uy-maronas')
    def request(method, **fields):
        return fetch_public_json(uruguay.MARONAS_API + method, source, payload={**fields, 'sessionInfo': None})
    by_name = defaultdict(list)
    for horse in nodes.values():
        by_name[normalized_name(horse['name'])].append(horse)
    candidates = {}
    until = end.isoformat() + 'T23:59:59'
    for track in uruguay.TRACKS:
        races = request('GetRaces', raceTrackId=track, ordinalFrom=1, ordinalTo=50,
                        **{'from': start.isoformat() + 'T00:00:00', 'to': until})
        for race in races:
            if race.get('StatusId') != 6 or not race.get('Result'):
                continue
            day = race['RacingDate']['Date'][:10]
            for runner in request('GetRaceParticipants', raceTrackId=track, date=day+'T00:00:00', ordinal=race['Number']):
                horse = runner['Horse']
                name = normalized_name(horse['Name'])
                if name in by_name:
                    candidates[horse['Id']] = by_name[name]
    for remote, possible in candidates.items():
        card = request('GetHorseCard', horseId=remote, toDateTime=until, withPerformances=True)
        matches = []
        for horse in possible:
            try:
                verify_identity(horse, card['Horse'], nodes)
                matches.append(horse)
            except ScrapeError:
                continue
        if len(matches) == 1:
            horse = matches[0]
            results, review = parse_maronas_campaign(card, horse, remote, nodes)
            safe_save(results)
            db.save_campaign_review(horse['id'], source['id'], review)


if __name__ == '__main__':
    nodes = {h['id']: h for h in db.horse_rows(False)}
    status_path = ROOT / 'samples' / 'results_sync.json'
    status = json.loads(status_path.read_text()) if status_path.exists() else {}
    today = datetime.now(ZoneInfo('America/Montevideo')).date()
    for name, update in [('Argentina', argentina), ('Maroñas', maronas)]:
        entry = status.setdefault(name, {})
        try:
            previous = datetime.fromisoformat(entry.get('success', today.isoformat())).date()
            update(min(previous, today) - timedelta(days=7), today, nodes)
            entry.update(success=db.now(), status='Actualizado')
        except Exception as error:
            print(name, error, flush=True)
            entry['status'] = 'Consulta pendiente'
    status_path.write_text(json.dumps(status, ensure_ascii=False, indent=2))
    archive()

"""Exercise source-scoped careers, details, filtering and mobile in the real build."""
import asyncio,json,os
from collections import Counter
from pathlib import Path
from playwright.async_api import async_playwright

async def main():
    data=json.loads(Path('dist/data/site.json').read_text())
    counts=Counter(r.get('horse_id') for r in data['results'])
    nodes={h['id']:h for h in data['horses']['real']}
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True,executable_path='/usr/bin/chromium')
        page=await browser.new_page(viewport={'width':1440,'height':1000});errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        await page.goto(os.environ.get('STATIC_SITE_URL','http://127.0.0.1:8083')+'/#caballos')
        async def open_horse(ident):
            await page.locator('#horse-search').fill(nodes[ident]['name'])
            await page.locator('#horse-search').press('Escape')
            await page.locator(f'button.horse-name-button[data-horse="{ident}"]').click()
            await page.locator('#horse-dialog[open] [data-campaign]').wait_for()
        await open_horse('ar-studbook:428095')
        rows=[r for r in data['results'] if r.get('horse_id')=='ar-studbook:428095']
        summary=page.locator('[data-overview]')
        expected_counts=[len(rows),*(sum(r['position']==n for r in rows) for n in (1,2,3))]
        assert [int(v) for v in await summary.locator('.profile-figures dd').all_inner_texts()]==expected_counts
        assert await summary.locator('time').get_attribute('datetime')==max(r['date'] for r in rows)
        parent=summary.locator('[data-pedigree-horse]').first
        parent_id=await parent.get_attribute('data-pedigree-horse')
        await parent.click()
        await page.locator('#horse-title').filter(has_text=nodes[parent_id]['name']).wait_for()
        await page.locator('[data-profile-back]').click()
        await page.locator('#horse-title').filter(has_text='ACENTO FINAL').wait_for()
        assert await parent.evaluate('el=>document.activeElement===el')
        panel=page.locator('[data-campaign]')
        await page.locator('nav [data-jump="campaign"]').click()
        distances=panel.locator('[data-campaign-distance]')
        surfaces=panel.locator('[data-campaign-surface]')
        one=next(r for r in rows if r['surface'] and r['distance'])
        await distances.select_option(str(one['distance']))
        await surfaces.select_option(one['surface'])
        expected_filtered=sum(r['surface']==one['surface'] and r['distance']==one['distance'] for r in rows)
        assert await panel.locator('tbody tr').count()==min(20,expected_filtered)
        await distances.select_option('')
        await surfaces.select_option('')
        assert 'Completa en esta fuente' in await panel.inner_text()
        assert 'Solo carreras oficiales de Argentina' in await panel.inner_text()
        assert await panel.locator('tbody tr').count()==min(20,counts['ar-studbook:428095'])
        first=panel.locator('tbody tr').first
        assert 'Césped' in await first.inner_text()
        await first.locator('summary').click()
        assert 'Tiempo del ganador' in await first.inner_text()
        assert 'Entrenador' in await first.inner_text()
        assert 'Premios publicados (ARS)' in await first.inner_text()
        assert await first.locator('a[href^="https://www.youtube.com/"]').count()==1
        await panel.locator('[data-campaign-year]').select_option('2025')
        expected=sum(r.get('horse_id')=='ar-studbook:428095' and r['date'].startswith('2025') for r in data['results'])
        assert await panel.locator('tbody tr').count()==expected
        await page.locator('#close-horse').click()
        long_id=next(i for i,n in counts.items() if i in nodes and n>20)
        await open_horse(long_id);assert await panel.locator('tbody tr').count()==20
        before=await panel.locator('tbody tr').first.inner_text()
        await panel.locator('[data-campaign-next]').click()
        assert before!=await panel.locator('tbody tr').first.inner_text()
        await page.locator('#close-horse').click()
        await open_horse('uy-studbook:103227')
        assert '7 actuaciones recuperadas / 7 declaradas' in await panel.inner_text()
        await panel.locator('summary').first.click()
        assert 'Tiempo individual oficial' in await panel.inner_text()
        assert 'de 8 participantes' in await panel.inner_text()
        await page.set_viewport_size({'width':320,'height':700})
        await page.locator('nav [data-jump="campaign"]').click()
        assert await page.locator('#close-horse').evaluate('el=>el.getBoundingClientRect().top>=0')
        assert await panel.locator('.campaign-table').evaluate('el=>el.getBoundingClientRect().width<=innerWidth')
        assert await panel.locator('tbody tr').first.locator('td').nth(3).is_visible()
        assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        await page.screenshot(path='exports/campanas-actual.png',full_page=True)
        await page.locator('#close-horse').click()
        await open_horse('ar-studbook:428095')
        await page.locator('nav [data-jump="pedigree"]').click()
        await page.locator('[data-generation-choice="3"]').click()
        assert await page.locator('.pedigree-node:visible').count()==8
        ancestor=page.locator('button.pedigree-node:visible').first
        ancestor_id=await ancestor.get_attribute('data-pedigree-horse')
        await ancestor.click()
        await page.locator('#horse-title').filter(has_text=nodes[ancestor_id]['name']).wait_for()
        await page.locator('[data-profile-back]').click()
        await page.locator('#horse-title').filter(has_text='ACENTO FINAL').wait_for()
        assert await page.locator('[data-generation-choice="3"]').get_attribute('aria-pressed')=='true'
        assert await ancestor.evaluate('el=>el===document.activeElement')
        await page.locator('#close-horse').click()
        await open_horse('uy-studbook:38571')
        review=page.locator('details').filter(has=page.locator('summary',has_text='Ampliación documentada'))
        await review.locator('summary').click()
        assert 'Uruguay publica 1939 y Argentina 1930' in await review.inner_text()
        assert await review.locator('a[href^="https:"]').count()==4
        assert not errors,errors
        await browser.close()
        print('PASS: source totals, race details and citations, turf, years, pagination, Uruguay individual times, disputed pedigree date, mobile.')

if __name__=='__main__':asyncio.run(main())

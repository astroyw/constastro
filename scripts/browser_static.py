"""Verify the Netlify edition on a plain file server, with no Python API."""
import asyncio
import io
import json
import os
from pathlib import Path
import sys

from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from app.genetics import analyze

BASE=os.environ.get('STATIC_SITE_URL','http://127.0.0.1:8080')


async def main():
    data=json.loads((ROOT/'dist'/'data'/'site.json').read_text())
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True,executable_path='/usr/bin/chromium')
        page=await browser.new_page(viewport={'width':1440,'height':1100})
        errors=[];requests=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url))
        await page.goto(BASE+'/#inicio')
        await page.locator('.stats-grid').wait_for()
        assert str(len(data['horses']['real'])) in (await page.locator('.stat .number').first.inner_text()).replace('.','')
        summary=data['stats']['real']['historical_review']
        await page.locator('.coverage-details summary').click()
        assert f"{summary['complete']} tienen todas sus ramas documentadas" in await page.locator('#historical-review-summary').inner_text()
        await page.screenshot(path=str(ROOT/'exports'/'previsualizacion-actual.png'),full_page=True)
        await page.goto(BASE+'/#rankings')
        for ident,count in (('equibase-200',200),('arg-100',100),('uru-100',100)):
            await page.locator(f'[data-ranking="{ident}"]').click()
            await page.locator('#ranking-rows').wait_for()
            assert await page.locator('#ranking-rows tr').count()==count
        await page.get_by_role('button',name='PLUTO',exact=True).click()
        await page.locator('#horse-title').filter(has_text='PLUTO').wait_for()
        assert await page.locator('.pedigree-node').count()==14
        assert await page.locator('.pedigree-node.unknown').count()==0
        await page.keyboard.press('Escape')
        await page.locator('[data-ranking="bra-100"]').click()
        await page.locator('#ranking-detail .empty-state').wait_for()
        await page.locator('[data-ranking="equibase-200"]').click()
        await page.locator('#ranking-search').fill('Invasor')
        await page.locator('#ranking-rows .horse-name-button').filter(has_text='Invasor').click()
        await page.locator('#horse-dialog[open]').wait_for()
        assert 'CANDY STRIPES' in await page.locator('.profile-parents').inner_text()
        assert '7.804.070' in await page.locator('#horse-dialog').inner_text()
        assert await page.locator('.profile-figures dd').all_inner_texts()==['5','5','0','0']
        assert '2.722.545' in await page.locator('[data-maronas-summary]').inner_text()
        assert not await page.locator('[data-campaign-rows]').count()
        await page.keyboard.press('Escape')
        await page.goto(BASE+'/#caballos')
        await page.locator('.pagination').wait_for()
        assert await page.locator('#main .horse-table tbody tr').count()==50
        for name,starts,wins in [('ROMANTIC WARRIOR',31,24),('GOLDEN SIXTY',31,26),('KA YING RISING',27,24),('VICTOR THE WINNER',41,9),('EQUINOX',9,7),('VOYAGE BUBBLE',35,12)]:
            await page.locator('#horse-search').fill(name)
            await page.locator('#horse-search').press('Escape')
            await page.locator('.catalog-list .horse-name-button').click()
            await page.locator('#horse-dialog[open]').wait_for()
            assert (await page.locator('.profile-figures dd').all_inner_texts())[:2]==[str(starts),str(wins)]
            scope = await page.locator('[data-campaign]').inner_text()
            if name=='EQUINOX':
                assert 'Japan Cup' in scope and 'Netkeiba' in scope
                assert 'KITASAN BLACK' in await page.locator('.profile-parents').inner_text()
                assert 'CHATEAU BLANCHE' in await page.locator('.profile-parents').inner_text()
            elif name=='VOYAGE BUBBLE':
                assert '35 actuaciones recuperadas / 36' in scope
            else:
                assert 'Completa en esta fuente' in scope
            if name=='ROMANTIC WARRIOR':
                assert 'FOLK MELODY' in await page.locator('.profile-parents').inner_text()
                assert 'ACCLAMATION' in await page.locator('.profile-parents').inner_text()
            await page.keyboard.press('Escape')
        await page.locator('#horse-search').fill('Electric Mud')
        await page.locator('#horse-search').press('Escape')  # Close suggestions before choosing the table row.
        await page.get_by_role('button',name='ELECTRIC MUD',exact=True).click()
        await page.locator('#horse-title').filter(has_text='ELECTRIC MUD').wait_for()
        assert await page.locator('.pedigree-node.unknown').count()==0
        await page.keyboard.press('Escape')
        await page.goto(BASE+'/#compatibilidad')
        await page.locator('#sire').select_option('uy-studbook:49882')
        dams=await page.locator('#dam option').evaluate_all('(items)=>items.map(e=>e.value).filter(Boolean)')
        await page.locator('#dam').select_option(dams[0])
        expected=analyze('uy-studbook:49882',dams[0],data['horses']['real'])
        await page.get_by_role('button',name='Evaluar cruce').click()
        await page.locator('.coefficient').wait_for()
        text=(await page.locator('.coefficient').inner_text()).replace('%','').replace(',','.').strip()
        assert abs(float(text)-expected['coefficient'])<0.0001
        await page.goto(BASE+'/#resultados')
        await page.locator('.result-panel').first.wait_for()
        assert await page.locator('.result-panel tbody tr').count()==sum(r['country']=='URU' for r in data['results'])
        await page.locator('#result-date').fill('2026-10-18')
        expected_count=sum(r['country']=='URU' and r['date']=='2026-10-18' for r in data['results'])
        await page.wait_for_function("n=>document.querySelectorAll('.result-panel tbody tr').length===n",arg=expected_count)
        handicap=page.locator('.result-panel').filter(has_text='ROGELIO RODRIGUEZ')
        assert 'Clasificación completa' in await handicap.inner_text()
        assert await handicap.locator('[data-real-horse]').count()==6
        assert 'RaceResult?RaceTrackId=1' in await handicap.locator('.result-race-header a').get_attribute('href')
        await handicap.get_by_role('button',name='SETTE BRAVO',exact=True).click()
        await page.locator('#horse-dialog[open] [data-campaign]').wait_for()
        assert await page.locator('.pedigree-node.unknown').count()==0
        starts=sum(r['horse_id']=='uy-studbook:97560' for r in data['results'])
        assert int(await page.locator('.profile-figures dd').first.inner_text())==starts
        await page.keyboard.press('Escape')
        await page.locator('#result-date').fill('1900-01-01')
        await page.locator('#results-content .empty-state').wait_for()
        await page.goto(BASE+'/#datos')
        await page.get_by_role('heading',name='Registros disponibles').wait_for()
        assert await page.locator('form').count()==1  # Global search only; no import forms.
        async with page.expect_download() as download_info:
            await page.get_by_role('link',name='Descargar Excel completo',exact=True).click()
        download=await download_info.value
        assert download.suggested_filename=='Linaje_pedigrees.xlsx'
        from openpyxl import load_workbook
        workbook=load_workbook(io.BytesIO(Path(await download.path()).read_bytes()),read_only=True)
        assert sum(1 for _ in workbook['Caballos'].rows)==len(data['horses']['real'])+1
        assert sum(1 for _ in workbook['Ganancias'].rows)==401
        assert 'Ramas pendientes' in workbook.sheetnames
        assert sum(1 for _ in workbook['Ramas pendientes'].rows)>1
        workbook.close()
        await page.locator('#theme-toggle').click()
        await page.get_by_role('button',name='Modo claro').wait_for()
        await page.goto(BASE+'/#fuentes')
        await page.locator('.source-card').first.wait_for()
        assert 'PedigreeQuery' in await page.locator('.reference-check').inner_text()
        await page.set_viewport_size({'width':390,'height':844})
        await page.goto(BASE+'/#rankings')
        await page.locator('#ranking-rows').wait_for()
        assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        await page.screenshot(path=str(ROOT/'exports'/'netlify-mobile.png'))
        assert not errors,errors
        assert not [url for url in requests if '/api/' in url],requests
        assert len([url for url in requests if '/data/site.json' in url])==(0 if await page.locator('#linaje-data').count() else 1)
        await browser.close()
        print('PASS: Netlify edition, expanded records, 400 positions, 14 ancestors, Wright parity, results, Excel and theme switch, mobile, no backend requests.')


if __name__=='__main__':asyncio.run(main())

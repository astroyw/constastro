"""Real dataset/browser checks for historical ancestry, source comparison and mobile."""
import asyncio,json,os
from pathlib import Path
from playwright.async_api import async_playwright

async def main():
 data=json.loads(Path('dist/data/site.json').read_text());nodes={h['id']:h for h in data['horses']['real']}
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True,executable_path='/usr/bin/chromium')
  page=await browser.new_page(viewport={'width':1440,'height':1000});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  await page.goto(os.environ.get('STATIC_SITE_URL','http://127.0.0.1:8083')+'/#compatibilidad')
  await page.locator('#sire-search').wait_for()
  await page.locator('#global-search').fill('INVASOR')
  options=page.locator('#global-search-options [role=option]')
  names=await options.locator('strong').all_inner_texts()
  assert [n for n in names if n.upper().startswith('INVASOR')]==['INVASOR (ARG)']
  assert await page.locator('#sire option[value="equibase:T:6939800"]').count()==0
  assert await page.locator('#sire option[value="uy-studbook:49882"]').count()==1
  await options.filter(has_text='uy-studbook:49882').click()
  assert '7.804.070' in await page.locator('#horse-dialog').inner_text()
  await page.locator('#horse-dialog[open]').wait_for()
  await page.locator('.historic-details > summary').click()
  assert 'Ampliación pendiente' in await page.locator('.historic-details').inner_text()
  await page.locator('.history-pending').check()
  assert await page.locator('.historic-details tbody tr').count()>0
  assert 'Sin enlaces directos pendientes' not in await page.locator('.historic-details tbody').inner_text()
  await page.locator('.history-pending').uncheck()
  await page.locator('.history-search').fill('nearco')
  await page.locator('[data-history-id="uy-studbook:8781"]').click()
  await page.locator('#horse-title').filter(has_text='NEARCO').wait_for()
  assert 'Coincidencia documental parcial' in await page.locator('.verification-panel').inner_text()
  assert 'árbol completo' in await page.locator('.verification-panel').inner_text()
  assert await page.locator('.verification-panel a').count()>=1
  await page.locator('.historic-details > summary').click()
  assert 'Todas las ramas' in await page.locator('.historic-details').inner_text()
  await page.locator('[data-profile-back]').click()
  await page.locator('#horse-title').filter(has_text='INVASOR').wait_for()
  assert await page.locator('.history-search').input_value()=='nearco'
  assert await page.locator('[data-history-id="uy-studbook:8781"]').evaluate('el=>el===document.activeElement')
  await page.set_viewport_size({'width':390,'height':844})
  assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  await page.screenshot(path='exports/pedigree-historico-mobile.png',full_page=True)
  await page.keyboard.press('Escape')
  leaf=next(h for h in nodes.values() if not h.get('sire_id') and not h.get('dam_id') and (not h.get('birth_year') or h['birth_year']>1935) and len(h['name'])>=3)
  await page.goto(os.environ.get('STATIC_SITE_URL','http://127.0.0.1:8083')+'/#caballos')
  await page.locator('#horse-search').fill(leaf['name'])
  await page.locator('#horse-search-options [role=option]').filter(has_text=leaf['id']).first.click()
  await page.locator('#horse-dialog[open]').wait_for()
  await page.locator('.historic-details > summary').click()
  await page.locator('.history-pending').check()
  assert 'Caballo consultado' in await page.locator('.historic-details tbody').inner_text()
  assert 'Padre y Madre' in await page.locator('.historic-details tbody').inner_text()
  assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert not errors,errors
  await browser.close()
 print('PASS: historical search, pending-branch filter including root, clickable Nearco, honest partial source verification, 1935 cutoff and mobile layout.')

if __name__=='__main__':asyncio.run(main())

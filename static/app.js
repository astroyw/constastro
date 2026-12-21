import {bindCampaign} from './campaign.js';
import {horseProfile} from './horse-profile.js';
import {bindHistory} from './ancestry.js';
import {suggest} from './autocomplete.js';
import {crossForm, bindCrossForm, selectCrossParent} from './crosses.js';
import {exportURL} from './downloads.js';
import {uruguayPanel,bindUruguay} from './uruguay.js';
import {rankingsPage,bindRankings} from './rankings.js';
import {icon, esc, safeURL, dateFormat} from './ui.js';
import {ambiguousIds, catalogFilters, horseTable, catalogPage, bindCatalog} from './catalog.js';
const state={readOnly:false,demo:false,countries:[],sources:[],horses:[],stats:{},country:'URU',catalog:catalogFilters(),horseMap:new Map(),sourceCountry:'',route:'inicio',request:0,resultsRequest:0,loadRequest:0,horseRequest:0};
const $=(s)=>document.querySelector(s);
const main=$('#main');
const navigation=[['inicio','dashboard','Inicio'],['caballos','horse','Caballos'],['resultados','trophy','Resultados'],['compatibilidad','dna','Cruces'],['rankings','globe','Rankings'],['divider'],['datos','database','Base de datos'],['fuentes','globe','Fuentes oficiales']];
$('#nav').innerHTML=navigation.map(([route,i,name])=>route==='divider'?'<div class="nav-divider"></div>':`<a class="nav-link" href="#${route}" data-route="${route}">${icon(i)}${name}</a>`).join('');
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
let toastTimer;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),4500)}
async function api(path,options){if(globalThis.LINAJE_STATIC)return (await import('./snapshot-api.js')).api(path,options);const r=await fetch(path,{...options,headers:{'Content-Type':'application/json',...options?.headers}});let data;try{data=await r.json()}catch{throw new Error('No se pudo leer la respuesta del servidor.')}if(!r.ok){const d=data.detail;throw new Error(Array.isArray(d)?d.map(x=>`${x.loc.slice(1).join('.')}: ${x.msg}`).join(' · '):d||'No se pudo completar la consulta.')}return data}
async function load(demo=state.demo){
  const request=++state.loadRequest;
  const {countries,sources,horses,stats,config}=await api(`/api/bootstrap?demo=${demo}`);
  if(request!==state.loadRequest)return false;
  const campaigns = new Map(stats.campaign_index.map(record => [record.horse_id, record]));
  Object.assign(state,{demo,countries,sources,horses,stats,campaigns,ambiguous:ambiguousIds(horses),readOnly:config.read_only,referenceChecks:config.reference_checks||[],horseMap:new Map(horses.map(h=>[h.id,h]))});
  return true;
}
function modeBanner(){return state.demo?`<div class="demo-banner">${icon('info')}<span><strong>Modo de demostración.</strong> Todos los caballos de este modo son ficticios; no provienen de un stud book.</span><button data-action="real-mode">Ir a datos reales</button></div>`:''}
function intro(title,description='',action=''){return `<section class="page-intro"><div><h1>${title}</h1>${description ? `<p>${description}</p>` : ''}</div>${action}</section>${modeBanner()}`}
function empty(i,title,text,action=''){return `<div class="empty-state"><div class="empty-icon">${icon(i)}</div><h3>${title}</h3><p>${text}</p>${action}</div>`}
function countryOptions(selected='',all=true){return `${all?'<option value="">Todos los países</option>':''}${state.countries.map(c=>`<option value="${c.code}" ${selected===c.code?'selected':''}>${c.flag} ${c.name}</option>`).join('')}`}
function countryStrip(selected='URU'){return `<div class="country-strip">${state.countries.map(c=>`<button class="country-chip ${selected===c.code?'selected':''}" data-country="${c.code}"><span class="flag">${c.flag}</span>${c.name}${selected===c.code?'<span class="small-dot"></span>':''}</button>`).join('')}</div>`}
function recentStarts(rows) {
  if (!rows.length) return '<p class="section-description">Todavía no hay actuaciones registradas.</p>';
  return `<div class="table-scroll"><table class="horse-table recent-starts">
    <thead><tr><th>Caballo y carrera</th><th>Hipódromo</th><th>Fecha</th><th>Puesto</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${r.horse_id
      ? `<button class="horse-name-button" data-horse="${esc(r.horse_id)}" data-open-section="campaign">${esc(r.horse_name)}</button>`
      : `<strong>${esc(r.horse_name)}</strong>`}<small>${esc(r.race_name)}</small></td>
      <td>${esc(r.track)}</td><td><time datetime="${esc(r.date)}">${esc(dateFormat(r.date))}</time></td>
      <td><span class="finish-place">${r.position ? esc(r.position)+'º' : esc(r.finish_status||'S/d')}</span></td></tr>`).join('')}</tbody>
  </table></div>`;
}

function home() {
  const s = state.stats;
  const featured = state.horses.filter(h => h.featured).sort((a,b) => (b.country === 'URU') - (a.country === 'URU')).slice(0,4);
  const history = s.historical_review, campaign = s.campaign_summary;
  const totals = [
    [s.horses, 'Caballos registrados', 'horse', 'caballos', 'all'],
    [s.results, 'Actuaciones registradas', 'trophy', 'resultados', ''],
    [(campaign?.with_starts ?? 0) + (campaign?.summary_only ?? 0), 'Caballos con campaña registrada', 'dashboard', 'caballos', 'campaign'],
    [s.complete_pedigrees, 'Pedigrees completos a 3 generaciones', 'tree', 'caballos', 'pedigree']
  ];
  return `<section class="lookup"><img class="lookup-art" src="static/horse-art.svg" alt="">
    <div class="lookup-content"><h1>Consulta de caballos</h1>
    <form id="lookup-form" role="search"><label for="lookup-name">Buscá un ejemplar para ver su campaña y su pedigree.</label>
    <div class="lookup-field">${icon('search')}<input type="text" id="lookup-name" enterkeyhint="search" placeholder="Nombre del caballo"><button type="submit" class="button lime">Buscar</button></div></form>
    <a class="lookup-link" data-catalog="all" href="#caballos">Ver catálogo completo ${icon('arrow')}</a></div></section>
    <section class="stats-grid overview-stats" aria-label="Cobertura de la base">${totals.map(([value,label,i,route,preset]) => `<a class="stat" href="#${route}" ${preset ? `data-catalog="${preset}"` : ''}><span class="stat-icon">${icon(i)}</span><span class="number">${Number(value).toLocaleString('es-UY')}</span><span class="label">${label}</span></a>`).join('')}</section>
    <div class="dashboard-grid"><section class="panel"><div class="panel-header"><h2>Últimas actuaciones registradas</h2><a class="button text" href="#resultados">Resultados ${icon('arrow')}</a></div>
    ${recentStarts(s.recent_starts || [])}</section>
    <aside class="pairing-card"><div class="cross-symbol">${icon('dna')}</div><h2>Evaluación de cruces</h2>
    <p>Evaluá un cruce o compará dos padrillos o dos yeguas por parentesco y campaña familiar.</p>
    <a class="button primary" href="#compatibilidad">Evaluar un cruce ${icon('arrow')}</a></aside></div>
    <section class="panel home-section"><div class="panel-header"><h2>Caballos destacados</h2><a class="button text" data-catalog="all" href="#caballos">Ver todos ${icon('arrow')}</a></div>
    ${featured.length ? horseTable(featured,state) : empty('horse','Sin caballos destacados','Consultá los registros disponibles.', '<a class="button light" href="#datos">Ver base de datos</a>')}</section>
    <section class="coverage-section"><div class="section-top"><h2>Resultados por país</h2><a href="#fuentes">Consultar fuentes ${icon('arrow')}</a></div>${countryStrip('')}</section>
    <details class="coverage-details"><summary>Cobertura y actualización de la base</summary>
    ${history ? `<p id="historical-review-summary"><strong>Pedigrees hasta 1935.</strong> De ${history.targets} registros originales, ${history.complete} tienen todas sus ramas documentadas hasta 1935 o antes. Quedan ${history.pending} pendientes.</p>` : ''}
    ${campaign ? `<p id="campaign-review-summary"><strong>Campañas.</strong> ${campaign.statuses.complete_in_source||0} tienen el total comprobado en su fuente y ${campaign.statuses.pending||0} quedan pendientes de consulta.</p>` : ''}
    ${Object.entries(s.results_sync || {}).map(([source, entry]) => `<p>${esc(source)} · ${esc(entry.status)}${entry.success ? ' · Última consulta correcta '+esc(new Date(entry.success).toLocaleString('es-UY',{timeZone:'America/Montevideo'})) : ''}</p>`).join('')}
    <a class="text-link" href="#datos">Consultar y descargar la base ${icon('arrow')}</a></details>`;
}
function horseLibrary() {
  const download = `<a class="button light" href="${exportURL('xlsx',state.demo)}">${icon('download')} Exportar Excel</a>`;
  return intro('Catálogo de caballos','',download) + catalogPage(countryOptions());
}

function searchCatalog(query) {
  state.catalog = catalogFilters(query);
  if (state.route === 'caballos') render();
  else location.hash = 'caballos';
}
function compatible() {
  return intro('Evaluación de cruces') + crossForm(state);
}
function publicDataPage(){return `${intro('Base de datos','')}<div class="split-grid"><section class="panel form-panel"><h2>Registros disponibles</h2><div class="database-summary"><div><strong>${state.stats.horses}</strong><span>${state.demo?'Ejemplos ficticios':'Registros de caballos'}</span></div><div><strong>${state.stats.results}</strong><span>Resultados reales</span></div></div><a class="button light" href="#rankings">${icon('globe')} Explorar rankings</a> <a class="button light" href="${exportURL('json')}">${icon('download')} Descargar caballos y resultados en JSON</a></section><aside><section class="export-card">${icon('file')}<h2>Descargar en Excel</h2><p>Caballos, pedigree hasta bisabuelos, resultados, fuentes y diccionario de datos.${state.demo?'':' Incluye rankings, ganancias y monedas de origen.'}</p><a class="button primary" href="${exportURL('xlsx',state.demo)}">${icon('download')} Descargar ${state.demo?'Excel de ejemplo':'Excel completo'}</a><p class="small">${state.demo?'Contiene exclusivamente caballos ficticios.':'Las monedas y los períodos de cada fuente se conservan por separado.'}</p></section></aside></div>`}
function dataPage(){if(state.readOnly)return publicDataPage();return `${intro('Base de datos','')}<div class="split-grid"><section class="panel form-panel"><div class="import-tabs"><button class="active" data-tab="uruguay">🇺🇾 Uruguay</button><button data-tab="web">${icon('globe')} Importar desde la web</button><button data-tab="json">${icon('upload')} Cargar archivo JSON</button></div>${uruguayPanel({icon})}<div id="web-import" class="hidden"><h2>Consultar una fuente pública</h2><p class="section-description">Importador de tablas HTML con IDs o enlaces estables. Incluye un adaptador validado para fichas y campañas del Stud Book Argentino. Las demás estructuras requieren validación. No evade sesiones, CAPTCHA ni restricciones.</p><form id="scrape-form" class="form-grid"><div class="field full-width"><label for="import-source">Fuente</label><select id="import-source">${state.sources.map(s=>`<option value="${s.id}">${esc(state.countries.find(c=>c.code===s.country)?.flag)} ${esc(s.name)}</option>`).join('')}</select></div><div class="field"><label for="import-kind">Información</label><select id="import-kind"><option value="pedigree">Caballos y pedigree</option><option value="results">Resultados de una carrera</option></select></div><div class="field"><label for="import-url">URL de la ficha o tabla</label><input id="import-url" type="url" class="input" placeholder="https://…" required></div><div id="race-context" class="form-grid full-width hidden"><div class="field"><label for="import-date">Fecha de la carrera</label><input type="date" class="input" id="import-date"></div><div class="field"><label for="import-track">Hipódromo</label><input class="input" id="import-track" placeholder="Ej.: Maroñas"></div><div class="field full-width"><label for="import-race">Nombre o número de carrera</label><input class="input" id="import-race" placeholder="Ej.: Carrera 1 · Premio…"></div></div><button type="submit" class="button primary full-width">${icon('download')} Consultar e importar</button></form><div id="scrape-message" role="status"></div><div class="notice">Para Argentina, pegá la URL pública de un perfil: pedigree importa tres generaciones; resultados importa su campaña individual, que no equivale a una clasificación completa. Para Uruguay, usá la pestaña de conectores oficiales. No hay sincronización automática de todos los stud books.</div></div><div id="json-import" class="hidden"><h2>Importar registros</h2><p class="section-description">Un archivo JSON con IDs únicos y referencias a padres y madres. Se valida el árbol completo antes de guardar. La importación es atómica.</p><form id="json-form"><div class="dropzone">${icon('upload')}<h3>Elegí un archivo de registros</h3><p>Formato .json · hasta 50.000 caballos por lote</p><input type="file" id="json-file" accept=".json,application/json" aria-label="Archivo JSON para importar" required></div><pre class="code-sample">${esc(JSON.stringify({horses:[{id:'URU-REGISTRO-001',name:'Nombre del registro',country:'URU',sex:'M',birth_year:2020,sire_id:null,dam_id:null,source_url:'https://www.studbook.com.uy/'}],results:[]},null,2))}</pre><button class="button primary wide-button" type="submit">${icon('upload')} Validar e importar archivo</button></form><div id="json-message" role="status"></div><p class="subtle-note">Los progenitores deben existir en la base o venir en el mismo archivo. Los IDs de ejemplo demo- están reservados. No se vinculan homónimos de forma automática.</p></div></section><aside><section class="export-card">${icon('file')}<h2>Descargar en Excel</h2><p>Contenido del archivo</p><ul class="export-list">${['Caballos y relaciones por ID','Pedigree hasta bisabuelos, en una fila','Resultados de carreras importados',...(state.demo?[]:['Rankings, ganancias y monedas de origen']),'Fuentes, fechas y diccionario de datos','Hojas adicionales al alcanzar el límite de Excel'].map(x=>`<li>${icon('check')}${x}</li>`).join('')}</ul><a class="button primary" href="${exportURL('xlsx',state.demo)}">${icon('download')} Descargar ${state.demo?'Excel de ejemplo':'Excel completo'}</a><p class="small">${state.demo?'Este archivo contiene exclusivamente caballos ficticios. Cambiá a datos reales para exportar tus registros.':'La descarga puede tardar mientras se genera el archivo. Los datos importados no están certificados automáticamente por los organismos de origen.'}</p></section><section class="panel form-panel" style="margin-top:20px"><h3>Registros guardados</h3><div class="database-summary"><div><strong>${state.stats.horses}</strong><span>${state.demo?'Ejemplos ficticios':'Caballos guardados'}</span></div><div><strong>${state.stats.results}</strong><span>Resultados reales</span></div></div><a class="button light wide-button" href="${exportURL('json')}">${icon('database')} Respaldar caballos y resultados</a><p class="subtle-note">La base se conserva en SQLite. El JSON permite reimportar caballos y resultados. El Excel incluye además las tablas de rankings.</p></section></aside></div>`}
function sourcesPage(){let sources=state.sources.filter(s=>!state.sourceCountry||s.country===state.sourceCountry);return `${intro('Fuentes y metodología','Stud books, autoridades hípicas y registros de carreras por país.')}<div class="toolbar"><select id="source-country" aria-label="Filtrar fuentes por país">${countryOptions(state.sourceCountry)}</select><span class="count">${sources.length} fuentes en el directorio</span></div><div class="source-grid">${sources.map(s=>`<article class="source-card"><div class="source-card-top"><span class="flag">${esc(state.countries.find(c=>c.code===s.country)?.flag)}</span><div><h3>${esc(s.name)}</h3><small>${esc(state.countries.find(c=>c.code===s.country)?.name)} · ${{pedigree:'Pedigrees',results:'Resultados',both:'Pedigrees y resultados'}[s.kind]}</small></div></div><p>${esc(s.adapter)}</p>${s.latest_attempt?`<div class="last-attempt">Último intento: ${esc(dateFormat(s.latest_attempt.created_at))} · ${s.latest_attempt.status==='success'?'Importado':s.latest_attempt.status==='reachable'?'Acceso web comprobado':'Acceso pendiente'}<br>${esc(s.latest_attempt.message)}</div>`:''}<div class="source-card-bottom"><span class="tag ${s.latest_attempt?.status==='success'?'':'neutral'}">${s.latest_attempt?.status==='success'?'Importación realizada':s.latest_attempt?.status==='reachable'?'Acceso web comprobado':'Acceso pendiente'}</span><a href="${safeURL(s.url)}" target="_blank" rel="noopener noreferrer">Visitar fuente ${icon('external')}</a></div></article>`).join('')}</div>${(state.referenceChecks||[]).map(s=>`<section class="panel form-panel reference-check"><h2>${esc(s.name)} · referencia adicional</h2><p>${esc(s.message)}</p><p class="subtle-note">Comprobado: ${esc(dateFormat(s.checked_at))}. Este estado corresponde a esa consulta, no a una comprobación en vivo.</p><a href="${safeURL(s.url)}" target="_blank" rel="noopener noreferrer">Visitar ${esc(s.name)} ↗</a></section>`).join('')}<section class="panel form-panel" id="metodologia" tabindex="-1"><h2>Cómo leemos un pedigree</h2><p class="section-description" style="margin-top:12px">Cada ficha muestra 14 posiciones de ancestros: 2 padres, 4 abuelos y 8 bisabuelos. Un mismo caballo puede ocupar más de una posición. Los datos desconocidos quedan visibles y nunca se completan con estimaciones.</p><p class="subtle-note">El coeficiente de Wright usa todos los ancestros disponibles en la base. Los fundadores sin parentesco documentado se consideran no emparentados; el cálculo puede subestimar la consanguinidad cuando faltan registros. Los nombres iguales no se fusionan entre fuentes automáticamente: se necesita reconciliar sus IDs con evidencia documental.</p></section>`}
async function resultsPage(){const c=state.countries.find(c=>c.code===state.country);return `${intro('Resultados de carreras','',`<a href="#datos" class="button light">${icon('download')} ${state.readOnly?'Descargar datos':'Importar resultados'}</a>`)}<div class="results-country-strip">${countryStrip(state.country)}</div><section class="results-heading"><h2>${c.flag} ${esc(c.name)}</h2><div class="track-list">${c.tracks.map(t=>`<span class="tag neutral">${esc(t)}</span>`).join('')}</div><p class="subtle-note">La cobertura de resultados varía por hipódromo.</p></section><div class="toolbar results-filters"><select id="result-track" aria-label="Filtrar por hipódromo"><option value="">Todos los hipódromos</option>${c.tracks.map(t=>`<option>${esc(t)}</option>`).join('')}</select><input class="input" type="date" id="result-date" aria-label="Filtrar por fecha" style="width:auto"><button class="button light" id="results-reset">Limpiar filtros</button></div><div id="results-content" aria-live="polite"><div class="loading-state">Consultando resultados guardados…</div></div>`}
function timeCell(row){
  if(!row.time)return '<span class="muted">Sin registrar</span>';
  const label={winner:'Del ganador',individual:'Individual',unknown:'Tipo sin informar'}[row.time_kind||'unknown'];
  return `${esc(row.time)}<small class="time-kind">${label}</small>`;
}

async function loadResults(page = 1){
  const target=$('#results-content');if(!target)return;
  const request=++state.resultsRequest;
  const selected=state.country;
  const track=$('#result-track')?.value||'',on_date=$('#result-date')?.value||'';
  const current=()=>request===state.resultsRequest&&state.route==='resultados'&&selected===state.country&&target===$('#results-content');
  target.setAttribute('aria-busy','true');
  target.innerHTML='<p role="status">Cargando resultados…</p>';
  try{
    const {races,has_next}=await api(`/api/results?${new URLSearchParams({country:selected,track,on_date,page})}`);
    if(!current())return;
    target.innerHTML=races.length?races.map(group=>{
      const g=group.sort((a,b)=>(a.position??101)-(b.position??101)),r=g[0];
      const full=g.every(x=>x.scope==='full')&&r.field_size&&g.length===r.field_size;
      return `<section class="panel result-panel"><div class="result-race-header"><div><h3>${esc(r.race_name)}</h3><small>${esc(r.track)} · ${dateFormat(r.date)}${r.distance?' · '+r.distance+' m':''}${r.surface?' · '+esc(r.surface):''}</small></div><a class="button text" href="${safeURL(r.details?.race_url || r.source_url)}" target="_blank" rel="noopener noreferrer">Ver origen ${icon('external')}</a></div><div class="panel-foot"><span class="tag ${full?'':'neutral'}">${full?'Clasificación completa':'Posiciones parciales'}</span> ${g.length}${r.field_size?' / '+r.field_size:''} llegadas guardadas${full?'':'. Puede faltar parte de la clasificación.'}</div><div class="table-scroll"><table class="horse-table"><thead><tr><th>Puesto</th><th>Caballo</th><th>Jinete</th><th>Tiempo</th></tr></thead><tbody>${g.map(x=>`<tr><td><span class="tag">${Number.isInteger(x.position)?x.position+'º':esc(x.finish_status||'Sin puesto')}</span></td><td>${x.horse_id?`<button class="horse-name-button" data-real-horse="${esc(x.horse_id)}">${esc(x.horse_name)}</button>`:`<button class="horse-name-button" data-search-horse="${esc(x.horse_name)}" title="Buscar este nombre en tu biblioteca">${esc(x.horse_name)}</button>`}</td><td>${esc(x.jockey||'Sin registrar')}</td><td>${timeCell(x)}</td></tr>`).join('')}</tbody></table></div></section>`;
    }).join(''):`<section class="panel">${empty('trophy','Sin resultados registrados',track||on_date?'No hay resultados guardados para estos filtros.':'Todavía no hay actuaciones guardadas para este país.',`<a class="button primary" href="#datos">${state.readOnly?'Descargar datos':'Importar desde una fuente'} ${icon('arrow')}</a><a class="button light" href="#fuentes">Consultar fuentes</a>`)}</section>`;
    if(page > 1 || has_next) {
      target.insertAdjacentHTML('afterbegin', `<nav class="pagination" aria-label="Páginas de resultados">
        <button type="button" class="button light" data-results-page="${page-1}" ${page===1?'disabled':''}>Anterior</button>
        <span tabindex="-1">Página ${page}</span>
        <button type="button" class="button light" data-results-page="${page+1}" ${has_next?'':'disabled'}>Siguiente</button>
      </nav>`);
      const pagination = target.querySelector('.pagination');
      pagination.querySelectorAll('button').forEach(button=>{
        button.onclick=async()=>{
          await loadResults(Number(button.dataset.resultsPage));
          if(target.isConnected) target.querySelector('.pagination span')?.focus();
        };
      });
    }
  }catch(e){if(current())target.innerHTML=`<div class="error-message">${esc(e.message)}</div>`}
  finally{if(current())target.removeAttribute('aria-busy')}
}
async function render(){const id=++state.request;const route=location.hash.replace('#','').split('?')[0]||'inicio';state.route=navigation.some(x=>x[0]===route)?route:'inicio';document.querySelectorAll('[data-route]').forEach(el=>el.classList.toggle('active',el.dataset.route===state.route));$('#breadcrumb-current').textContent=navigation.find(x=>x[0]===state.route)?.[2]||'Panorama';$('#sidebar').classList.remove('open');$('#mobile-menu').setAttribute('aria-expanded','false');const pages={inicio:home,caballos:horseLibrary,compatibilidad:compatible,datos:dataPage,fuentes:sourcesPage,resultados:resultsPage,rankings:()=>rankingsPage({intro,icon})};const html=await pages[state.route]();if(id!==state.request)return;main.innerHTML=html;bindPage();if(state.route==='fuentes' && location.hash==='#fuentes?metodologia')$('#metodologia').focus();if(state.route==='resultados')loadResults();if(state.route==='rankings')bindRankings({api,esc,safeURL,icon});document.title=`${navigation.find(x=>x[0]===state.route)?.[2]} · Linaje`}
async function openHorse(id, real=false, section=null, trail=[], restore=null) {
  const request = ++state.horseRequest;
  const {route, demo} = state;
  try {
    const data = await api(`/api/horses/${encodeURIComponent(id)}?demo=${real ? false : demo}`);
    if (request !== state.horseRequest || route !== state.route || demo !== state.demo) return;
    const h = data.horse, dialog = $('#horse-dialog');
    dialog.innerHTML = horseProfile(data, trail.at(-1), {esc, safeURL, dateFormat, icon});
    const content = dialog.querySelector('.dialog-content');
    const visit = (next, from, history) => {
      if (next === id) return;
      const entry = {id, name:h.name, section:from, child:next, history, generation:content.querySelector('[data-pedigree]').dataset.generation};
      openHorse(next, real, null, [...trail, entry]);
    };
    bindCampaign(dialog.querySelector('[data-campaign]'), data.campaign || [], esc, safeURL, dateFormat);
    const pedigree = dialog.querySelector('[data-pedigree]');
    const choices = pedigree.querySelectorAll('[data-generation-choice]');
    function selectGeneration(value) {
      pedigree.dataset.generation = value;
      choices.forEach(b => b.setAttribute('aria-pressed',String(b.dataset.generationChoice === value)));
    }
    choices.forEach(b => b.onclick = () => selectGeneration(b.dataset.generationChoice));
    if (restore?.generation) selectGeneration(restore.generation);
    const historyReady = bindHistory(dialog.querySelector('[data-history]'), h.id,
      demo === Boolean(h.is_demo) ? state.horseMap : null, api, Boolean(h.is_demo),
      (next, history) => visit(next, 'history', history), esc, restore?.history);
    async function jump(key) {
      const target = dialog.querySelector('[data-'+key+']');
      if (key === 'history') {
        await historyReady;
        if (!target.isConnected || !dialog.open) return;
        const details = target.querySelector('details');
        if (details) details.open = true;
      }
      target.tabIndex = -1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'start'});
      return target;
    }
    dialog.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => jump(b.dataset.jump));
    dialog.querySelectorAll('[data-pedigree-horse]').forEach(b => {
      b.onclick = () => visit(b.dataset.pedigreeHorse, b.closest('[data-overview]') ? 'overview' : 'pedigree');
    });
    const back = dialog.querySelector('[data-profile-back]');
    if (back) back.onclick = () => {
      const previous = trail.at(-1);
      openHorse(previous.id, real, previous.section, trail.slice(0,-1), previous);
    };
    const cross = dialog.querySelector('#horse-cross');
    if (cross) cross.onclick = () => {
      dialog.close();
      const parent = h.sex === 'M' ? 'sire' : 'dam';
      if (state.route === 'compatibilidad') { selectCrossParent(parent, h.id); return; }
      state.crossParent = {parent, id:h.id};
      location.hash = 'compatibilidad';
    };
    $('#close-horse').onclick = () => dialog.close();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = content.scrollTop = 0;
    if (section) {
      const area = await jump(section);
      if (restore && area?.isConnected) {
        const link = [...area.querySelectorAll('[data-pedigree-horse],[data-history-id]')]
          .find(b => (b.dataset.pedigreeHorse || b.dataset.historyId) === restore.child && b.getClientRects().length);
        if (link) link.focus();
      }
    } else {
      $('#close-horse').focus({preventScroll:true});
    }
  } catch (error) { if (request === state.horseRequest) toast(error.message); }
}
function bindPage(){if(state.route==='inicio'){
  const input=$('#lookup-name');
  suggest(input,()=>state.horses,h=>openHorse(h.id));
  $('#lookup-form').onsubmit=e=>{e.preventDefault();searchCatalog(input.value)};
}
if (state.route === 'caballos') bindCatalog(state, openHorse, empty);
if(state.route==='fuentes')$('#source-country').onchange=e=>{state.sourceCountry=e.target.value;render()};
if (state.route === 'compatibilidad') {
  bindCrossForm(state, api);
  if (state.crossParent) {
    selectCrossParent(state.crossParent.parent, state.crossParent.id);
    delete state.crossParent;
  }
}
if(state.route==='datos'&&!state.readOnly){bindUruguay({api,esc,icon,safeURL,onImported:async()=>{await load();state.country='URU'}});document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(el=>el.classList.toggle('active',el===b));$('#uruguay-import').classList.toggle('hidden',b.dataset.tab!=='uruguay');$('#web-import').classList.toggle('hidden',b.dataset.tab!=='web');$('#json-import').classList.toggle('hidden',b.dataset.tab!=='json')});$('#import-source').onchange=()=>{const s=state.sources.find(s=>s.id===$('#import-source').value);if(s.kind!=='both')$('#import-kind').value=s.kind;updateImportKind()};$('#import-kind').onchange=updateImportKind;$('#scrape-form').onsubmit=submitScrape;$('#json-form').onsubmit=submitJSON}if(state.route==='resultados'){$('#result-track').onchange=()=>loadResults();$('#result-date').onchange=()=>loadResults();$('#results-reset').onclick=()=>{$('#result-track').value='';$('#result-date').value='';loadResults()}}}
function updateImportKind(){$('#race-context').classList.toggle('hidden',$('#import-kind').value!=='results')}
async function submitScrape(e){e.preventDefault();const messageBox=$('#scrape-message');const b=e.target.querySelector('button[type="submit"]');b.disabled=true;b.textContent='Consultando robots.txt y fuente…';messageBox.innerHTML='';try{const body={source_id:$('#import-source').value,url:$('#import-url').value,kind:$('#import-kind').value,date:$('#import-date').value||null,track:$('#import-track').value,race_name:$('#import-race').value};const r=await api('/api/scrape',{method:'POST',body:JSON.stringify(body)});messageBox.innerHTML=`<div class="success-message">Se importaron ${r.horses} caballos y ${r.results} resultados en la base real. Cambiá a «Datos reales» para consultarlos.</div>`;await load()}catch(error){messageBox.innerHTML=`<div class="error-message">${esc(error.message)}</div>`}finally{b.disabled=false;b.innerHTML=`${icon('download')} Consultar e importar`}}
async function submitJSON(e){e.preventDefault();const messageBox=$('#json-message');const file=$('#json-file').files[0];if(!file)return;const b=e.target.querySelector('button[type="submit"]');b.disabled=true;b.textContent='Validando registros…';messageBox.innerHTML='';try{if(file.size>128_000_000)throw new Error('Dividí el archivo en lotes de hasta 128 MB, 50.000 caballos y 500.000 resultados.');const data=JSON.parse(await file.text());const r=await api('/api/import',{method:'POST',body:JSON.stringify(data)});messageBox.innerHTML=`<div class="success-message">Importación completa: ${r.horses} caballos y ${r.results} resultados. Se guardaron en la base real. ${state.demo?'Cambiá el selector superior a «Datos reales» para verlos.':''}</div>`;await load();toast('Registros guardados en la base real')}catch(error){messageBox.innerHTML=`<div class="error-message">${esc(error.message)}</div>`}finally{b.disabled=false;b.innerHTML=`${icon('upload')} Validar e importar archivo`}}
document.addEventListener('click', e => {
  const preset = e.target.closest('[data-catalog]');
  if (preset) state.catalog = catalogFilters('', preset.dataset.catalog);
  const horse = e.target.closest('[data-horse]');
  if (horse) openHorse(horse.dataset.horse, false, horse.dataset.openSection);
  const match = e.target.closest('[data-search-horse]');
  if (match) searchCatalog(match.dataset.searchHorse);
  const real = e.target.closest('[data-real-horse]');
  if (real) openHorse(real.dataset.realHorse, true);
  const country = e.target.closest('[data-country]');
  if (country) {
    state.country = country.dataset.country;
    if (state.route === 'resultados') render();
    else location.hash = 'resultados';
  }
});
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const themeButton = $('#theme-toggle');
function darkTheme() {
  const setting = document.documentElement.dataset.theme;
  return setting === 'dark' || (setting !== 'light' && systemTheme.matches);
}
function labelTheme() {
  themeButton.textContent = darkTheme() ? 'Modo claro' : 'Modo oscuro';
}
themeButton.onclick = () => {
  const theme = darkTheme() ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('linaje-theme', theme); } catch {}
  labelTheme();
};
systemTheme.addEventListener('change', labelTheme);
labelTheme();
$('#mobile-menu').onclick=()=>{const open=$('#sidebar').classList.toggle('open');$('#mobile-menu').setAttribute('aria-expanded',String(open))};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#sidebar').classList.contains('open')){$('#sidebar').classList.remove('open');$('#mobile-menu').setAttribute('aria-expanded','false');$('#mobile-menu').focus()}});
suggest($('#global-search'),()=>state.horses,h=>openHorse(h.id));
$('#search-form').onsubmit = e => { e.preventDefault(); searchCatalog($('#global-search').value); };
$('#horse-dialog').addEventListener('close',()=>{state.horseRequest++});
$('#horse-dialog').addEventListener('click',e=>{if(e.target===$('#horse-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}});
window.addEventListener('hashchange',()=>{render().catch(e=>toast(e.message));window.scrollTo(0,0)});
load().then(render).catch(e=>{main.innerHTML=`<section class="panel">${empty('info','No pudimos conectar con tu base.',esc(e.message),'<button class="button primary" onclick="location.reload()">Volver a intentar</button>')}</section>`});

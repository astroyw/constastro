import {suggest} from './autocomplete.js';
import {dateFormat, esc, fold, icon} from './ui.js';

const pageSize = 50;
const sexes = {M:'Macho', H:'Hembra', C:'Castrado', U:'Sexo sin registrar'};

export function ambiguousIds(horses) {
  const first = new Map(), ids = new Set();
  for (const h of horses) {
    const key = JSON.stringify([fold(h.name), h.country, h.sex, h.birth_year]);
    if (first.has(key)) {
      ids.add(first.get(key));
      ids.add(h.id);
    } else first.set(key,h.id);
  }
  return ids;
}

export function catalogFilters(query = '', preset = '') {
  return {
    query: query.trim(), country: '', sex: '', page: 1,
    campaign: preset === 'campaign' ? 'starts' : '',
    order: preset === 'campaign' ? 'latest' : '',
    complete: preset === 'pedigree'
  };
}

export function pedigreeCount(horse, nodes) {
  function count(h, depth) {
    if (!h || depth > 3) return 0;
    return 1 + count(nodes.get(h.sire_id), depth+1) + count(nodes.get(h.dam_id), depth+1);
  }
  return count(horse, 0) - 1;
}

export function campaignLabel(record) {
  if (!record) return 'Sin registros';
  const races = record.starts === 1 ? '1 actuación' : `${record.starts} actuaciones`;
  const wins = record.wins === 1 ? '1 victoria' : `${record.wins} victorias`;
  return `${races} · ${wins}${record.summary_only ? " en HRU" : ""}`;
}

function campaignCell(horse, record, showPodiums) {
  if (!record) return '<span class="catalog-unknown">Sin registros</span>';
  const podiums = record.podiums === 1 ? '1 podio' : `${record.podiums} podios`;
  const label = showPodiums ? `${campaignLabel(record)} · ${podiums}` : campaignLabel(record);
  const latest = record.summary_only ? "Resumen de Maroñas" : `Última · ${esc(dateFormat(record.latest))}`;
  return `<button class="catalog-link" data-horse="${esc(horse.id)}" data-open-section="campaign"
    aria-label="Ver campaña de ${esc(horse.name)}. ${label}. ${latest}">
    ${label}<small>${latest}</small></button>`;
}

export function horseTable(horses, state) {
  return `<div class="table-scroll"><table class="horse-table catalog-list">
    <thead><tr><th>Caballo</th><th>Campaña registrada</th><th>Pedigree</th><th class="optional-col">Padre / Madre</th><th><span class="hidden">Ver ficha</span></th></tr></thead>
    <tbody>${horses.map(h => {
      const count = pedigreeCount(h, state.horseMap);
      const metadata = [h.country, sexes[h.sex], h.birth_year || 'Año sin registrar', h.coat].filter(Boolean);
      if (state.ambiguous.has(h.id)) metadata.push(h.id);
      const parent = id => esc(state.horseMap.get(id)?.name || 'Sin registrar');
      return `<tr>
        <td class="catalog-name"><button class="horse-name-button" data-horse="${esc(h.id)}">${esc(h.name)}</button>
          <small>${esc(metadata.join(' · '))}</small></td>
        <td class="catalog-campaign">${campaignCell(h, state.campaigns.get(h.id), state.route==='caballos' && state.catalog.campaign==='podiums')}</td>
        <td class="catalog-pedigree"><button class="tag ${count === 14 ? '' : 'neutral'}" data-horse="${esc(h.id)}" data-open-section="pedigree"
          aria-label="Pedigree de ${esc(h.name)}, ${count} de 14 posiciones">${icon('tree')}${count} / 14</button></td>
        <td class="optional-col parent-cell">${parent(h.sire_id)}<small>${parent(h.dam_id)}</small></td>
        <td class="catalog-open"><button class="table-arrow" data-horse="${esc(h.id)}" aria-label="Ver ficha de ${esc(h.name)}">${icon('arrow')}</button></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

export function catalogPage(countryOptions) {
  return `<form class="catalog-filters" id="catalog-filters" role="search">
    <div class="search-field">${icon('search')}<input class="input" name="query" id="horse-search" placeholder="Buscar por nombre…" aria-label="Filtrar caballos por nombre"></div>
    <select name="country" id="horse-country" aria-label="Filtrar por país de registro">${countryOptions}</select>
    <select name="sex" id="horse-sex" aria-label="Filtrar por sexo">
      <option value="">Todos los sexos</option><option value="M">Machos</option><option value="H">Hembras</option>
      <option value="C">Castrados</option><option value="U">Sin registrar</option>
    </select>
    <select name="campaign" id="horse-campaign" aria-label="Filtrar por campaña">
      <option value="">Todas las campañas</option><option value="starts">Con actuaciones</option>
      <option value="wins">Con victorias</option><option value="podiums">Con podios</option>
    </select>
    <label class="catalog-complete"><input type="checkbox" name="complete" id="horse-complete">Pedigree completo a 3 generaciones</label>
    <button type="button" id="catalog-reset" class="button text">Limpiar filtros</button>
  </form>
  <div class="catalog-controls">
    <span id="catalog-count" role="status"></span>
    <label>Ordenar por <select id="horse-order">
      <option value="">Destacados</option><option value="name">Nombre (A–Z)</option>
      <option value="latest">Última actuación</option><option value="wins">Más victorias</option>
      <option value="starts">Más actuaciones</option>
    </select></label>
  </div><div id="catalog-results"></div>`;
}

function filterHorses(state, filters) {
  const {country, sex, campaign, complete, order} = filters;
  const horses = state.horses.filter(h =>
    (!country || country === h.country) && (!sex || sex === h.sex)
    && (!campaign || state.campaigns.get(h.id)?.[campaign] > 0)
    && (!complete || pedigreeCount(h, state.horseMap) === 14)
  );
  if (order) {
    const names = new Intl.Collator('es', {sensitivity:'base'});
    horses.sort((a,b) => {
      const x = state.campaigns.get(a.id), y = state.campaigns.get(b.id);
      if (order === 'latest') {
        const byDate = (y?.latest || '').localeCompare(x?.latest || '');
        if (byDate) return byDate;
      }
      if (order === 'starts' || order === 'wins') {
        const byTotal = (y?.[order] ?? -1) - (x?.[order] ?? -1);
        if (byTotal) return byTotal;
      }
      return names.compare(a.name,b.name);
    });
  }
  return horses;
}

export function bindCatalog(state, openHorse, empty) {
  const filters = state.catalog;
  const form = document.querySelector('#catalog-filters');
  const search = form.elements.query;
  const order = document.querySelector('#horse-order');
  const count = document.querySelector('#catalog-count');
  const target = document.querySelector('#catalog-results');
  let candidates;

  function draw() {
    const query = fold(filters.query.trim());
    const matches = query ? candidates.filter(h => fold(h.name).includes(query)) : candidates;
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    filters.page = Math.min(filters.page, pages);
    const start = (filters.page - 1) * pageSize;
    count.textContent = matches.length === 1 ? '1 caballo' : `${matches.length.toLocaleString('es-UY')} caballos`;
    const noMatch = state.horses.length > 0;
    const content = matches.length ? horseTable(matches.slice(start,start+pageSize),state)
      : empty('horse', noMatch ? 'Ningún caballo coincide' : 'Sin caballos registrados',
        noMatch ? 'Probá otro nombre o ajustá los filtros.' : 'Importá registros para empezar el catálogo.',
        `<a href="#datos" class="button light">${state.readOnly ? 'Consultar la base' : 'Importar datos'} ${icon('arrow')}</a>`);
    target.innerHTML = `<section class="panel">${content}</section>
      ${pages > 1 ? `<div class="pagination">
        <button class="button light" data-horse-page="${filters.page-1}" ${filters.page===1?'disabled':''}>Anterior</button>
        <span>Página ${filters.page} de ${pages}</span>
        <button class="button light" data-horse-page="${filters.page+1}" ${filters.page===pages?'disabled':''}>Siguiente</button>
      </div>` : ''}`;
  }

  function refresh() {
    search.value = filters.query;
    form.elements.country.value = filters.country;
    form.elements.sex.value = filters.sex;
    form.elements.campaign.value = filters.campaign;
    form.elements.complete.checked = filters.complete;
    order.value = filters.order;
    candidates = filterHorses(state,filters);
    draw();
  }

  refresh();
  const close = suggest(search, () => candidates, h => {
    filters.query = h.name;
    filters.page = 1;
    draw();
    const link = [...target.querySelectorAll('.horse-name-button')].find(el => el.dataset.horse === h.id);
    link?.focus({preventScroll:true});
    openHorse(h.id);
  }, {
    onType: () => { filters.query = search.value; filters.page = 1; draw(); }
  });
  form.onsubmit = event => { event.preventDefault(); close(); };
  form.onchange = event => {
    const field = event.target;
    if (field === search) return;
    filters[field.name] = field.type === 'checkbox' ? field.checked : field.value;
    filters.page = 1;
    refresh();
  };
  order.onchange = () => { filters.order = order.value; filters.page = 1; refresh(); };
  document.querySelector('#catalog-reset').onclick = () => {
    Object.assign(filters, catalogFilters());
    refresh();
    search.focus();
  };
  target.onclick = event => {
    const button = event.target.closest('[data-horse-page]');
    if (!button) return;
    filters.page = Number(button.dataset.horsePage);
    draw();
    count.scrollIntoView({block:'start'});
    target.querySelector('.horse-name-button')?.focus({preventScroll:true});
  };
}

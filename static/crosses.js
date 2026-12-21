import {suggest} from './autocomplete.js';
import {campaignLabel, pedigreeCount} from './catalog.js';
import {familyIds, performance, performancePanel, sortProfiles} from './performance.js';
import {esc, fold, icon} from './ui.js';

const roles = {
  sire: {label: 'Padrillo', sex: 'M'},
  dam: {label: 'Yegua', sex: 'H'}
};
const percent = new Intl.NumberFormat('es-UY', {maximumFractionDigits:2});
const precisePercent = new Intl.NumberFormat('es-UY', {maximumFractionDigits:6});

function parentField(id, role, {horses,ambiguous}) {
  const {label,sex} = roles[role];
  const options = horses.filter(h => h.sex === sex);
  const title = label + (id === 'alternative' ? ' B' : '');
  return `<section class="parent-field" data-parent="${role}">
    <div class="parent-heading"><label for="${id}-search">${title}</label><div id="${id}-link"></div></div>
    <div class="search-field">${icon('search')}<input class="input" id="${id}-search" placeholder="Buscar por nombre…" aria-label="Buscar ${title.toLowerCase()} por nombre"></div>
    <select id="${id}" aria-label="${title} por registro" required>
      <option value="">Elegir de la lista</option>
      ${options.map(h => `<option value="${esc(h.id)}">${esc(h.name)} · ${esc(h.birth_year || 's/f')} · ${esc(h.country)}${ambiguous.has(h.id) ? ' · '+esc(h.id) : ''}</option>`).join('')}
    </select>
    <div class="parent-summary" id="${id}-summary"></div>
  </section>`;
}

export function crossForm(state) {
  const enabled = state.horses.some(h => h.sex==='M') && state.horses.some(h => h.sex==='H');
  return `<form id="cross-form" class="panel">
    <div class="cross-modes" role="radiogroup" aria-label="Tipo de evaluación">
      <label><input type="radio" name="compare" value="single" checked>Un cruce</label>
      <label><input type="radio" name="compare" value="sire">Comparar padrillos</label>
      <label><input type="radio" name="compare" value="dam">Comparar yeguas</label>
    </div>
    <div class="parent-fields">${parentField('sire','sire',state)}${parentField('dam','dam',state)}</div>
    <div class="cross-actions">
      <div id="cross-error" role="alert"></div>
      <button type="submit" class="button primary" ${enabled ? '' : 'disabled'}>${icon('dna')} Evaluar cruce ${icon('arrow')}</button>
    </div>
    ${enabled ? '' : '<p class="subtle-note">Se requiere un macho y una hembra con sexo registrado. <a href="#datos" class="text-link">Consultar la base</a></p>'}
  </form>
  <div id="cross-result" tabindex="-1" aria-live="polite"></div>
  <details class="cross-guide">
    <summary>Cómo interpretar los resultados</summary>
    <p>El coeficiente de Wright estima la consanguinidad esperada de la cría. La cobertura indica cuántas posiciones se conocen entre los padres, abuelos y bisabuelos de ambos progenitores.</p>
    <p>El índice por distancia resume las actuaciones familiares en cada superficie. La confianza refleja los antecedentes disponibles. La salud, el entrenamiento y las condiciones de carrera también influyen en el rendimiento de una cría.</p>
  </details>`;
}

function parentResult(h) {
  return `<button class="horse-name-button" data-horse="${esc(h.id)}">${esc(h.name)}</button>`;
}

function pedigreeResult({sire,dam}, analysis, tag) {
  const {coefficient,coverage,known_slots,total_slots,shared_ancestors,wright_contributions=[]} = analysis;
  const generations = values => values.map(depth => depth || 'Progenitor').join('/');
  const shared = shared_ancestors.map(a =>
    `<button class="tag" data-horse="${esc(a.id)}">${esc(a.name)} · ${a.sire_generations.join('/')} × ${a.dam_generations.join('/')}</button>`
  ).join('');
  return `<section class="panel result-analysis">
    <h2>${tag ? `<span class="pair-label">${tag}</span>` : ''}${parentResult(sire)} × ${parentResult(dam)}</h2>
    <div class="analysis-metrics">
      <div><span>Consanguinidad esperada</span><strong class="coefficient">${coefficient>0 && coefficient<0.01 ? '&lt; 0,01' : percent.format(coefficient)} %</strong><small>Wright · Todo el pedigree disponible</small></div>
      <div><span>Cobertura de tres generaciones</span><strong>${percent.format(coverage)} %</strong><small>${known_slots} de ${total_slots} posiciones</small></div>
    </div>
    <h3>Ancestros compartidos en tres generaciones</h3>
    <div class="shared-list">${shared || '<span>Sin coincidencias documentadas en estas generaciones.</span>'}</div>
    ${wright_contributions.length ? `<details class="historic-details">
      <summary>Ver qué ancestros aportan al coeficiente</summary>
      <p>Coeficiente con mayor precisión: ${precisePercent.format(coefficient)} %. Las generaciones se cuentan desde cada progenitor. El cálculo incluye coincidencias más allá de la tercera generación.</p>
      <div class="table-scroll"><table class="horse-table">
        <thead><tr><th>Ancestro</th><th>Desde el padrillo</th><th>Desde la yegua</th><th>Aporte (puntos porcentuales)</th></tr></thead>
        <tbody>${wright_contributions.map(a=>`<tr><td><button class="horse-name-button" data-horse="${esc(a.id)}">${esc(a.name)}</button></td>
          <td>${generations(a.sire_generations)}</td><td>${generations(a.dam_generations)}</td>
          <td>${a.percentage_points < 0.000001 ? '&lt; 0,000001' : precisePercent.format(a.percentage_points)}</td></tr>`).join('')}</tbody>
      </table></div>
    </details>` : ''}
  </section>`;
}

function pairsFor(form, horseMap) {
  const get = id => horseMap.get(form.querySelector('#'+id).value);
  const first = {sire:get('sire'), dam:get('dam')};
  const role = form.elements.compare.value;
  if (role === 'single') return [first];
  const other = get('alternative');
  if (first[role].id === other.id) {
    throw new Error(role === 'sire' ? 'Elegí dos padrillos distintos.' : 'Elegí dos yeguas distintas.');
  }
  return [first, {...first,[role]:other}];
}

async function familyCampaigns(pairs, state, api) {
  if (state.demo) return [];
  const parents = pairs.flatMap(pair => [pair.sire.id, pair.dam.id]);
  const query = new URLSearchParams();
  for (const id of familyIds(parents, state.horseMap)) query.append('horse_id',id);
  return api('/api/results/by-horse?' + query);
}

export function selectCrossParent(role, id) {
  const form = document.querySelector('#cross-form');
  const primary = form.querySelector('#'+role);
  const alternative = form.querySelector('#alternative');
  const useAlternative = form.elements.compare.value === role && primary.value && primary.value !== id;
  const field = useAlternative ? alternative : primary;
  if (field.value !== id) {
    field.value = id;
    field.dispatchEvent(new Event('change'));
  }
  const missing = [...form.querySelectorAll('select')].find(select=>!select.value);
  const next = missing ? form.querySelector('#'+missing.id+'-search') : form.querySelector('[type=submit]');
  next.focus();
}

export function bindCrossForm(state, api) {
  const form = document.querySelector('#cross-form');
  const fields = form.querySelector('.parent-fields');
  const submit = form.querySelector('[type=submit]');
  const result = document.querySelector('#cross-result');
  const errorBox = form.querySelector('#cross-error');
  let version = 0;
  const disabled = submit.disabled;

  function ready() {
    submit.disabled = disabled;
    const action = form.elements.compare.value === 'single' ? 'Evaluar cruce' : 'Comparar cruces';
    submit.innerHTML = `${icon('dna')} ${action} ${icon('arrow')}`;
  }
  function clear() {
    version++;
    errorBox.replaceChildren();
    result.replaceChildren();
    ready();
  }
  function bindParent(id, role) {
    const select = form.querySelector('#'+id);
    const input = form.querySelector('#'+id+'-search');
    const link = form.querySelector('#'+id+'-link');
    const summary = form.querySelector('#'+id+'-summary');
    function update(horse) {
      clear();
      select.value = horse?.id || '';
      link.innerHTML = horse ? `<button type="button" data-horse="${esc(horse.id)}" class="text-link">Ver ficha ${icon('arrow')}</button>` : '';
      summary.textContent = horse
        ? `${campaignLabel(state.campaigns.get(horse.id))} · Pedigree ${pedigreeCount(horse,state.horseMap)}/14`
        : '';
    }
    suggest(input, () => state.horses.filter(h=>h.sex===roles[role].sex), update, {onType:()=>update(null)});
    select.onchange = () => {
      const horse = state.horseMap.get(select.value);
      input.value = horse?.name || '';
      update(horse);
    };
  }

  bindParent('sire','sire');
  bindParent('dam','dam');
  form.querySelector('.cross-modes').onchange = () => {
    clear();
    const role = form.elements.compare.value;
    const single = role === 'single';
    fields.querySelector('#alternative')?.closest('.parent-field').remove();
    for (const key of ['sire','dam']) {
      const label = fields.querySelector(`[for="${key}-search"]`);
      label.textContent = roles[key].label + (single ? '' : key===role ? ' A' : ' común');
      fields.querySelector('#'+key+'-search').setAttribute('aria-label', 'Buscar ' + label.textContent + ' por nombre');
      fields.querySelector('#'+key).setAttribute('aria-label', label.textContent + ' por registro');
    }
    const first = role === 'sire' ? 'dam' : 'sire';
    fields.prepend(fields.querySelector(`[data-parent="${first}"]`));
    if (!single) {
      fields.insertAdjacentHTML('beforeend',parentField('alternative',role,state));
      bindParent('alternative',role);
    }
  };

  result.onchange = event => {
    if (event.target.matches('[data-cross-order]')) sortProfiles(result, event.target.value);
  };

  form.onsubmit = async event => {
    event.preventDefault();
    clear();
    const request = version;
    const current = () => result.isConnected && version === request;
    submit.disabled = true;
    submit.textContent = 'Calculando…';
    try {
      const pairs = pairsFor(form, state.horseMap);
      const comparisons = await Promise.all(pairs.map(({sire,dam})=>api('/api/compatibility',{
        method:'POST', body: JSON.stringify({sire_id:sire.id, dam_id:dam.id, demo:state.demo})
      })));
      if (!current()) return;
      const paired = pairs.length === 2;
      const candidates = pairs.map(pair => pair[form.elements.compare.value]);
      const sameName = paired && fold(candidates[0].name) === fold(candidates[1].name);
      const names = paired ? candidates.map(h => sameName ? h.name+' · '+h.id : h.name) : [];
      const pending = `<p class="cross-progress">Consultando actuaciones familiares…</p>`;
      result.innerHTML = `<div class="cross-result-title"><h2>${paired ? 'Comparación de cruces' : 'Resultado del cruce'}</h2>
        <button class="button text" type="button">Cambiar progenitores</button></div>
        <div class="pair-summaries">${pairs.map((pair,i)=>pedigreeResult(pair,comparisons[i],paired ? ['A','B'][i] : '')).join('')}</div>
        ${comparisons.some(c=>c.coverage<100) ? '<p class="cross-warning">Con un pedigree incompleto, el coeficiente de consanguinidad puede quedar subestimado.</p>' : ''}
        <details class="cross-guide"><summary>Método y alcance del parentesco</summary><p>${esc(comparisons[0].method)}</p><p>${esc(comparisons[0].limitations)}</p></details>
        ${pending}`;
      result.querySelector('.cross-result-title button').onclick = () => {
        form.querySelector('input:checked').focus({preventScroll:true});
        form.scrollIntoView({block:'start'});
      };
      result.focus({preventScroll:true});
      try {
        const rows = await familyCampaigns(pairs, state, api);
        if (!current()) return;
        const [first,second] = pairs.map(({sire,dam})=>performance(sire.id,dam.id,state.horses,rows));
        result.querySelector('.cross-progress').outerHTML = performancePanel(first,second,names);
      } catch {
        if (current()) result.querySelector('.cross-progress').textContent = 'No se pudieron calcular los índices por distancia. Volvé a intentar.';
      }
      if (current() && document.activeElement === result) result.scrollIntoView({block:'start'});
    } catch (error) {
      if (current()) errorBox.textContent = error.message;
    } finally {
      if (current()) ready();
    }
  };
}

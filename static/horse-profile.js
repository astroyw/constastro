import {campaignSection} from './campaign.js';
import {verificationPanel} from './verification.js';

function parentLine(role, node, esc) {
  const value = node?.id
    ? `<button type="button" data-pedigree-horse="${esc(node.id)}">${esc(node.name)}</button>`
    : '<span>Sin registrar</span>';
  return `<div><dt>${role}</dt><dd>${value}</dd></div>`;
}

function profileSummary(data, esc, dateFormat) {
  const rows = data.campaign || [];
  const places = [0, 0, 0];
  let latest = null;
  for (const r of rows) {
    if (Number.isInteger(r.position) && r.position >= 1 && r.position <= 3) places[r.position - 1]++;
    if (!latest || r.date > latest.date) latest = r;
  }
  const total = rows.length ? null : data.horse.campaign_total;
  const metrics = [total ? 'Salidas en HRU' : 'Actuaciones registradas', 'Victorias', 'Segundos puestos', 'Terceros puestos'];
  const counts = total ? [total.starts, total.wins, total.seconds, total.thirds] : [rows.length, ...places];
  return `<section class="profile-overview" data-overview aria-label="Resumen del caballo">
    <dl class="profile-parents">${parentLine('Padre', data.pedigree.sire, esc)}${parentLine('Madre', data.pedigree.dam, esc)}</dl>
    ${latest || total ? `<dl class="profile-figures">${metrics.map((label, i) =>
      `<div><dt>${label}</dt><dd>${counts[i]}</dd></div>`).join('')}</dl>
      <p class="profile-latest">${latest ? `<strong>Última fecha registrada</strong> <time datetime="${esc(latest.date)}">${esc(dateFormat(latest.date))}</time>` : "<strong>Resumen de Maroñas</strong>"}
      <button class="text-link" data-jump="campaign" type="button">Ver ${latest ? "actuaciones" : "fuente"} →</button></p>`
      : '<p class="profile-no-starts">Sin actuaciones vinculadas a esta ficha.</p>'}
  </section>`;
}

function pedigreeSection(tree, esc) {
  const columns = [[], [], []];
  function collect(node) {
    if (!node) return;
    if (node.depth) columns[node.depth - 1].push(node);
    collect(node.sire);
    collect(node.dam);
  }
  collect(tree);
  const labels = ['Padres', 'Abuelos', 'Bisabuelos'];
  const known = columns.flat().filter(node => node.id).length;
  return `<section data-pedigree data-generation="1" aria-label="Pedigree">
    <div class="pedigree-legend"><strong>Pedigree</strong><span>${known} de 14 posiciones documentadas</span>
    <span><i></i>Rama paterna</span><span><i class="maternal"></i>Rama materna</span></div>
    <div class="generation-picker" role="group" aria-label="Generación del pedigree">${labels.map((label,i) =>
      `<button type="button" data-generation-choice="${i+1}" aria-pressed="${i===0}">${label}</button>`).join('')}</div>
    <div class="pedigree-scroll"><div class="pedigree-grid">${labels.map((label, i) =>
      `<span class="generation-label" style="grid-column:${i+1};grid-row:1">${label}</span>`).join('')}
    ${columns.map((nodes, column) => nodes.map((node, index) => {
      const span = 4 / 2**column;
      const tag = node.id ? 'button' : 'div';
      return `<${tag} ${node.id ? `type="button" data-pedigree-horse="${esc(node.id)}"` : ''}
        data-col="${column+1}" class="pedigree-node ${node.path.startsWith('d') ? 'maternal' : ''} ${node.id ? '' : 'unknown'}"
        style="grid-column:${column+1};grid-row:${2+index*span}/span ${span}"><span class="ancestor-path">${[...node.path].map(step=>step==='s'?'Padre':'Madre').join(' › ')}</span><strong>${esc(node.name)}</strong>
        <small>${node.id ? `${esc(node.country)} · ${esc(node.birth_year || 's/f')} · ${({M:'♂',H:'♀'})[node.sex] || '—'}` : 'Dato no disponible'}</small></${tag}>`;
    }).join('')).join('')}</div></div></section>`;
}

export function horseProfile(data, previous, {esc, safeURL, dateFormat, icon}) {
  const h = data.horse;
  const sex = ({M:'Macho',H:'Hembra',C:'Castrado',U:'Sexo sin registrar'})[h.sex];
  const notes = (data.reviewed_enrichments || []).map(r => `<details class="campaign-coverage"><summary>Ampliación documentada del pedigree</summary>
    <p>${esc(r.identity_basis)}</p><p>${esc(r.limitations)}</p><ul>${r.references.map(ref =>
      `<li><a href="${safeURL(ref.url)}" target="_blank" rel="noopener noreferrer">${esc(ref.facts)} ↗</a></li>`).join('')}</ul></details>`).join('');
  return `<header class="dialog-header"><div>
    ${previous ? `<button type="button" class="profile-back" data-profile-back>← Volver a ${esc(previous.name)}</button>` : ''}
    ${h.is_demo ? '<span class="eyebrow">Perfil ficticio</span>' : ''}<h2 id="horse-title">${esc(h.name)}</h2>
    <div class="horse-meta"><span>${esc(sex)} · ${esc(h.birth_year || 'Año sin registrar')}</span>
    <span>Registro ${esc(h.country)}${h.birth_country ? ' · Nacido en '+esc(h.birth_country) : ''}</span>
    ${h.coat ? `<span>${esc(h.coat)}</span>` : ''}</div></div>
    <button class="icon-button" id="close-horse" type="button" aria-label="Cerrar ficha">${icon('close')}</button></header>
    <nav class="horse-sections" aria-label="Secciones de la ficha"><button data-jump="overview">Resumen</button>
    <button data-jump="campaign">Campaña</button><button data-jump="pedigree">Pedigree</button><button data-jump="history">Ascendencia histórica</button>
    ${['M','H'].includes(h.sex) ? `<button class="horse-cross" id="horse-cross">Evaluar cruce ${icon('arrow')}</button>` : ''}</nav>
    <div class="dialog-content">${profileSummary(data,esc,dateFormat)}
    ${(h.ranking_records || []).map(r => {
      const money = new Intl.NumberFormat('es-UY',{maximumFractionDigits:2}).format(r.earnings);
      return `<section class="campaign-coverage"><strong>Premios · ${esc(r.currency)} ${money}</strong>
        <span>Puesto ${esc(r.position)} · ${esc(r.title)}</span>
        <a class="text-link" target="_blank" rel="noopener noreferrer" href="${safeURL(r.source_url)}">Fuente del ${esc(dateFormat(r.observed_at))} ↗</a></section>`;
    }).join('')}
    ${pedigreeSection(data.pedigree,esc)}
    ${campaignSection(data.campaign || [],data.campaign_reviews || [],esc,safeURL,Boolean(h.is_demo))}
    <section data-history class="history-section">Consultando ascendencia histórica…</section>
    ${notes}${verificationPanel(data.verification,esc,safeURL)}
    ${data.original_target===true ? '<p class="subtle-note">Registro del conjunto original de pedigrees en revisión hasta 1935.</p>' : ''}
    ${h.other_records?.length ? `<details class="history-section"><summary>Otros registros del mismo caballo</summary>
      ${h.other_records.map(o=>`<p><a class="text-link" href="${safeURL(o.source_url)}" target="_blank" rel="noopener noreferrer">${esc(o.id)} ${icon('external')}</a></p>`).join('')}</details>` : ''}
    <div class="dialog-note"><span>ID: ${esc(h.id)}<br>${h.notes ? esc(h.notes)+'<br>' : ''}Incorporado: ${esc(dateFormat(h.fetched_at))}</span>
    <span>${h.source_url ? `<a href="${safeURL(h.source_url)}" target="_blank" rel="noopener noreferrer">Consultar registro de origen ${icon('external')}</a>` : 'Sin fuente oficial registrada'}</span></div></div>`;
}

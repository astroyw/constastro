const labels={complete_in_source:'Completa en esta fuente',partial_in_source:'Campaña parcial',no_records_in_source:'Cero carreras declaradas en esta fuente',unavailable:'Fuente no disponible',pending_identity:'Identidad de carreras pendiente',pending:'Pendiente de consultar'};
export const detailLabels={last_600m:'Últimos 600 m (s)',original_name:'Nombre original',jockey_original:'Jinete en la fuente',distance_raw:'Distancia publicada sin valor utilizable',time_raw:'Tiempo publicado sin valor utilizable',race_number:'N.º de carrera',published_order:'Orden publicado (O)',post_position:'Gatera',program_number:'Número de programa',category:'Categoría',conditions:'Condiciones',going:'Estado de pista',going_code:'Estado de pista (código original)',weather:'Tiempo meteorológico',horse_weight_kg:'Peso del caballo (kg)',carried_weight_kg:'Peso en primera pesada del jinete (kg)',trainer:'Entrenador',stable:'Caballeriza',earnings_ars:'Premios publicados (ARS)',earnings_usd_source:'Premios en USD según la fuente',odds:'Pago / dividendo publicado',margin:'Diferencia al ganador',winner_time:'Tiempo del ganador',official_time:'Tiempo individual oficial'};

export function campaignSection(rows,reviews,esc,safeURL,demo=false){
  const options = (values, numeric=false) => [...new Set(values.filter(v => v != null && v !== ''))]
    .sort((a,b) => numeric ? a-b : String(a).localeCompare(String(b),'es'))
    .map(v => `<option value="${esc(v)}">${esc(v)}${numeric?' m':''}</option>`).join('');
  const distances = options(rows.map(r=>r.distance),true);
  const surfaces = options(rows.map(r=>r.surface));
  const summary = reviews.find(r => r.totals && r.source_id === 'uy-maronas');
  const coverage = reviews.map(r => {
    if (r === summary) {
      const {wins,seconds,thirds,earnings_uyu} = r.totals;
      const earnings = Number.isFinite(earnings_uyu) ? ` · Premios UYU ${earnings_uyu.toLocaleString('es-UY')}` : '';
      return `<div class="campaign-coverage" data-maronas-summary><strong>Maroñas · Resumen de HRU</strong>
        <span>${r.expected_starts} salidas · ${wins} triunfos · ${seconds} segundos · ${thirds} terceros${earnings}</span>
        <p>${esc(r.message)} El resumen de HRU cubre solo ese circuito. El índice de cruces usa las actuaciones individuales.</p>
        <a class="text-link" href="${safeURL(r.source_url)}" target="_blank" rel="noopener noreferrer">Consultar ficha de Maroñas ↗</a>
        <small>Consulta · ${esc(r.observed_at.slice(0,10))}</small></div>`;
    }
    return `<div class="campaign-coverage"><strong>${esc(labels[r.status]||r.status)}</strong>
    <span>${r.observed_starts} actuaciones recuperadas${Number.isInteger(r.expected_starts)?' / '+r.expected_starts+' declaradas por la fuente':''}</span>
    <p>${esc(r.scope)} ${esc(r.message)}</p><a class="text-link" href="${safeURL(r.source_url)}" target="_blank" rel="noopener noreferrer">Consultar campaña de origen ↗</a>
    <small>Consulta: ${esc(r.observed_at?.slice(0,10)||'Sin fecha')}</small></div>`;
  }).join('');
  return `<section class="campaign-section" data-campaign aria-label="Campaña del caballo">
    <div class="campaign-heading"><h3>Campaña y carreras</h3></div>
    ${rows.length ? `<div class="campaign-filters">
      <label>Año<select data-campaign-year><option value="">Todos los años</option>${[...new Set(rows.map(r=>r.date.slice(0,4)))].sort().reverse().map(y=>`<option>${esc(y)}</option>`).join('')}</select></label>
      <label>Hipódromo<select data-campaign-track><option value="">Todos</option>${options(rows.map(r=>r.track))}</select></label>
      ${distances ? `<label>Distancia<select data-campaign-distance><option value="">Todas</option>${distances}</select></label>` : ''}
      ${surfaces ? `<label>Superficie<select data-campaign-surface><option value="">Todas</option>${surfaces}</select></label>` : ''}
      <label>Llegada<select data-campaign-finish><option value="">Todas</option><option value="1">Triunfos</option><option value="3">Primeros tres puestos</option></select></label>
    </div><div data-campaign-rows></div>` : summary ? '' : '<p class="subtle-note">Sin actuaciones registradas.</p>'}
    ${demo ? '<p class="subtle-note">Perfil ficticio.</p>' : coverage || '<p class="subtle-note">Campaña pendiente de verificar.</p>'}
  </section>`;

}

export function bindCampaign(root,rows,esc,safeURL,dateFormat){
  if(!root||!rows.length)return;
  const year=root.querySelector('[data-campaign-year]'),track=root.querySelector('[data-campaign-track]'),target=root.querySelector('[data-campaign-rows]');
  const finish=root.querySelector('[data-campaign-finish]');
  const distance=root.querySelector('[data-campaign-distance]'),surface=root.querySelector('[data-campaign-surface]');
  let page=1;const size=20;
  function render(){
    const selected=rows.filter(r=>(!year.value||r.date.startsWith(year.value))&&(!track.value||r.track===track.value)
      &&(!distance?.value||r.distance===Number(distance.value))&&(!surface?.value||r.surface===surface.value)
      &&(!finish.value||(Number.isInteger(r.position)&&r.position>=1&&r.position<=Number(finish.value)))).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
    const pages=Math.max(1,Math.ceil(selected.length/size));page=Math.min(page,pages);
    if (!selected.length) {
      target.innerHTML='<div class="campaign-empty" role="status">Sin actuaciones para estos filtros. <button type="button" class="button light">Limpiar filtros</button></div>';
      target.querySelector('button').onclick=()=>{
        root.querySelectorAll('.campaign-filters select').forEach(select=>select.value='');
        page=1;render();
      };
      return;
    }
    target.innerHTML=`<p class="subtle-note" aria-live="polite">${selected.length} actuaciones coinciden · Página ${page} de ${pages}</p><div class="table-scroll"><table class="horse-table campaign-table"><thead><tr><th>Fecha y pista</th><th>Carrera</th><th>Distancia / superficie</th><th>Llegada</th><th>Jinete</th><th>Detalles</th></tr></thead><tbody>${selected.slice((page-1)*size,page*size).map(r=>{
      const d=r.details||{};
      const facts={...d};if(r.time)facts[r.time_kind==='individual'?'official_time':'winner_time']=r.time;
      return `<tr><td>${esc(dateFormat(r.date))}<small>${esc(r.track)} · ${esc(r.country)}</small></td><td><a class="text-link" href="${safeURL(d.race_url||r.source_url)}" target="_blank" rel="noopener noreferrer">${esc(r.race_name)} ↗</a></td><td>${r.distance?esc(r.distance)+' m':'Distancia sin publicar'}<small>${esc(r.surface||'Superficie sin publicar')}</small></td><td><strong>${Number.isInteger(r.position)?r.position+'º':esc(r.finish_status||'Sin puesto publicado')}</strong>${r.field_size?'<small>de '+r.field_size+' participantes</small>':''}</td><td><span class="campaign-field-label">Jinete</span>${esc(r.jockey||'Sin publicar')}</td><td><details class="race-details"><summary>Ver detalles</summary><dl>${Object.entries(detailLabels).filter(([k])=>facts[k]!=null&&facts[k]!=='').map(([k,label])=>`<div><dt>${esc(label)}</dt><dd>${esc(facts[k])}</dd></div>`).join('')}</dl>${d.alternate_race_url?`<a href="${safeURL(d.alternate_race_url)}" target="_blank" rel="noopener noreferrer">Segundo registro de la carrera ↗</a><br>`:''}${d.other_source_url?`<a href="${safeURL(d.other_source_url)}" target="_blank" rel="noopener noreferrer">Ficha de Hong Kong ↗</a><br>`:''}${d.archive_url?`<a href="${safeURL(d.archive_url)}" target="_blank" rel="noopener noreferrer">Archivo consultado ↗</a><br>`:''}${d.video_url?`<a href="${safeURL(d.video_url)}" target="_blank" rel="noopener noreferrer">Ver video ↗</a><br>`:''}<a href="${safeURL(r.source_url)}" target="_blank" rel="noopener noreferrer">Fuente de la actuación ↗</a><small>Consulta: ${esc(r.fetched_at?.slice(0,10)||'Sin fecha')}</small></details></td></tr>`;
    }).join('')}</tbody></table></div><div class="campaign-pagination" ${pages===1?'hidden':''}><button class="button light" data-campaign-prev ${page===1?'disabled':''}>Anterior</button><span>${page} / ${pages}</span><button class="button light" data-campaign-next ${page===pages?'disabled':''}>Siguiente</button></div>`;
    target.querySelector('[data-campaign-prev]').onclick=()=>{page--;render()};
    target.querySelector('[data-campaign-next]').onclick=()=>{page++;render()};
  }
  root.querySelectorAll('.campaign-filters select').forEach(select=>select.onchange=()=>{page=1;render()});
  render();
}

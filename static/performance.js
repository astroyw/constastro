import {esc} from './ui.js';
import {PROFILES} from './affinity.js';
export const METHOD_VERSION='campana-regularizada-v2';
export const PRIOR_WEIGHT=4;
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const surface=s=>({arena:'dirt',dirt:'dirt',cesped:'turf',turf:'turf',grass:'turf',pasto:'turf'})[fold(s)];
function sourceURL(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}}
function depths(root,nodes){
  const result=new Map(),queue=[[root,0]];
  for(let i=0;i<queue.length;i++){
    const [id,d]=queue[i];if(!id||d>3||!nodes.has(id)||(result.has(id)&&result.get(id)<=d))continue;
    result.set(id,d);const h=nodes.get(id);queue.push([h.sire_id,d+1],[h.dam_id,d+1]);
  }return result;
}
// Explicit heuristic with a neutral prior. Never a calibrated genetic prediction.
export function performance(sire,dam,horses,results){
  const nodes=new Map(horses.map(h=>[h.id,h]));
  if(!nodes.has(sire)||!nodes.has(dam)||sire===dam)throw new Error('Seleccioná dos caballos registrados y diferentes.');
  const aDepth=depths(sire,nodes),bDepth=depths(dam,nodes),races=new Map();
  for(const r of results){
    if(!aDepth.has(r.horse_id)&&!bDepth.has(r.horse_id))continue;
    if(!sourceURL(r.source_url)||!Number.isFinite(r.distance)||r.distance<=0||!surface(r.surface))continue;
    if(!Number.isInteger(r.position)||r.position<1||r.position>100)continue;
    const hasField=r.field_size!==null&&r.field_size!==undefined;
    if(hasField&&(!Number.isInteger(r.field_size)||r.field_size<2||r.position>r.field_size))continue;
    if(!r.race_id&&!(r.country&&r.track&&r.date&&r.race_name))continue;
    const key=JSON.stringify([r.horse_id,r.race_id||[r.country,r.track,r.date,r.race_name]]),previous=races.get(key);
    if(previous===null)continue;
    if(previous&&(['position','distance'].some(f=>previous[f]!==r[f])||surface(previous.surface)!==surface(r.surface)||(previous.hasField&&hasField&&previous.field_size!==r.field_size))){races.set(key,null);continue}
    const quality=hasField?1:0.5;
    const value=hasField?(r.field_size-r.position)/(r.field_size-1):1/r.position;
    // An otherwise identical row with official field size supersedes the weaker
    // observation; order does not decide the score. Preserve both citations.
    const sources=new Set([...(previous?.sources||[]),sourceURL(r.source_url)]);
    if(!previous||hasField&&!previous.hasField)races.set(key,{...r,key,quality,value,hasField,sources});
    else previous.sources=sources;
  }
  function branch(rows,map){
    const grouped=new Map();
    for(const r of rows){if(!map.has(r.horse_id))continue;if(!grouped.has(r.horse_id))grouped.set(r.horse_id,[]);grouped.get(r.horse_id).push(r)}
    let delta=0,totalWeight=0,influence=0;
    const details=[];
    for(const [id,starts] of grouped){
      const depth=map.get(id),weight=2**-depth,n=starts.reduce((sum,r)=>sum+r.quality,0);
      const observation=starts.reduce((sum,r)=>sum+r.quality*r.value,0);
      const adjusted=(PRIOR_WEIGHT*0.5+observation)/(PRIOR_WEIGHT+n);
      delta+=weight*(adjusted-0.5);influence+=weight*n/(PRIOR_WEIGHT+n);totalWeight+=weight;
      details.push({id,name:nodes.get(id).name||id,depth,starts:starts.length,effectiveStarts:n,value:adjusted,weight});
    }
    const denominator=Math.max(1,totalWeight),starts=rows.filter(r=>map.has(r.horse_id));
    return {value:0.5+delta/denominator,influence:influence/denominator,starts:starts.length,horseCount:grouped.size,
      generations:[...new Set(details.map(h=>h.depth))].sort(),directStarts:starts.filter(r=>map.get(r.horse_id)===0).length,
      keys:new Set(starts.map(r=>r.key)),details};
  }
  return PROFILES.map(p=>{
    const rows=[...races.values()].filter(r=>r&&surface(r.surface)===p.surface&&Math.abs(r.distance-p.distance)<=200);
    const a=branch(rows,aDepth),b=branch(rows,bDepth),unique=new Set([...a.keys,...b.keys]).size;
    const shared=[...a.keys].filter(k=>b.keys.has(k)).length,relative=rows.filter(r=>r.hasField).length;
    const score=Math.max(0,Math.min(100,Math.round(50*(a.value+b.value)+1e-10)));
    const confidence=unique===0?'Sin evidencia':unique>=30&&a.horseCount>=3&&b.horseCount>=3&&a.directStarts>=3&&b.directStarts>=3&&relative/unique>=0.8?'Moderada':'Baja';
    return {...p,score,confidence,basis:unique===0?'neutral':a.starts===0||b.starts===0?'one_branch':'regularized',
      sireStarts:a.starts,damStarts:b.starts,sireHorses:a.horseCount,damHorses:b.horseCount,
      uniqueStarts:unique,sharedStarts:shared,horseCount:new Set(rows.map(r=>r.horse_id)).size,
      relativeStarts:relative,rankOnlyStarts:unique-relative,sireGenerations:a.generations,damGenerations:b.generations,
      sireValue:100*a.value,damValue:100*b.value,evidenceWeight:50*(a.influence+b.influence),
      sireDetails:a.details,damDetails:b.details,
      sources:[...new Set(rows.flatMap(r=>[...r.sources]))].sort(),method:METHOD_VERSION};
  });
}
export function familyIds(parents, nodes) {
  const ids = new Set();
  for (const parent of new Set(parents)) {
    for (const id of depths(parent, nodes).keys()) ids.add(id);
  }
  return ids;
}

function branchBreakdown(label, rows) {
  if (!rows.length) return `<h4>${label}</h4><p>Sin actuaciones utilizables. Valor neutral de 50.</p>`;
  return `<h4>${label}</h4><ul>${rows.map(h => `<li>
    <button type="button" class="horse-name-button" data-horse="${esc(h.id)}">${esc(h.name)}</button>
    · ${h.depth ? 'generación '+h.depth : 'progenitor'} · ${h.starts} ${h.starts===1?'actuación':'actuaciones'}
    · valor ajustado ${(h.value*100).toFixed(1)}/100
  </li>`).join('')}</ul>`;
}

function profileBreakdown(p, title) {
  const basis = {
    neutral:'Base neutral de 50 por falta de actuaciones utilizables.',
    one_branch:'La rama sin actuaciones mantiene el valor neutral de 50.',
    regularized:'Ambas ramas aportan antecedentes.'
  };
  return `<div class="profile-breakdown">
    ${title ? `<h3>${title}</h3>` : ''}
    <p>${p.score} / 100 · ${basis[p.basis]}</p>
    <p>${p.sireStarts} actuaciones paternas (${p.sireHorses} caballos) · ${p.damStarts} maternas (${p.damHorses} caballos)</p>
    <p>${p.uniqueStarts} actuaciones únicas · ${p.sharedStarts} compartidas entre ramas · ${p.relativeStarts} con total de participantes · ${p.rankOnlyStarts} con puesto solamente.</p>
    <p>Peso de los antecedentes en el cálculo · ${p.evidenceWeight.toFixed(1)} %</p>
    <p>Promedio redondeado de la rama paterna (${p.sireValue.toFixed(1)}/100) y la materna (${p.damValue.toFixed(1)}/100).</p>
    ${branchBreakdown('Rama paterna',p.sireDetails)}${branchBreakdown('Rama materna',p.damDetails)}
    ${p.sources.length ? `<h4>Fuentes</h4><ul>${p.sources.map((source,i)=>`<li><a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Registro ${i+1}</a></li>`).join('')}</ul>` : ''}
  </div>`;
}

function scoreCell(p, title) {
  const evidence = p.uniqueStarts
    ? `${p.uniqueStarts} ${p.uniqueStarts===1?'actuación única':'actuaciones únicas'} · ${p.horseCount} ${p.horseCount===1?'caballo':'caballos'}`
    : '';
  const oneBranch = p.sireStarts ? 'Solo rama paterna' : 'Solo rama materna';
  return `<div class="profile-score" data-starts="${p.uniqueStarts}" data-index="${p.uniqueStarts?p.score:-1}">
    ${title ? `<span class="profile-candidate">${title}</span>` : ''}
    <div class="profile-rating">
      <strong>${p.uniqueStarts ? p.score+' / 100' : 'Sin evidencia'}</strong>
      <meter ${p.uniqueStarts?'':'hidden'} min="0" max="100" value="${p.score}" aria-label="Índice ${esc(p.name)} ${title}"></meter>
    </div>
    <div class="profile-support">
      ${evidence ? `<small>${evidence}</small>` : ''}
      <small ${p.uniqueStarts?'':'hidden'}>Confianza: ${esc(p.confidence)}</small>
      ${p.basis === 'one_branch' ? `<small class="one-branch">${oneBranch}</small>` : ''}
    </div>
  </div>`;
}

export function sortProfiles(result, key) {
  const list = result.querySelector('.comparison-list');
  const rows = [...list.children].sort((a,b) => {
    const delta = key === 'distance' ? 0 : Number(b.dataset[key]) - Number(a.dataset[key]);
    return delta || Number(a.dataset.distance) - Number(b.dataset.distance);
  });
  list.append(...rows);
}

export function performancePanel(scores, otherScores, names = []) {
  const titles = names.map((name,i)=>`${i===0?'A':'B'} · ${esc(name)}`);
  const paired = Boolean(otherScores);
  const other = new Map(otherScores?.map(p=>[p.name,p]));
  const options = paired
    ? `<option value="starts">Más actuaciones · A</option><option value="startsB">Más actuaciones · B</option>
       <option value="index">Mayor índice · A</option><option value="indexB">Mayor índice · B</option>`
    : '<option value="starts">Por actuaciones documentadas</option><option value="index">Por índice orientativo</option>';
  const profiles = [...scores].sort((a,b)=>a.distance-b.distance).map(p => {
    const second = other.get(p.name);
    const both = paired ? [p, second] : [p];
    return `<article data-distance="${p.distance}" data-starts="${p.uniqueStarts}" data-index="${p.uniqueStarts?p.score:-1}"
      ${paired ? `data-starts-b="${second.uniqueStarts}" data-index-b="${second.uniqueStarts?second.score:-1}"` : ''}>
      <div class="profile-distance"><h3>${p.distance} m · ${esc(p.label)}</h3><small>${esc(p.name)}</small></div>
      ${both.map((score,i)=>scoreCell(score,titles[i] || '')).join('')}
      <details><summary>Datos y cálculo de ${esc(p.name)}</summary>
        <div class="profile-sources">${both.map((score,i)=>profileBreakdown(score,titles[i])).join('')}</div>
      </details>
    </article>`;
  });
  return `<section class="panel form-panel affinity-panel">
    <h2>Índice orientativo por distancia</h2>
    <p>Escala de 0 a 100 según las actuaciones familiares en cada superficie, con un margen de ±200 m.</p>
    <label class="cross-sort">Ordenar perfiles <select data-cross-order><option value="distance">Por distancia</option>${options}</select></label>
    <div class="affinity-grid comparison-list ${paired ? 'paired-list' : ''}">${profiles.join('')}</div>
    <details><summary>Fórmula y alcance del índice</summary><p>Se usan actuaciones documentadas en la superficie indicada y a ±200 m. Con participantes oficiales conocidos, cada resultado vale (participantes − puesto) / (participantes − 1), con peso q = 1. Cuando sólo consta el puesto, se usa el indicador auxiliar 1 / puesto con peso q = ½; no se inventa la cantidad de participantes. Las filas inválidas, sin fuente o con contradicciones se excluyen y las carreras repetidas se cuentan una sola vez por caballo.</p><p>Para cada caballo: valor ajustado = (2 + Σ(q × resultado)) / (4 + Σq). Los números 2 y 4 expresan una base neutral de 50 y cuatro unidades de regularización elegidas para moderar muestras pequeñas; no son carreras observadas ni parámetros calibrados. Después se pondera la cercanía: progenitor 1, padres ½, abuelos ¼, bisabuelos ⅛. Cada ID aparece una vez, a su generación más cercana.</p><p>Para cada rama: B = 0,5 + Σ(peso × (valor ajustado − 0,5)) / máximo(1, Σpeso). Así, un ancestro lejano aislado no ocupa toda la rama. Índice final = redondear(50 × (B paterna + B materna)). Si ninguna rama aporta actuaciones, el resultado matemático es 50/100 en todas las categorías: es el punto de partida, no una aptitud comprobada. Con una sola rama documentada, la otra mantiene 50.</p><p>La confianza describe la evidencia disponible, no una confianza estadística. Es «Sin evidencia» cuando todo procede de la base neutral; «Baja» con observaciones; y «Moderada» a partir de 30 actuaciones únicas, tres caballos por rama, tres actuaciones de cada progenitor y al menos 80 % con participantes oficiales conocidos. Un ancestro compartido no multiplica la cantidad de evidencia única.</p><p>El índice no ajusta clase de carrera, edad, entrenamiento o estado físico. Los indicadores de posición relativa y puesto recíproco no son equivalentes; el segundo recibe la mitad de peso. Las categorías son referencias y no determinan elegibilidad por edad o sexo, incluidas las restricciones de Distaff. Tampoco prueba la capacidad de una cría ni sustituye pruebas de ADN.</p></details></section>`;
}

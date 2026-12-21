import {analyze,pedigree} from './genetics.js';

export function createSnapshotAPI(data) {
  const maps={real:new Map(data.horses.real.map(h=>[h.id,h])),demo:new Map(data.horses.demo.map(h=>[h.id,h]))};
  return async function api(path,options={}) {
    const url=new URL(path,'https://linaje.invalid'),p=url.pathname,method=(options.method||'GET').toUpperCase();
    const demo=url.searchParams.get('demo')==='true',mode=demo?'demo':'real';
    if(method==='POST'&&p==='/api/compatibility') {
      const body=JSON.parse(options.body);
      const resolve = id => body.demo ? id : data.aliases?.[id] || id;
      return analyze(resolve(body.sire_id),resolve(body.dam_id),data.horses[body.demo?'demo':'real']);
    }
    if(method!=='GET')throw new Error('Las incorporaciones se realizan durante el mantenimiento de la base.');
    if(p==='/api/bootstrap')return {
      horses:data.horses[mode],stats:data.stats[mode],countries:data.countries,sources:data.sources,
      config:{read_only:true,reference_checks:data.reference_checks||[]}
    };
    if(p==='/api/config')return {read_only:true,reference_checks:data.reference_checks||[]};
    if(p==='/api/health')return {status:'ok',edition:'static'};
    if(p==='/api/countries')return data.countries;
    if(p==='/api/sources')return data.sources;
    if(p==='/api/stats')return data.stats[mode];
    if(p==='/api/horses') {
      const country=url.searchParams.get('country'),q=(url.searchParams.get('q')||'').toLocaleLowerCase();
      return data.horses[mode].filter(h=>(!country||h.country===country)&&(!q||h.name.toLocaleLowerCase().includes(q))&&(url.searchParams.get('featured')!=='true'||h.featured));
    }
    if(p.startsWith('/api/horses/')) {
      const requested=decodeURIComponent(p.slice('/api/horses/'.length));
      const id=demo ? requested : data.aliases?.[requested] || requested, horse=maps[mode].get(id);
      if(!horse)throw new Error('No se encontró el caballo en esta base.');
      return {horse,reviewed_enrichments:demo?[]:(data.manual_reviews||[]).filter(r=>r.id===id),original_target:demo?null:(data.original_targets||[]).includes(id),verification:demo?null:data.verification?.[id],pedigree:pedigree(id,maps[mode]),campaign:demo?[]:data.results.filter(r=>r.horse_id===id),campaign_reviews:demo?[]:(data.campaign_reviews||[]).filter(r=>r.horse_id===id)};
    }
    if(p==='/api/rankings')return data.ranking_sets;
    if(p.startsWith('/api/rankings/')) {
      const ranking=data.rankings.find(r=>r.ranking.id===decodeURIComponent(p.slice('/api/rankings/'.length)));
      if(!ranking)throw new Error('No se encontró ese ranking.');
      return ranking;
    }
    if(p==='/api/results/by-horse') {
      const ids = new Set(url.searchParams.getAll('horse_id'));
      return data.results.filter(r => ids.has(r.horse_id));
    }
    if(p==='/api/results') {
      const country=url.searchParams.get('country')||'URU',track=url.searchParams.get('track'),date=url.searchParams.get('on_date');
      const rows=data.results.filter(r=>r.country===country&&(!track||r.track===track)&&(!date||r.date===date));
      if(!url.searchParams.has('page'))return rows;
      const pageSize=25, start=(Number(url.searchParams.get('page'))-1)*pageSize;
      // The snapshot stores results newest first. Preserve that order by race.
      const groups=new Map();
      for(const row of rows){
        const key=JSON.stringify(row.race_id?[row.race_id]:[row.country,row.date,row.track,row.race_name]);
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(row);
      }
      const races=[...groups.values()];
      return {races:races.slice(start,start+pageSize),has_next:races.length>start+pageSize};
    }
    throw new Error('Esta consulta no está disponible en la edición publicada.');
  };
}

let snapshot;
const bootstraps=new Map();
export async function api(path,options) {
  if(path.startsWith('/api/bootstrap?')) {
    const mode=new URLSearchParams(path.split('?')[1]).get('demo')==='true'?'demo':'real';
    if(!bootstraps.has(mode)) {
      const load=fetch(new URL(`../data/bootstrap-${mode}.json`,import.meta.url))
        .then(response=>{
          if(!response.ok)throw new Error('No se pudo cargar el catálogo publicado.');
          return response.json();
        }).catch(error=>{bootstraps.delete(mode);throw error});
      bootstraps.set(mode,load);
    }
    return bootstraps.get(mode);
  }
  if(!snapshot)snapshot=fetch(new URL('../data/site.json',import.meta.url)).then(r=>{
    if(!r.ok)throw new Error('No se pudo cargar la base publicada.');
    return r.json();
  }).then(createSnapshotAPI).catch(e=>{snapshot=undefined;throw e});
  return (await snapshot)(path,options);
}

// Wright's pedigree method, shared by the static edition and its parity checks.
export function validateGraph(horses) {
  const nodes=new Map(horses.map(h=>[h.id,h])),visiting=new Set(),done=new Set();
  function visit(id) {
    if(visiting.has(id))throw new Error('El pedigree contiene un ciclo de parentesco.');
    if(done.has(id))return;
    const h=nodes.get(id);
    if(!h)throw new Error(`Falta el registro del progenitor ${id}.`);
    visiting.add(id);
    if(visiting.size>100)throw new Error('El pedigree supera 100 generaciones encadenadas.');
    if(h.sire_id&&h.sire_id===h.dam_id)throw new Error('Un caballo no puede tener el mismo padre y madre.');
    for(const [key,sex] of [['sire_id','M'],['dam_id','H']]) {
      if(!h[key])continue;
      visit(h[key]);
      const p=nodes.get(h[key]);
      if(![sex,'U'].includes(p.sex||'U'))throw new Error('El sexo de un progenitor no coincide con su relación.');
      if(h.birth_year&&p.birth_year&&p.birth_year>=h.birth_year)throw new Error('Un progenitor debe haber nacido antes que su descendiente.');
    }
    visiting.delete(id);done.add(id);
  }
  for(const id of nodes.keys())visit(id);
  return nodes;
}

export function pedigree(id,nodes,generations=3) {
  function branch(ident,depth,path) {
    if(depth>generations)return null;
    const h=nodes.get(ident);
    return {...(h||{id:null,name:'Sin registrar'}),depth,path,
      sire:branch(h?.sire_id,depth+1,path+'s'),dam:branch(h?.dam_id,depth+1,path+'d')};
  }
  return branch(id,0,'');
}

export function analyze(sireId,damId,horses) {
  const nodes=validateGraph(horses);
  if(!nodes.has(sireId)||!nodes.has(damId))throw new Error('Seleccioná dos caballos registrados.');
  if(sireId===damId)throw new Error('Seleccioná dos caballos diferentes.');
  if(nodes.get(sireId).sex!=='M'||nodes.get(damId).sex!=='H')throw new Error('El cruce requiere un padrillo y una yegua con sexo registrado.');
  const ranks=new Map(),coefficients=new Map();
  function rank(id) {
    if(!id)return -1;
    if(!ranks.has(id)) {
      const h=nodes.get(id);
      ranks.set(id,1+Math.max(rank(h.sire_id),rank(h.dam_id)));
    }
    return ranks.get(id);
  }
  const parents=id=>[nodes.get(id).sire_id,nodes.get(id).dam_id];
  const dependencies=new Map();

  function kinship(a,b) {
    if(!a||!b)return 0;
    const key=JSON.stringify([a,b]);
    if(coefficients.has(key))return coefficients.get(key);
    let result, children=[];
    if(a===b) {
      result=(1+kinship(...parents(a)))/2;
    } else {
      if(rank(a)<rank(b))[a,b]=[b,a];
      children=parents(a).filter(Boolean).map(parent=>[parent,b]);
      result=children.reduce((sum,child)=>sum+kinship(...child),0)/2;
    }
    coefficients.set(key,result);
    dependencies.set(key,children);
    return result;
  }

  function ancestors(root,maxDepth=Infinity) {
    const found=new Map();
    let levels=new Map([[root,1]]),count=0;
    for(let depth=0;levels.size&&depth<=maxDepth;depth++) {
      const next=new Map();
      for(const [id,occurrences] of levels) {
        if(!found.has(id))found.set(id,[]);
        found.get(id).push(depth);
        if(depth)count+=occurrences;
        for(const parent of parents(id)) {
          if(parent)next.set(parent,(next.get(parent)||0)+occurrences);
        }
      }
      levels=next;
    }
    return {found,count};
  }

  const coefficient=kinship(sireId,damId)*100;
  const weights=new Map([[JSON.stringify([sireId,damId]),1]]),contributions=new Map();
  for(const [key,children] of [...dependencies].reverse()) {
    const weight=weights.get(key);
    if(!weight)continue;
    const [a,b]=JSON.parse(key);
    if(a===b)contributions.set(a,weight*kinship(a,a)*100);
    for(const child of children) {
      const childKey=JSON.stringify(child);
      weights.set(childKey,(weights.get(childKey)||0)+weight/2);
    }
  }
  const sireGenerations=contributions.size?ancestors(sireId).found:new Map();
  const damGenerations=contributions.size?ancestors(damId).found:new Map();
  const breakdown=[...contributions.keys()].sort().sort((a,b)=>contributions.get(b)-contributions.get(a))
    .map(id=>({id,name:nodes.get(id).name,percentage_points:contributions.get(id),
      sire_generations:sireGenerations.get(id),dam_generations:damGenerations.get(id)}));

  const a=ancestors(sireId,3),b=ancestors(damId,3);
  const shared=[...a.found.keys()].filter(id=>id!==sireId&&id!==damId&&b.found.has(id)).sort()
    .map(id=>({id,name:nodes.get(id).name,sire_generations:a.found.get(id),dam_generations:b.found.get(id)}));
  // Coefficients are binary fractions. Match Python's even rounding at exact
  // decimal midpoints (e.g. 0.1953125%), rather than JavaScript's toFixed rule.
  const scaled=coefficient*1e6,whole=Math.floor(scaled),fraction=scaled-whole;
  const rounded=fraction>.5||fraction===.5&&whole%2?whole+1:whole;
  return {coefficient:rounded/1e6,coverage:Number(((a.count+b.count)/28*100).toFixed(1)),
    known_slots:a.count+b.count,total_slots:28,shared_ancestors:shared,wright_contributions:breakdown,
    method:'Coeficiente de consanguinidad esperado de la cría (Wright). Usa todos los ancestros guardados; cobertura y lista compartida muestran las primeras tres generaciones.',
    limitations:'Los fundadores sin datos se consideran no emparentados. Un valor bajo con pedigree incompleto puede subestimar la consanguinidad. No es una prueba de ADN ni predice salud, fertilidad o rendimiento. Consultá a un veterinario genetista antes de decidir un cruce.'};
}

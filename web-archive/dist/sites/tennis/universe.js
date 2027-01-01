import {makeRenderer, project} from './universe-particles.js';
const root=document.querySelector('.universe');
const stage=root.querySelector('.u-stage');
const fallback=stage.querySelector('.u-fallback');
const canvas=stage.querySelector('canvas');
const controls=root.querySelector('.u-controls'), filters=root.querySelector('.u-filters');
const preview=root.querySelector('.u-preview'), layer=stage.querySelector('.u-nodes'), lines=stage.querySelector('.u-lines');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const colors={technique:'#eee7a2',footwork:'#d1b0ef',tactics:'#ecae88',science:'#99ccdc',training:'#c9e986',learning:'#b5c2f3'};
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const TAU=2*Math.PI;
function sphere(i,n){
  const y=1-2*(i+.5)/n, r=Math.sqrt(1-y*y), a=i*2.399963;
  return [r*Math.cos(a),y,r*Math.sin(a)];
}
function element(tag,text,cls){
  const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;
}
function button(text,act){const b=element('button',text);b.type='button';b.onclick=act;return b;}
function link(text,href){const a=element('a',text);a.href=href;return a;}
function network(data){
  const nodes=new Map(), edges=[], adjacent=new Map();
  function add(key,label,role,group,article=null){
    nodes.set(key,{key,label,role,group,article});adjacent.set(key,new Set());
  }
  function connect(a,b,type){
    edges.push({a,b,type});adjacent.get(a).add(b);adjacent.get(b).add(a);
  }
  for(const [key,name] of Object.entries(data.categories))add('category:'+key,name,'category',key);
  for(const [key,name] of Object.entries(data.topics)){
    const members=data.nodes.filter(n=>n.topics.includes(key));
    add('topic:'+key,name,'topic',members[0]?.category);
  }
  for(const n of data.nodes){
    add(n.id,n.short_title,'article',n.category,n);
    connect('category:'+n.category,n.id,'membership');
    for(const t of n.topics)connect('topic:'+t,n.id,'membership');
  }
  for(const edge of data.edges)connect(edge.a,edge.b,'reference');
  const list=[...nodes.values()], groups=Object.keys(data.categories);
  list.forEach((n,i)=>{
    n.ball=sphere(i,list.length);const a=TAU*groups.indexOf(n.group)/Math.max(1,groups.length)+.3;
    const spread=n.role==='category'?0:.46;
    n.anchor=[.72*Math.cos(a),.61*Math.sin(a),.24*Math.cos(a*2)];
    n.graph=n.anchor.map((v,j)=>v+spread*n.ball[j]);n.vel=[0,0,0];
  });
  // Settle once. Links draw peers together, anchors retain clusters, and spatial
  // bins keep the collision pass local as the article collection grows.
  for(let tick=0;tick<65;tick++){
    const cells=new Map(), cell=.36, index=(v)=>Math.floor(v/cell);
    for(const n of list){
      const [x,y,z]=n.graph.map(index);
      for(let a=x-1;a<=x+1;a++)for(let b=y-1;b<=y+1;b++)for(let c=z-1;c<=z+1;c++){
        for(const m of cells.get([a,b,c].join('/'))||[]){
          const delta=n.graph.map((v,j)=>v-m.graph[j]), d=Math.max(.002,Math.hypot(...delta));
          if(d<cell)delta.forEach((v,j)=>{const f=.15*(cell-d)*v/d;n.vel[j]+=f;m.vel[j]-=f;});
        }
      }
      const key=[x,y,z].join('/');if(!cells.has(key))cells.set(key,[]);cells.get(key).push(n);
    }
    for(const edge of edges){
      const a=nodes.get(edge.a),b=nodes.get(edge.b), delta=a.graph.map((v,j)=>b.graph[j]-v);
      const d=Math.max(.01,Math.hypot(...delta)), target=edge.type==='reference'?.78:.42;
      delta.forEach((v,j)=>{const f=.011*(d-target)*v/d;a.vel[j]+=f;b.vel[j]-=f;});
    }
    for(const n of list)n.graph.forEach((v,j)=>{
      n.vel[j]=(n.vel[j]+(n.anchor[j]-v)*.012)*.73;n.graph[j]+=n.vel[j];
    });
  }
  return {list,nodes,edges,adjacent};
}
async function start(){
  const response=await fetch('universe.json');if(!response.ok)throw Error('graph unavailable');
  const data=await response.json(), {list,nodes,edges,adjacent}=network(data);
  let renderer=makeRenderer(canvas), mode=root.dataset.mode, mix=mode==='graph'?1:0;
  let yaw=-.55,pitch=.45,zoom=1, selected=null, hover=null, paused=reduced.matches;
  let target=null, lastInteraction=0, frame=0, lastTime=0, visible=true, disposed=false;
  const historyStack=[], params=new URLSearchParams(location.search);
  const dropdowns=filters.querySelectorAll('select'), storage='fieldnotes-universe-v1';
  const readState=()=>{try{return JSON.parse(sessionStorage.getItem(storage)||'{}');}catch{return {};}};
  const saved=readState();
  if(typeof saved.paused==='boolean')paused=saved.paused||reduced.matches;
  const restore=params.has('resume');
  if(restore){
    if(saved.mode==='graph'||saved.mode==='ball')mode=saved.mode;
    if([saved.yaw,saved.pitch,saved.zoom].every(Number.isFinite)){yaw=saved.yaw;pitch=saved.pitch;zoom=clamp(saved.zoom,.55,1.7);}
    dropdowns[0].value=saved.category||'';dropdowns[1].value=saved.topic||'';
  }
  mix=mode==='graph'?1:0;
  function save(){try{sessionStorage.setItem(storage,JSON.stringify({yaw,pitch,zoom,mode,paused,selected,category:dropdowns[0].value,topic:dropdowns[1].value}));}catch{}}
  let allowed=new Set(), neighborhood=0;
  function scope(){
    const cat=dropdowns[0].value, topic=dropdowns[1].value, articles=data.nodes.filter(n=>(!cat||n.category===cat)&&(!topic||n.topics.includes(topic)));
    allowed=new Set(articles.flatMap(n=>[n.id,'category:'+n.category,...n.topics.map(t=>'topic:'+t)]));
    root.querySelector('.u-no-results').hidden=articles.length>0;
    if(neighborhood && selected){
      let frontier=[selected], keep=new Set(frontier);
      for(let i=0;i<neighborhood;i++){
        const next=[];for(const key of frontier)for(const id of adjacent.get(key)||[]){
          if(nodes.get(selected).role==='article'&&nodes.get(id).role!=='article')continue;
          if(!keep.has(id)){keep.add(id);next.push(id);}
        }frontier=next;
      }
      allowed=new Set([...allowed].filter(key=>keep.has(key)));
    }
  }
  for(const n of list){
    const b=button('',()=>focus(n.key));b.className='u-node';b.dataset.role=n.role;b.dataset.key=n.key;
    b.style.setProperty('--tint',colors[n.group]||'#cee2ac');b.setAttribute('aria-label',n.article?.title||n.label);
    b.append(element('span',n.label));layer.append(b);n.el=b;
    const highlight=()=>{hover=n.key;lastInteraction=performance.now();wake();};
    const clear=()=>{hover=null;lastInteraction=performance.now();wake();};
    b.onpointerenter=highlight;b.onpointerleave=clear;b.onfocus=highlight;b.onblur=clear;
  }
  for(const edge of edges){
    edge.el=document.createElementNS('http://www.w3.org/2000/svg','line');
    edge.el.setAttribute('stroke',edge.type==='reference'?'#aabcca':'#799185');
    if(edge.type==='membership')edge.el.setAttribute('stroke-dasharray','3 5');
    lines.append(edge.el);
  }
  root.querySelector('.u-hero').prepend(preview);
  function renderPreview(){
    preview.replaceChildren();preview.hidden=!selected;if(!selected)return;
    const n=nodes.get(selected), article=n.article;
    const header=element('header');header.append(element('h2',article?.title||n.label));
    const close=button('×',()=>focus(null));close.className='close';close.setAttribute('aria-label','关闭预览');header.append(close);preview.append(header);
    if(article){
      preview.append(element('small',[data.categories[n.group],article.kind,...article.tags].filter(Boolean).join(' · ')),element('p',article.summary));
      const read=link('阅读文章',article.url+'?from=universe');read.onclick=save;preview.append(read);
    }else{
      preview.append(element('p',n.role==='category'?'这一分类收录的笔记':'与这个专题相关的笔记'));
      if(n.role==='topic')preview.append(link('浏览专题','topics/'+encodeURIComponent(n.key.slice(6))+'.html'));
    }
    const neighbors=element('div',null,'neighbors');
    for(const key of adjacent.get(n.key)){
      const m=nodes.get(key);if(m.role==='article')neighbors.append(button(m.label,()=>focus(key)));
    }
    if(neighbors.childElementCount)preview.append(element('small',article?'关联文章':'收录文章'),neighbors);
    if(mode==='graph'){
      const options=element('div',null,'neighbors');
      for(const [i,label] of ['完整网络','一阶邻居','两阶邻居'].entries()){
        const b=button(label,()=>{neighborhood=i;scope();renderPreview();wake();});b.setAttribute('aria-pressed',String(i===neighborhood));options.append(b);
      }preview.append(options);
    }
    if(historyStack.length)preview.append(button('上一个节点',()=>focus(historyStack.pop(),false)));
  }
  function aim(n){
    const p=mode==='ball'?n.ball:n.graph;
    const desired=Math.atan2(-p[0],p[2]), angle=Math.atan2(Math.sin(desired-yaw),Math.cos(desired-yaw));
    target={yaw:yaw+angle,pitch:Math.atan2(p[1],Math.hypot(p[0],p[2])),zoom:1.08};
  }
  function focus(key,remember=true,move=true){
    if(key&&!nodes.has(key))return;
    if(remember&&selected&&key&&selected!==key)historyStack.push(selected);
    const previous=selected;selected=key;hover=null;if(!key){historyStack.length=0;neighborhood=0;}
    if(key&&!allowed.has(key)){dropdowns[0].value='';dropdowns[1].value='';}
    scope();renderPreview();
    if(key && remember && matchMedia('(max-width:740px)').matches)preview.scrollIntoView({block:'nearest',behavior:'instant'});
    if(key&&move)aim(nodes.get(key));else target=null;
    if(!key&&previous&&document.activeElement===document.body)nodes.get(previous)?.el.focus({preventScroll:true});
    save();wake();
  }
  function setMode(next){
    mode=next;lastInteraction=performance.now();target=null;
    controls.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    filters.hidden=mode!=='graph';
    if(mode==='ball'){dropdowns.forEach(s=>s.value='');neighborhood=0;}
    scope();renderPreview();if(selected)aim(nodes.get(selected));save();wake();
  }
  for(const b of controls.querySelectorAll('[data-zoom]'))b.onclick=()=>{
    zoom=clamp(zoom*(b.dataset.zoom==='in'?1.2:1/1.2),.55,1.7);target=null;lastInteraction=performance.now();save();wake();
  };
  for(const b of controls.querySelectorAll('[data-mode]'))b.onclick=()=>setMode(b.dataset.mode);
  for(const s of dropdowns)s.onchange=()=>{focus(null);scope();save();wake();};
  filters.querySelector('button').onclick=()=>{dropdowns.forEach(s=>s.value='');yaw=-.55;pitch=.45;zoom=1;focus(null);};
  const motion=controls.querySelector('.u-motion');
  function motionLabel(){motion.textContent=paused?'恢复旋转':'暂停旋转';motion.setAttribute('aria-pressed',String(paused));}
  motion.onclick=()=>{paused=!paused;motionLabel();save();wake();};
  reduced.addEventListener('change',()=>{paused=reduced.matches;motionLabel();wake();});
  let drag=null;
  stage.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('button'))return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,moved:false};target=null;stage.setPointerCapture(e.pointerId);
  };
  stage.onpointermove=e=>{if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;
    if(drag.moved){yaw=drag.yaw+dx*.008;pitch=clamp(drag.pitch+dy*.008,-1.5,1.5);lastInteraction=performance.now();wake();}
  };
  stage.onpointerup=e=>{if(drag?.id!==e.pointerId)return;const click=!drag.moved;drag=null;lastInteraction=performance.now();if(click)focus(null);save();wake();};
  stage.onpointercancel=()=>{drag=null;wake();};
  stage.addEventListener('wheel',e=>{e.preventDefault();target=null;zoom=clamp(zoom*Math.exp(-e.deltaY*.0012),.55,1.7);lastInteraction=performance.now();wake();},{passive:false});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&selected)focus(null);});
  let w=0,h=0,dpr=1;
  function resize(){w=stage.clientWidth;h=stage.clientHeight;dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);wake();}
  function wake(){if(!frame&&visible&&!document.hidden&&!disposed)frame=requestAnimationFrame(draw);}
  function draw(now){
    frame=0;if(!w||!h||document.hidden||!visible||disposed)return;
    const dt=Math.min(50,now-(lastTime||now));lastTime=now;
    const goal=mode==='ball'?0:1, interpolation=reduced.matches?1:1-Math.exp(-Math.max(4,dt)/145);
    mix+= (goal-mix)*interpolation;if(Math.abs(goal-mix)<.002)mix=goal;
    if(target){
      yaw+=(target.yaw-yaw)*interpolation;
      pitch+=(target.pitch-pitch)*interpolation;
      zoom+=(target.zoom-zoom)*interpolation;
      if(Math.abs(yaw-target.yaw)+Math.abs(pitch-target.pitch)+Math.abs(zoom-target.zoom)<.003){target=null;save();}
    }
    const auto=!paused&&!selected&&!hover&&!drag&&mode==='ball';
    if(auto&&now-lastInteraction>1500)yaw+=dt*.000035;
    const view={w,h,dpr,radius:Math.min(w*.36,h*.42)*zoom,axes:[Math.cos(yaw),Math.sin(yaw),Math.cos(pitch),Math.sin(pitch)]};
    renderer.draw(view,1-mix);
    const active=hover||selected, labels=[];
    for(const n of list){
      const p=n.ball.map((v,j)=>v+(n.graph[j]-v)*mix);n.screen=project(p,view);
      const [x,y,z]=n.screen, show=allowed.has(n.key)&&(mix>.45||z>-.14||active===n.key);
      n.el.hidden=!show;if(!show)continue;
      n.el.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px)';
      n.el.style.zIndex=String(active===n.key?100:Math.round(10+5*z));
      n.el.classList.toggle('left-label',x>w*.59);n.el.classList.toggle('selected',n.key===selected);
      n.el.classList.toggle('dim',!!active&&active!==n.key&&!adjacent.get(active)?.has(n.key));
      n.el.classList.remove('label');
      if(n.key===active||(!active&&z>.03&&(n.role==='category'||(mode==='ball'&&n.role==='article'))))labels.push(n);
    }
    labels.sort((a,b)=>Number(b.key===active)-Number(a.key===active)||Number(b.role==='category')-Number(a.role==='category')||b.screen[2]-a.screen[2]);
    const placed=[];
    for(const n of labels){const [x,y]=n.screen;
      if(placed.length>=(w<450?2:4))continue;
      const width=Math.min(155, n.label.length*14+14);
      const left=x>w*.59?x-width-12:x+12, right=left+width;
      const collides=placed.some(box=>left<box.right+5 && right>box.left-5 && Math.abs(y-box.y)<35);
      const coversDot=list.some(m=>m!==n && !m.el.hidden && m.screen[0]>left-5 && m.screen[0]<right+5 && Math.abs(y-m.screen[1])<15);
      if(n.key!==active && (collides||coversDot||left<0||right>w))continue;
      n.el.classList.add('label');placed.push({left,right,y});}
    for(const edge of edges){
      const a=nodes.get(edge.a),b=nodes.get(edge.b), lit=active===edge.a||active===edge.b;
      const opacity=a.el.hidden||b.el.hidden?0:lit?.80:(edge.type==='reference'?.32:.20)*mix;
      edge.el.style.opacity=opacity;if(!opacity)continue;
      for(const [ix,n] of [a,b].entries()){edge.el.setAttribute('x'+(ix+1),n.screen[0]);edge.el.setAttribute('y'+(ix+1),n.screen[1]);}
    }
    if(auto||target||mix!==goal)wake();
  }
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)wake();}).observe(stage);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
  function degrade(){disposed=true;cancelAnimationFrame(frame);fallback.hidden=false;layer.hidden=true;lines.hidden=true;controls.hidden=true;filters.hidden=true;root.querySelector('.u-help').hidden=true;}
  canvas.addEventListener('webglcontextlost',degrade);
  addEventListener('pagehide',e=>{save();cancelAnimationFrame(frame);frame=0;if(!e.persisted){disposed=true;renderer.dispose();}});
  addEventListener('pageshow',wake);
  const initial=params.get('node')||(restore?saved.selected:null);
  controls.hidden=false;fallback.hidden=true;root.querySelector('.u-help').hidden=false;
  // Apply the saved filter only after all node, control and camera state exists.
  setMode(mode);if(initial&&nodes.has(initial))focus(initial,false,!restore||initial!==saved.selected);
  motionLabel();resize();
}
start().catch(()=>{fallback.hidden=false;controls.hidden=true;filters.hidden=true;layer.hidden=true;lines.hidden=true;});

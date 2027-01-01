const projects=[
 {
  "id": "herbs",
  "name": "点线面 · 本草环图",
  "cat": "中医药",
  "desc": "从六个维度探索中药之间的关系",
  "detail": "从章节、病证、来源、归经、炮制或配伍进入。点选一味药，沿环图查看它与其他药物的联系。",
  "keys": "中药图谱 本草 关系 知识图谱",
  "date": "2026.08"
 },
 {
  "id": "tennis",
  "name": "场边笔记",
  "cat": "网球",
  "desc": "一颗网球里的训练与比赛笔记",
  "detail": "转动粒子网球，点开技术和训练笔记，再沿关联阅读。也可以从文章目录进入，按问题查找练习。",
  "keys": "网球宇宙 Tennis Universe fieldnotes 网球知识卡片",
  "date": "2026.11"
 },
 {
  "id": "words",
  "name": "词间",
  "cat": "学习工具",
  "desc": "通过词根和词缀串联英语单词",
  "detail": "从 transport 开始，拆分词缀和词根，再跳到同源词。收录的单词并非全部配有关系图，词源解释来自个人笔记。",
  "keys": "英语词根图谱 单词",
  "date": "2026.11"
 },
 {
  "id": "circle",
  "name": "圆运动的古中医学",
  "cat": "中医药",
  "desc": "在同一张圆图上对照病机与治法",
  "detail": "选择方剂，在病与治之间切换，对照升降变化和方中各味药的落位。内容供课程学习。",
  "keys": "元运动 彭子益 圆运动 桂枝汤",
  "date": "2026.08"
 },
 {
  "id": "cat",
  "name": "Elastic 耄耋",
  "cat": "互动实验",
  "desc": "用手指揉捏一只会回弹的猫",
  "detail": "按住猫脸向任意方向拖动，观察松手时的弹性形变。",
  "keys": "猫咪 猫头 橘猫",
  "date": "2026.08"
 },
 {
  "id": "team",
  "name": "龙中医网球队训练手册",
  "cat": "网球",
  "desc": "从互相喂球到安排一堂完整训练课",
  "detail": "五篇文章依次涵盖训练组织、基础技术、渐进练习、完整训练课和观察检验。保留了文内目录和配图。",
  "keys": "校队 教程 训练计划",
  "date": "2026.10"
 },
 {
  "id": "formula",
  "name": "方 · 病机 · 病位",
  "cat": "中医药",
  "desc": "把人体病位与方药组成并排对照",
  "detail": "打开右上角菜单，点“方剂与方证”从 120 条记录中选方，拖动药物分组调整布局。这个版本使用浏览器本地存储，不读取或同步原站的私人修改。",
  "keys": "平面 极简 国庆 中药图谱 方剂 方证",
  "date": "2026.10"
 },
 {
  "id": "clinic",
  "name": "诊间",
  "cat": "学习工具",
  "desc": "支持手写和键盘输入的中医跟诊笔记",
  "detail": "新建一条匿名练习记录，切换键盘与手写输入，对照不同就诊记录。此处与原站分开存储，请勿录入可识别的患者信息。",
  "keys": "中医药 跟诊 学习台 诊断",
  "date": "2026.09"
 },
 {
  "id": "relation",
  "name": "舔了吗",
  "cat": "互动实验",
  "desc": "一段聊天里的关系互动测试",
  "detail": "可以用内置示例查看对话中的提问、回应和主动程度。结果仅供娱乐。",
  "keys": "情感耐力测试",
  "date": "2026.07"
 },
 {
  "id": "dog",
  "name": "大狗叫",
  "cat": "互动实验",
  "desc": "用速度刻度改变狗叫与表情",
  "detail": "点击图片听声音，调整速度观察表情的变化。使用原作音频，请注意音量。",
  "keys": "狗狗 声音",
  "date": "2026.07"
 }
];
const $=s=>document.getElementById(s);
const groups=['全部','中医药','网球','学习工具','互动实验'];
let group='全部',mode='grid',current=null,scroll=0,shown=projects;
const external=(url,title)=>'<a href="'+url+'" rel="noopener noreferrer" target="_blank">'+title+'</a>';
const cover=p=> {
 const src=({cat:'sites/cat/silicone-cat.png',dog:'sites/dog/media/dog-0.webp',circle:'covers/circle.svg',formula:'covers/formula.jpg'})[p.id]||'covers/'+p.id+'.webp';
 return '<div class="cover '+p.id+'">'+(p.id==='relation'?'<div class="art" aria-hidden="true">舔了吗<span style="position:absolute;right:2%;top:9%;font:800 7cqw Arial">✦</span></div>':'<img class="art" alt="" src="'+src+'">')+'</div>';
};
$('filters').innerHTML=groups.map(g=>'<button>'+g+'</button>').join('');
function draw(){
 const query=$('search').value.trim().toLowerCase().split(/\s+/);
 shown=projects.filter(p=>(group==='全部'||group===p.cat)&&query.every(q=>[p.name,p.cat,p.keys,p.desc,p.detail,p.date].join(' ').toLowerCase().includes(q)));
 $('total').textContent=String(shown.length).padStart(2,'0');
 $('results').textContent='共 '+shown.length+' 个作品';
 $('works').className=mode;
 $('works').innerHTML=shown.map(p=>'<a class="card" href="#work/'+p.id+'" id="card-'+p.id+'">'+cover(p)+'<div class="caption"><h2>'+p.name+'</h2><time datetime="'+p.date.replace(".","-")+'">'+p.date+'</time><p>'+p.desc+'</p></div></a>').join('');
 $('empty').hidden=shown.length>0;
 for(const el of $('filters').children)el.setAttribute('aria-pressed',el.textContent===group);
 document.querySelectorAll('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.mode===mode));
}
$('filters').onclick=e=>{if(e.target.tagName==='BUTTON'){group=e.target.textContent;draw()}};
document.querySelectorAll('[data-mode]').forEach(el=>el.onclick=()=>{mode=el.dataset.mode;draw()});
$('search').oninput=draw;
$('reset').onclick=()=>{group='全部';$('search').value='';draw()};
$('backTop').onclick=()=>window.scrollTo(0,0);
$('works').addEventListener('click',e=>{if(e.target.closest('a'))scroll=window.scrollY});
function popup(html){$('body').innerHTML=html;$('dialog').showModal()}
$('about').onclick=()=>popup('<small>WEB ARCHIVE &nbsp; / &nbsp; 2026</small><h2>Qjs</h2><p>学方剂时，我想把药物和病位画在一起。练网球时，我想在球场上找到一道问题，再回到笔记里找练法。这些网站就从这里开始。</p><p>这里收录了十件可交互的作品。点击封面即可体验，也可以单独打开作品。</p>');
$('info').onclick=()=>{
 const p=current;
 popup('<small>'+p.cat+' &nbsp; / &nbsp; '+p.date+'</small><h2>'+p.name+'</h2><p>'+p.detail+'</p><div class="links">'+external('sites/'+p.id+'/index.html','单独打开作品')+'</div>');
};
$('dialog').onclick=e=>{if(e.target===$('dialog')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close()}};
function navigate(){
 if($('dialog').open)$('dialog').close();
 const prior=current;
 current=projects.find(p=>location.hash==='#work/'+p.id);
 const files=location.hash==='#files';
 $('catalog').hidden=!!current||files;
 $('files').hidden=!files;
 $('foot').hidden=$('top').hidden=!!current;
 $('viewer').hidden=!current;
 document.documentElement.classList.toggle('open',!!current);
 $('homeLink').removeAttribute('aria-current');$('filesLink').removeAttribute('aria-current');
 $(files?'filesLink':'homeLink').setAttribute('aria-current','page');
 $('frame').replaceChildren();
 document.title=(current?current.name:files?'项目线索':'网站作品集')+' · Qjs';
 if(current){
  $('subtitle').textContent=current.name;
  $('original').href='./sites/'+current.id+'/index.html';
  $('original').title='在新标签页打开作品';
  const f=document.createElement('iframe');
  f.title=current.name;f.allow='fullscreen; clipboard-write';
  f.src='./sites/'+current.id+'/index.html';
  $('frame').append(f);
  f.addEventListener('load',()=>{try{f.contentWindow.addEventListener('keydown',e=>{if(e.key==='Escape'&&!f.contentDocument.querySelector('[role="dialog"],dialog[open]'))$('back').focus()})}catch{}});
  $('back').focus({preventScroll:true});
 }else{
  if(prior&&!files){$('card-'+prior.id)?.focus({preventScroll:true});window.scrollTo(0,scroll)}else window.scrollTo(0,0);
 }
}
$('next').onclick=()=>{const list=shown.includes(current)&&shown.length>1?shown:projects;location.hash='work/'+list[(list.indexOf(current)+1)%list.length].id};
window.addEventListener('keydown',e=>{
 if($('dialog').open)return;
 if(e.key==='/'&&!$('catalog').hidden&&document.activeElement!==$('search')){e.preventDefault();$('search').focus()}
 if(e.key==='Escape'&&current)location.hash='home';
});
history.scrollRestoration='manual';window.addEventListener('hashchange',navigate);draw();navigate();

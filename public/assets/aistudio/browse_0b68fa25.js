const db=Store.load(),PER=6;let page=1;
if(!Auth.user())$('#banner').innerHTML='<p class="block">You are browsing as a guest. <a href="login.html">Log in or sign up to reserve</a>.</p>';
const fill=(id,vals)=>$('#'+id).insertAdjacentHTML('beforeend',[...new Set(vals)].sort().map(v=>`<option>${esc(v)}</option>`).join(''));
fill('f-brand',db.vehicles.map(v=>v.brand));fill('f-model',db.vehicles.map(v=>v.model));fill('f-seats',db.vehicles.map(v=>v.seats));fill('f-trans',db.vehicles.map(v=>v.trans));fill('f-fuel',db.vehicles.map(v=>v.fuel));
function render(){const q=$('#q').value.toLowerCase(),g=id=>$('#'+id).value,mp=+g('f-price');
let l=db.vehicles.filter(v=>(v.brand+' '+v.model).toLowerCase().includes(q)&&(!g('f-brand')||v.brand===g('f-brand'))&&(!g('f-model')||v.model===g('f-model'))&&(!g('f-seats')||String(v.seats)===g('f-seats'))&&(!g('f-trans')||v.trans===g('f-trans'))&&(!g('f-fuel')||v.fuel===g('f-fuel'))&&(!mp||v.rate<=mp));
const s=g('sort');l.sort((a,b)=>s==='lo'?a.rate-b.rate:s==='hi'?b.rate-a.rate:b.rating-a.rating);
const n=Math.max(1,Math.ceil(l.length/PER));page=Math.min(page,n);
$('#grid').innerHTML=l.slice((page-1)*PER,page*PER).map(v=>`<article class="block"><div class="ph">Vehicle image</div><h2>${esc(v.brand)} ${esc(v.model)}</h2><div class="pills"><span>${v.seats} seats</span><span>${v.trans}</span><span>${v.fuel}</span><span>★ ${v.rating}</span></div><p class="price">${peso(v.rate)} <small>/ day</small></p><a class="btn" href="vehicle.html?id=${v.id}">View details</a></article>`).join('')||'<p class="block">No vehicles match.</p>';
$('#pg').innerHTML=Array.from({length:n},(_,i)=>`<button class="btn${i+1===page?' dark':''}" data-p="${i+1}">${i+1}</button>`).join('')}
$('#pg').addEventListener('click',e=>{if(e.target.dataset.p){page=+e.target.dataset.p;render()}});
$('#f').addEventListener('submit',e=>{e.preventDefault();page=1;render()});
document.querySelectorAll('aside select,aside input,#sort,#q').forEach(el=>el.addEventListener('input',()=>{page=1;render()}));
render();

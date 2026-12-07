/* Shared helpers + header / sidebar / footer renderers. */
const $=(s,r=document)=>r.querySelector(s);
const peso=n=>'₱'+Number(n).toLocaleString('en-PH');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const setErr=(id,m)=>{$('#'+id).textContent=m};
const BASE=document.body.dataset.base||'';
function renderHeader(){const el=$('#hdr');if(!el)return;const u=Auth.user();
el.innerHTML=`<header class="hdr"><a class="logo" href="${BASE}index.html">VeloRent</a><nav><a href="${BASE}index.html">Browse vehicles</a></nav><div class="acts">`+
(u?`<span class="badge">${esc(u.first)} ${esc(u.last)}</span><button class="btn" id="out">Log out</button>`:`<a class="btn" href="${BASE}login.html">Log in</a><a class="btn dark" href="${BASE}signup.html">Sign up</a>`)+`</div></header>`;
const o=$('#out');if(o)o.addEventListener('click',()=>Auth.logout())}
function renderSidebar(){const el=$('#side');if(!el)return;
el.innerHTML=`<a class="logo" href="dashboard.html">VeloRent Admin</a><a class="on" href="dashboard.html">Dashboard</a><button id="out">Log out</button>`;
$('#out').addEventListener('click',()=>Auth.logout())}
function renderFooter(){const el=$('#ftr');if(el)el.innerHTML='<footer class="foot">© VeloRent demo. Payments, backend and AI are mocked.</footer>'}
renderHeader();renderSidebar();renderFooter();

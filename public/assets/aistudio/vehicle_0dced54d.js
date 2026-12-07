const db=Store.load(),me=Auth.user(),root=$('#app'),v=db.vehicles.find(x=>x.id===+new URLSearchParams(location.search).get('id'));
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=iso(new Date()),ACTIVE=['Pending','Unconfirmed','Approved','Ongoing'];
if(!v)root.innerHTML='<p class="block">Vehicle not found. <a href="index.html">Back to browse</a></p>';else{
const ranges=()=>db.reservations.filter(r=>r.vehicleId===v.id&&ACTIVE.includes(r.status)).map(r=>({start:r.start,end:r.end})).concat(v.blocked.map(d=>({start:d,end:d})));
const days=(s,e)=>(new Date(e)-new Date(s))/864e5+1;
root.innerHTML=`<h1>${esc(v.brand)} ${esc(v.model)}</h1><div class="two"><section class="block"><div class="ph">Vehicle image</div><div class="cards"><div class="ph">Vehicle image 2</div><div class="ph">Vehicle image 3</div></div>
<h2>Specifications</h2><p>${v.seats} seats · ${v.trans} · ${v.fuel} · ★ ${v.rating} · <b>${peso(v.rate)}</b> / day</p><h2>Feedback</h2><p class="muted">No feedback yet.</p></section>
<form class="block" id="book" novalidate><h2>Book this vehicle</h2><label for="s">Pick-up date</label><input id="s" type="date" min="${today}"><label for="e">Return date</label><input id="e" type="date" min="${today}">
<h2>Availability</h2><div class="cal" id="cal"></div><p>Subtotal: <b id="sub">${peso(0)}</b></p><small class="err" id="msg" role="alert"></small>
${me?'':'<p><a href="login.html">Log in or sign up to reserve</a></p>'}<button class="btn main" type="submit" ${me?'':'disabled'}>Reserve this vehicle</button></form></div>`;
const cal=()=>{const r=ranges(),b=new Date();$('#cal').innerHTML=Array.from({length:35},(_,i)=>{const d=iso(new Date(b.getFullYear(),b.getMonth(),b.getDate()+i));const x=r.some(q=>q.start<=d&&d<=q.end);return`<div class="day${x?' booked':''}">${+d.slice(8)}</div>`}).join('')};
const sub=()=>{const s=$('#s').value,e=$('#e').value;$('#sub').textContent=peso(s&&e&&e>=s?v.rate*days(s,e):0)};
$('#s').addEventListener('input',sub);$('#e').addEventListener('input',sub);cal();
$('#book').addEventListener('submit',ev=>{ev.preventDefault();const s=$('#s').value,e=$('#e').value,m=$('#msg');m.className='err';
const err=!s||!e?'Choose both dates.':s<today?'Pick-up cannot be in the past.':e<s?'Return must be on or after pick-up.':v.available!=='Available'?'This vehicle is not available.':me.banned?'Your account is banned from making reservations.':ranges().some(r=>s<=r.end&&r.start<=e)?'Those dates overlap an existing booking.':'';
if(err){m.textContent=err;return}
/* MOCK: a real app would continue to checkout/payment and a server-side availability check. */
db.reservations.push({id:Math.max(...db.reservations.map(r=>r.id))+1,userId:me.id,vehicleId:v.id,start:s,end:e,status:'Pending',total:v.rate*days(s,e),note:''});Store.save(db);
m.className='ok';m.textContent='Reservation request sent (Pending).';cal()})}

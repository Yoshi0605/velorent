const go=u=>{location.href=u.role==='admin'?'admin/dashboard.html':'index.html'};
$('#signup').addEventListener('submit',e=>{e.preventDefault();const db=Store.load(),v=id=>$('#s-'+id).value.trim();
const chk={first:v('first')?'':'Required.',last:v('last')?'':'Required.',email:/^\S+@\S+\.\S+$/.test(v('email'))?(db.users.some(u=>u.email===v('email'))?'Email already registered.':''):'Enter a valid email.',phone:/^[0-9+ -]{7,}$/.test(v('phone'))?'':'Enter a valid number.',lic:v('lic')?'':'Required.',pw:v('pw').length>=8?'':'At least 8 characters.',pw2:v('pw2')===v('pw')&&v('pw2')?'':'Passwords do not match.',agree:$('#s-agree').checked?'':'You must agree to the policies.'};
Object.keys(chk).forEach(k=>setErr('e-'+k,chk[k]));if(Object.values(chk).some(Boolean))return;
const u={id:Math.max(...db.users.map(x=>x.id))+1,first:v('first'),last:v('last'),email:v('email'),password:v('pw'),phone:v('phone'),license:v('lic'),role:'customer',banned:false};
db.users.push(u);Store.save(db);Auth.login(u.email,u.password);go(u)});

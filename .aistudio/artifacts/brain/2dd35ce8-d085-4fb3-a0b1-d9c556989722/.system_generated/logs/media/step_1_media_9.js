const go=u=>{location.href=u.role==='admin'?'admin/dashboard.html':'index.html'};
$('#login').addEventListener('submit',e=>{e.preventDefault();const em=$('#lem').value.trim(),pw=$('#lpw').value;
setErr('e-lem',em?'':'Email is required.');setErr('e-lpw',pw?'':'Password is required.');if(!em||!pw)return;
const u=Auth.login(em,pw);if(!u)return setErr('e-lpw','Wrong email or password.');go(u)});

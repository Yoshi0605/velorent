/* MOCK auth: plaintext passwords in localStorage. A real app needs a backend. */
const Auth={K:'velorent_session',
user(){const id=+localStorage.getItem(this.K);return Store.load().users.find(u=>u.id===id)||null},
login(email,pw){const u=Store.load().users.find(x=>x.email.toLowerCase()===email.toLowerCase()&&x.password===pw);if(u)localStorage.setItem(this.K,u.id);return u||null},
logout(){localStorage.removeItem(this.K);location.href=(document.body.dataset.base||'')+'index.html'}};

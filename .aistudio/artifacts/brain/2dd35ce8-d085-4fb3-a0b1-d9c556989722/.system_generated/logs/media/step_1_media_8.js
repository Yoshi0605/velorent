/* Seed data + localStorage helpers. All data is mock; stored under one key. */
const Store={KEY:'velorent_db_v1',
load(){try{const d=JSON.parse(localStorage.getItem(this.KEY));if(d)return d}catch(e){}const d=seed();this.save(d);return d},
save(d){localStorage.setItem(this.KEY,JSON.stringify(d))}};
function seed(){
const V=[['Toyota','Vios',5,'Automatic','Gasoline',1500,4.6],['Honda','City',5,'Automatic','Gasoline',1700,4.5],['Mitsubishi','Xpander',7,'Manual','Diesel',2200,4.7],['Toyota','Innova',7,'Automatic','Diesel',2600,4.4],['Nissan','Almera',5,'Manual','Gasoline',1300,4.2],['Hyundai','Staria',9,'Automatic','Diesel',4200,4.8],['Suzuki','Ertiga',7,'Automatic','Gasoline',1900,4.3],['Toyota','Hiace',12,'Manual','Diesel',3800,4.5]]
.map((a,i)=>({id:i+1,brand:a[0],model:a[1],seats:a[2],trans:a[3],fuel:a[4],rate:a[5],rating:a[6],available:i===4?'Unavailable':'Available',blocked:[]}));
const U=[['Dana','Cruz','demo@velorent.ph','demo1234'],['Marco','Reyes','marco@mail.ph','pass1234'],['Lea','Santos','lea@mail.ph','pass1234'],['Paolo','Lim','paolo@mail.ph','pass1234'],['Ines','Flores','ines@mail.ph','pass1234']]
.map((a,i)=>({id:i+1,first:a[0],last:a[1],email:a[2],password:a[3],phone:'0917000000'+i,license:'N01-23-00000'+i,role:'customer',banned:i===3}));
U.push({id:6,first:'Admin',last:'VeloRent',email:'admin@velorent.ph',password:'admin1234',role:'admin',banned:false});
const R=[[1,1,'2026-12-10','2026-12-12','Pending'],[2,3,'2026-12-15','2026-12-18','Approved'],[3,2,'2026-11-01','2026-11-03','Completed'],[4,4,'2026-12-05','2026-12-08','Ongoing'],[5,6,'2026-12-20','2026-12-22','Unconfirmed'],[1,7,'2026-10-02','2026-10-04','Rejected']]
.map((a,i)=>{const v=V[a[1]-1],d=(new Date(a[3])-new Date(a[2]))/864e5+1;return{id:i+1,userId:a[0],vehicleId:a[1],start:a[2],end:a[3],status:a[4],total:v.rate*d,note:''}});
const P=['Verified','Pending','Verified','Verified','Pending','Rejected'].map((s,i)=>({id:i+1,resId:i+1,userId:R[i].userId,method:['E-wallet','Card','Bank transfer'][i%3],ref:'REF'+(1000+i),amount:R[i].total,status:s}));
return{vehicles:V,users:U,reservations:R,payments:P}}

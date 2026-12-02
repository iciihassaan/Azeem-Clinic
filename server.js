// Ultrasound Reporting server. Zero dependencies: Node >=22.13 (built-in node:sqlite).
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {DatabaseSync}=require('node:sqlite');
const DATA=process.env.DATA_DIR||path.join(__dirname,'data'),BK=path.join(DATA,'backups'),PORT=process.env.PORT||3000;
fs.mkdirSync(BK,{recursive:true});
const db=new DatabaseSync(path.join(DATA,'clinic.db'));
db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE NOT NULL,name TEXT,role TEXT NOT NULL CHECK(role IN('admin','doctor','receptionist')),pass TEXT NOT NULL,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS patients(id TEXT PRIMARY KEY,name TEXT NOT NULL,phone TEXT,data TEXT NOT NULL,updated INTEGER);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY,gid INTEGER NOT NULL,rev INTEGER NOT NULL,patient_id TEXT NOT NULL REFERENCES patients(id),status TEXT NOT NULL CHECK(status IN('draft','final','superseded')),data TEXT NOT NULL,created_by INTEGER,updated INTEGER);
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,ts INTEGER,user TEXT,action TEXT,detail TEXT);
CREATE TABLE IF NOT EXISTS backups(id INTEGER PRIMARY KEY,ts INTEGER,file TEXT,status TEXT,note TEXT);`);
for(const c of ['default_pw INTEGER DEFAULT 0','print_name TEXT','print_q TEXT','print_role TEXT'])try{db.exec('ALTER TABLE users ADD COLUMN '+c)}catch(e){}
const q=(s,...a)=>db.prepare(s).all(...a),one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
const hash=p=>{const s=crypto.randomBytes(16).toString('hex');return s+':'+crypto.scryptSync(p,s,64).toString('hex')};
const check=(p,h)=>{const [s,x]=h.split(':');return crypto.timingSafeEqual(crypto.scryptSync(p,s,64),Buffer.from(x,'hex'))};
const sha=t=>crypto.createHash('sha256').update(t).digest('hex');
const log=(u,a,d)=>run('INSERT INTO audit(ts,user,action,detail) VALUES(?,?,?,?)',Date.now(),u||'-',a,d||'');
if(!one('SELECT 1 x FROM users')){const pw=process.env.ADMIN_PASSWORD||'ms 1234';
 run('INSERT INTO users(username,name,role,pass,default_pw) VALUES(?,?,?,?,?)','admin','Administrator','admin',hash(pw),process.env.ADMIN_PASSWORD?0:1);
 console.log(`\n*** First run: sign in as "admin" with password "${pw}". Change it in Settings > My account. ***\n`)}
function backup(by){const f=`clinic-${new Date().toISOString().replace(/[:.]/g,'-')}.db`;
 try{db.exec(`VACUUM INTO '${path.join(BK,f).replace(/'/g,"''")}'`);run('INSERT INTO backups(ts,file,status) VALUES(?,?,?)',Date.now(),f,'ok');log(by,'backup',f);
  fs.readdirSync(BK).filter(x=>x.endsWith('.db')).sort().slice(0,-30).forEach(x=>fs.unlinkSync(path.join(BK,x)))}
 catch(e){run('INSERT INTO backups(ts,file,status,note) VALUES(?,?,?,?)',Date.now(),f,'FAILED',String(e.message));log(by,'backup FAILED',e.message);console.error('BACKUP FAILED',e.message)}}
const last=one("SELECT MAX(ts) t FROM backups WHERE status='ok'");if(!last.t||Date.now()-last.t>864e5)backup('system');
setInterval(()=>backup('system'),864e5).unref();
const fails=new Map();
const body=req=>new Promise((ok,no)=>{let b='',n=0;req.on('data',c=>{n+=c.length;if(n>25e6){no(new Error('too large'));req.destroy()}else b+=c});req.on('end',()=>{try{ok(b?JSON.parse(b):{})}catch(e){no(new Error('bad json'))}})});
const cookie=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(x=>x[0]));
function auth(req){const t=cookie(req).sid;if(!t)return null;const s=one('SELECT s.exp,u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND u.active=1',sha(t));
 if(!s||s.exp<Date.now())return null;run('UPDATE sessions SET exp=? WHERE token=?',Date.now()+288e5,sha(t));return s}
const J=(res,c,o,h={})=>{res.writeHead(c,{'Content-Type':'application/json','Cache-Control':'no-store',...h});res.end(JSON.stringify(o))};
function save(u,d){const P=u.role!=='receptionist';let np=0,nr=0;
 for(const p of d.patients||[]){if(!p.id||!p.name)continue;const s=JSON.stringify(p),ex=one('SELECT data FROM patients WHERE id=?',p.id);
  if(!ex){run('INSERT INTO patients VALUES(?,?,?,?,?)',p.id,p.name,p.phone||'',s,Date.now());np++}else if(ex.data!==s){run('UPDATE patients SET name=?,phone=?,data=?,updated=? WHERE id=?',p.name,p.phone||'',s,Date.now(),p.id);np++}}
 if(P)for(const r of d.reports||[]){if(!r.id||!r.gid||!['draft','final','superseded'].includes(r.status)||!one('SELECT 1 x FROM patients WHERE id=?',r.pid))continue;
  const ex=one('SELECT status,data FROM reports WHERE id=?',r.id);
  if(!ex){if(r.status==='superseded')continue;run('INSERT INTO reports VALUES(?,?,?,?,?,?,?,?)',r.id,r.gid,r.rev,r.pid,r.status,JSON.stringify(r),u.id,Date.now());nr++;log(u.username,'report '+r.status,`#${r.id} patient ${r.pid} rev ${r.rev}`)}
  else if(ex.status==='draft'){run('UPDATE reports SET rev=?,status=?,data=?,updated=? WHERE id=?',r.rev,r.status,JSON.stringify(r),Date.now(),r.id);nr++;if(r.status==='final')log(u.username,'report final',`#${r.id}`)}
  else if(ex.status==='final'&&r.status==='superseded'){const o=JSON.parse(ex.data);o.status='superseded';run("UPDATE reports SET status='superseded',data=?,updated=? WHERE id=?",JSON.stringify(o),Date.now(),r.id);log(u.username,'report superseded','#'+r.id)}
  // finalized/superseded reports are immutable: any other change is ignored
  if(r.status!=='draft')run("DELETE FROM reports WHERE gid=? AND status='draft' AND id!=?",r.gid,r.id);
  else run("DELETE FROM reports WHERE gid=? AND status='draft' AND id!=?",r.gid,r.id)}
 if(P&&Array.isArray(d.imps))run('INSERT OR REPLACE INTO kv VALUES(?,?)','imps',JSON.stringify(d.imps));
 if(u.role==='admin'&&Array.isArray(d.templates)&&d.templates.length)run('INSERT OR REPLACE INTO kv VALUES(?,?)','templates',JSON.stringify(d.templates));
 if(u.role==='admin'&&d.clinic)run('INSERT OR REPLACE INTO kv VALUES(?,?)','clinic',JSON.stringify(d.clinic));
 if(np)log(u.username,'patients saved',np+' changed')}
http.createServer(async(req,res)=>{try{
 const url=req.url.split('?')[0];
 if(!url.startsWith('/api/')){if(url==='/'||url==='/index.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','X-Frame-Options':'DENY','Cache-Control':'no-store'});return res.end(fs.readFileSync(path.join(__dirname,'public','index.html')))}res.writeHead(404);return res.end()}
 if(url==='/api/login'&&req.method==='POST'){const ip=req.socket.remoteAddress,f=fails.get(ip)||{n:0,t:Date.now()};
  if(Date.now()-f.t>6e5){f.n=0;f.t=Date.now()}if(f.n>=8)return J(res,429,{error:'Too many attempts. Try later.'});
  const b=await body(req),u=one('SELECT * FROM users WHERE username=? AND active=1',String(b.username||'').trim());
  if(!u||!check(String(b.password||''),u.pass)){f.n++;fails.set(ip,f);log(b.username,'login failed');return J(res,401,{error:'Invalid username or password'})}
  fails.delete(ip);const t=crypto.randomBytes(32).toString('hex');run('INSERT INTO sessions VALUES(?,?,?)',sha(t),u.id,Date.now()+288e5);run('DELETE FROM sessions WHERE exp<?',Date.now());log(u.username,'login');
  return J(res,200,{ok:1,mustChange:!!u.default_pw},{'Set-Cookie':`sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${process.env.HTTPS?'; Secure':''}`})}
 const u=auth(req);if(!u)return J(res,401,{error:'Not signed in'});
 if(url==='/api/logout'){run('DELETE FROM sessions WHERE token=?',sha(cookie(req).sid));log(u.username,'logout');return J(res,200,{ok:1},{'Set-Cookie':'sid=; Max-Age=0; Path=/'})}
 if(url==='/api/data'&&req.method==='GET'){const kv=k=>{const r=one('SELECT v FROM kv WHERE k=?',k);return r?JSON.parse(r.v):null};
  return J(res,200,{user:{name:u.name,role:u.role,username:u.username,mustChange:!!u.default_pw,print:{name:u.print_name||'',q:u.print_q||'',role:u.print_role||''}},patients:q('SELECT data FROM patients ORDER BY rowid').map(r=>JSON.parse(r.data)),
   reports:u.role==='receptionist'?[]:q('SELECT data FROM reports ORDER BY id').map(r=>JSON.parse(r.data)),imps:kv('imps'),templates:kv('templates'),
   clinic:u.role==='receptionist'?{name:(kv('clinic')||{}).name||''}:kv('clinic')})}
 if(url==='/api/data'&&req.method==='PUT'){save(u,await body(req));return J(res,200,{ok:1})}
 if(url==='/api/account'&&req.method==='POST'){const b=await body(req),t=x=>String(x||'').trim().slice(0,120);run('UPDATE users SET name=?,print_name=?,print_q=?,print_role=? WHERE id=?',t(b.name)||u.name,t(b.print_name),t(b.print_q),t(b.print_role),u.id);log(u.username,'account updated');return J(res,200,{ok:1})}
 if(url==='/api/password'){const b=await body(req),n=String(b.new||'');if(!check(String(b.old||''),u.pass))return J(res,400,{error:'Current password is wrong'});if(n.length<6)return J(res,400,{error:'New password must be at least 6 characters'});if(n==='ms 1234')return J(res,400,{error:'Choose a different password from the default one'});run('UPDATE users SET pass=?,default_pw=0 WHERE id=?',hash(n),u.id);log(u.username,'password changed');return J(res,200,{ok:1})}
 if(u.role!=='admin')return J(res,403,{error:'Admin only'});
 if(url==='/api/users'&&req.method==='GET')return J(res,200,q('SELECT id,username,name,role,active FROM users'));
 let m;if((m=url.match(/^\/api\/users\/(\d+)$/))&&req.method==='PUT'){const b=await body(req),t=one('SELECT * FROM users WHERE id=?',+m[1]);if(!t)return J(res,404,{error:'No such user'});
  const role=b.role||t.role,active=b.active==null?t.active:(b.active?1:0);
  if(!['admin','doctor','receptionist'].includes(role))return J(res,400,{error:'Role must be admin, doctor or receptionist'});
  if(b.password&&String(b.password).length<6)return J(res,400,{error:'Password must be at least 6 characters'});
  if(t.role==='admin'&&t.active&&(role!=='admin'||!active)&&one("SELECT COUNT(*) c FROM users WHERE role='admin' AND active=1").c<2)return J(res,400,{error:'At least one active administrator is required'});
  if(t.id===u.id&&!active)return J(res,400,{error:'You cannot disable your own account'});
  run('UPDATE users SET name=?,role=?,active=? WHERE id=?',b.name||t.name,role,active,t.id);
  if(b.password){run('UPDATE users SET pass=?,default_pw=? WHERE id=?',hash(b.password),t.id===u.id?0:1,t.id);run('DELETE FROM sessions WHERE user_id=?',t.id);log(u.username,'password reset for',t.username)}
  if(!active)run('DELETE FROM sessions WHERE user_id=?',t.id);log(u.username,'user updated',`${t.username}: ${role}, ${active?'active':'disabled'}`);return J(res,200,{ok:1})}
 if(url==='/api/users'){const b=await body(req);if(!/^[a-z0-9_.-]{3,30}$/i.test(b.username||'')||String(b.password||'').length<6||!['admin','doctor','receptionist'].includes(b.role))return J(res,400,{error:'Invalid user details (password min 6)'});
  try{run('INSERT INTO users(username,name,role,pass) VALUES(?,?,?,?)',b.username,b.name||b.username,b.role,hash(b.password))}catch(e){return J(res,400,{error:'Username exists'})}log(u.username,'user created',b.username+' '+b.role);return J(res,200,{ok:1})}
 if(url==='/api/backup'){backup(u.username);return J(res,200,{ok:1})}
 if(url==='/api/backups')return J(res,200,q('SELECT ts,file,status,note FROM backups ORDER BY id DESC LIMIT 15'));
 if(url==='/api/audit')return J(res,200,q('SELECT ts,user,action,detail FROM audit ORDER BY id DESC LIMIT 100'));
 J(res,404,{error:'Not found'})}catch(e){console.error(e);J(res,500,{error:'Server error'})}}).listen(PORT,()=>console.log('Running on http://localhost:'+PORT));

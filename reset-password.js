// Usage: node reset-password.js <username> <newpassword>   (stop the server first)
const {DatabaseSync}=require('node:sqlite'),c=require('crypto'),path=require('path');
const [u,p]=process.argv.slice(2);
if(!u||!p||p.length<6){console.log('Usage: node reset-password.js <username> <new password, min 6 chars>');process.exit(1)}
const db=new DatabaseSync(path.join(process.env.DATA_DIR||path.join(__dirname,'data'),'clinic.db'));
const s=c.randomBytes(16).toString('hex'),h=s+':'+c.scryptSync(p,s,64).toString('hex');
let r;try{r=db.prepare('UPDATE users SET pass=?,active=1,default_pw=0 WHERE username=?').run(h,u)}catch(e){r=db.prepare('UPDATE users SET pass=?,active=1 WHERE username=?').run(h,u)}
if(!r.changes){console.log('No such user: '+u);process.exit(1)}
db.prepare('DELETE FROM sessions').run();
db.prepare('INSERT INTO audit(ts,user,action,detail) VALUES(?,?,?,?)').run(Date.now(),'system','password reset (CLI)',u);
console.log('Password reset for '+u);

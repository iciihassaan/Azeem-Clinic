// Manual backup: node backup-now.js
const {DatabaseSync}=require('node:sqlite'),fs=require('fs'),path=require('path');
const D=process.env.DATA_DIR||path.join(__dirname,'data'),B=path.join(D,'backups');fs.mkdirSync(B,{recursive:true});
const f=path.join(B,'clinic-manual-'+new Date().toISOString().replace(/[:.]/g,'-')+'.db');
new DatabaseSync(path.join(D,'clinic.db')).exec(`VACUUM INTO '${f.replace(/'/g,"''")}'`);console.log('Backup saved: '+f);

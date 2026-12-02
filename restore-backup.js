// Restore: stop the server first.  node restore-backup.js <backup-file-name>
const fs=require('fs'),path=require('path');
const D=process.env.DATA_DIR||path.join(__dirname,'data'),B=path.join(D,'backups'),n=process.argv[2];
if(!n){console.log('Available backups:');fs.readdirSync(B).filter(x=>x.endsWith('.db')).sort().forEach(x=>console.log('  '+x));process.exit(0)}
const src=path.join(B,path.basename(n));if(!fs.existsSync(src)){console.log('Backup not found: '+n);process.exit(1)}
const db=path.join(D,'clinic.db');if(fs.existsSync(db))fs.copyFileSync(db,path.join(D,'clinic.before-restore.db'));
['-wal','-shm'].forEach(x=>{try{fs.unlinkSync(db+x)}catch(e){}});fs.copyFileSync(src,db);
console.log('Restored from '+n+'. The previous database was kept as data/clinic.before-restore.db. Start the app again.');

// Carena Yönetim · haftalık yedek. Tüm verileri (users/<uid>) okur, backup.json olarak yazar.
// Şifreleme ve saklama yedek.yml içinde yapılır. "node backup.mjs notify" telefona özet bildirimi gönderir.
import admin from 'firebase-admin';
import fs from 'fs';
const sa=JSON.parse(process.env.FIREBASE_SA||'{}'),UID=(process.env.FIREBASE_UID||'').trim();
if(!sa.project_id||!UID){console.error('FIREBASE_SA veya FIREBASE_UID eksik');process.exit(1)}
admin.initializeApp({credential:admin.credential.cert(sa),databaseURL:'https://gider-takip-1993e-default-rtdb.europe-west1.firebasedatabase.app'});
const db=admin.database(),U=db.ref('users/'+UID);
if(process.argv[2]==='notify'){
  const msg=fs.existsSync('yedek-ozet.txt')?fs.readFileSync('yedek-ozet.txt','utf8').trim():'Haftalık yedek alındı.';
  const toks=Object.values((await U.child('push/tokens').get()).val()||{}).map(v=>v&&v.token).filter(Boolean);
  if(toks.length)await admin.messaging().sendEachForMulticast({tokens:toks,data:{title:'💾 Haftalık yedek alındı',body:msg,link:'v2.html',tag:'yedek-'+new Date().toISOString().slice(0,10)},webpush:{headers:{Urgency:'normal',TTL:'86400'}}});
  console.log('Bildirim gönderildi:',toks.length,'cihaz');process.exit(0);
}
const snap=await U.get();const data=snap.val();
if(!data||typeof data!=='object'){console.error('Veri okunamadı veya boş; yedek alınmadı.');process.exit(1)}
delete data.push; // cihaz anahtarları yedeğe girmez
const count=v=>v&&typeof v==='object'?(Array.isArray(v)?v.filter(Boolean).length:Object.keys(v).length):0;
const parts={Finans:count(data.tx),Görev:count(data.gorevler),Teklif:count(data.teklif&&data.teklif.quotes),Müşteri:count(data.teklif&&data.teklif.customers),Borç:count(data.borc&&data.borc.debts),'Ofis rapor':count(data.ofis&&data.ofis.reports),'Maliyet listesi':count(data.ofis&&data.ofis.enmaliyet)};
const json=JSON.stringify({app:'carena-yonetim',alindi:new Date().toISOString(),uid:'gizli',veri:data});
if(json.length<200){console.error('Yedek şüpheli derecede küçük; durduruldu.');process.exit(1)}
fs.writeFileSync('backup.json',json);
await U.child('meta/backup/auto').set(Date.now()); // uygulamadaki "yedek zamanı" hatırlatması için
const ozet=Object.entries(parts).filter(([,n])=>n).map(([k,n])=>`${k} ${n}`).join(' · ');
fs.writeFileSync('yedek-ozet.txt',`${(json.length/1024).toFixed(0)} KB · ${ozet}`);
console.log('Yedek hazır:',(json.length/1024).toFixed(0),'KB',parts);
process.exit(0);

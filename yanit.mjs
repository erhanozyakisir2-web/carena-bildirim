// Claude'un yazdığı yanıt dosyalarını (yanitlar/*.json) Carena Yönetim'e (Firebase) işler ve telefona bildirim yollar.
import admin from 'firebase-admin';import fs from 'node:fs';
const sa=JSON.parse(process.env.FIREBASE_SA||'{}'),UID=(process.env.FIREBASE_UID||'').trim();
if(!sa.project_id||!UID){console.error('FIREBASE_SA veya FIREBASE_UID eksik');process.exit(1)}
admin.initializeApp({credential:admin.credential.cert(sa),databaseURL:'https://gider-takip-1993e-default-rtdb.europe-west1.firebasedatabase.app'});
const U=admin.database().ref('users/'+UID),O=U.child('ofis');
const files=process.argv.slice(2).filter(f=>/^yanitlar\/.+\.json$/.test(f)&&fs.existsSync(f));
if(!files.length){console.log('İşlenecek yanıt yok');process.exit(0)}
const NAMES={asistan:'Defne',satis:'Zeynep',b2b:'Emre',eticaret:'Ece',sosyal:'Kerem',kerem:'Kerem',katalog:'Ozan',arge:'Can',ihracat:'Deniz',lojistik:'Serkan',muhasebe:'Murat',ik:'Elif',bt:'Burak',hukuk:'Selin',operasyon:'Hakan',toplanti:'Toplantı'};
try{const no=(await O.child('config/company/names').get()).val()||{};for(const k in no)if(NAMES[k]&&no[k])NAMES[k]=String(no[k]).slice(0,24)}catch(e){}
const pad=n=>String(n).padStart(2,'0'),now=new Date(),T=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate());
const isDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||''),key=()=>O.push().key,S=(v,n=4000)=>String(v??'').slice(0,n);
const arr=v=>Array.isArray(v)?v.filter(Boolean):(v?Object.values(v).filter(Boolean):[]);
const katS=await U.child('kategoriler').get(),KAT=arr(katS.val()).length?arr(katS.val()):[{id:'carena-group',ad:'Carena Group'},{id:'carenaparts',ad:'Carenaparts'},{id:'otobakimevi',ad:'OtoBakımEvi'},{id:'enacore',ad:'Enacore'},{id:'kisisel',ad:'Kişisel'}];
const norm=t=>String(t||'').toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g,c=>({ç:'c',ğ:'g',ı:'i',ö:'o',ş:'s',ü:'u'}[c])).replace(/[^a-z0-9]/g,'');
const katId=n=>(KAT.find(k=>norm(k.ad)===norm(n)||k.id===n)||KAT[0]).id;
const TL=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:0}).format(+n||0);
const PR={'yüksek':'yuksek','normal':'orta','düşük':'dusuk'};
async function act(a,dept){
  if(!a||typeof a!=='object')return null;
  if(a.type==='task'&&a.title){const owner=NAMES[a.owner]&&a.owner!=='toplanti'?a.owner:dept;const g={baslik:S(a.title,200),not:'',kategori:katId(a.company),oncelik:PR[a.priority]||'orta',dueDate:isDate(a.due)?a.due:null,hatirlatma:null,remindedAt:null,id:'g'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),done:false,createdAt:Date.now(),completedAt:null,sorumlu:owner};
    await U.child('gorevler').transaction(c=>[g,...arr(c)]);return {label:`Görev eklendi: ${g.baslik}${g.dueDate?' · '+g.dueDate.split('-').reverse().join('.'):''} → ${NAMES[owner]||owner}`}}
  if(a.type==='fin'&&+a.amount>0){const id=key();await U.child('tx/'+id).set({id,type:a.kind==='gelir'?'gelir':'gider',date:isDate(a.date)?a.date:T,cat:S(a.company||'Carena',60),name:S(a.cat||a.desc||'Kayıt',120),inst:'',no:'',amount:+a.amount,paid:false,note:S(a.desc,300),due:'',wait:false});return {label:`Muhasebe kaydı: ${a.kind==='gelir'?'+':'−'}${TL(a.amount)} · ${a.company||''}`}}
  if(a.type==='prod'&&a.product){await O.child('prod/'+key()).set({product:S(a.product,120),qty:+a.qty||0,unit:S(a.unit||'adet',10),kind:S(a.kind||'Enacore stok üretimi',40),customer:S(a.customer,120),due:isDate(a.due)?a.due:'',status:'Planlandı',at:Date.now()});return {label:'İş emri açıldı: '+a.product}}
  if(a.type==='bt'&&a.title){await O.child('bt/'+key()).set({title:S(a.title,200),sys:S(a.sys||'Diğer',40),priority:['yüksek','normal','düşük'].includes(a.priority)?a.priority:'normal',note:'',status:'Açık',at:Date.now()});return {label:'BT talebi açıldı: '+a.title}}
  if(a.type==='idea'&&a.title){await O.child('ideas/'+key()).set({title:S(a.title,140),summary:S(a.summary,1000),company:S(a.company||'Carena Group',40),status:'Yeni',by:'Can',at:Date.now()});return {label:'Fikir panoya asıldı: '+a.title}}
  if(a.type==='tahsilat'&&+a.amount>0&&a.cust){
    if(a.cur&&!['TRY','TL','₺'].includes(String(a.cur).toUpperCase()))return {label:'Döviz tahsilatı eklenmedi; Finans modülünden kur ile girin',warn:true};
    const txv=(await U.child('tx').get()).val()||{};const names=[...new Set(Object.entries(txv).filter(([k,v])=>k!=='cfg'&&v&&v.cust).map(([,v])=>String(v.cust)))];
    const q=norm(a.cust);let m=names.filter(n=>norm(n)===q);if(!m.length)m=names.filter(n=>norm(n).includes(q)||q.includes(norm(n)));
    if(m.length!==1)return {label:m.length?'Birden çok cari eşleşti ('+m.slice(0,3).join(', ')+'); tahsilat eklenmedi':'Cari bulunamadı: '+S(a.cust,60)+'; tahsilat eklenmedi',warn:true};
    const id='cp-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
    await U.child('tx/'+id).set({id,type:'tahsilat',cust:m[0],cat:'Tahsilat',name:'Cari tahsilat',date:isDate(a.date)?a.date:T,amount:Math.round(+a.amount*100)/100,note:S(a.note||'Carena Ofis · Murat',300),paid:true,receipts:[]});
    await O.child('checked/'+id).set(1);
    return {label:`Tahsilat işlendi: ${m[0]} · ${TL(a.amount)} · ${(isDate(a.date)?a.date:T).split('-').reverse().join('.')}`}}
  if(a.type==='mail'&&(a.subject||a.body)){await O.child('mails/'+key()).set({dept:NAMES[a.dept]?a.dept:dept,to:S(a.to,500),subject:S(a.subject,200),body:S(a.body,20000),status:'taslak',at:Date.now(),by:'claude'});return {label:'Mail taslağı hazır · onayını bekliyor (Yönetim → Mail Onayı)',warn:true}}
  return null}
// Onay gerektiren işlemler: Erhan Bey uygulamada onaylayınca yapılır
const NEEDS=['fin','tahsilat','odeme','borc_odeme','gorev_tamam','teklif_durum','kayit'];
const TR=d=>isDate(d)?d.split('-').reverse().join('.'):'';
function describe(a){switch(a.type){
  case 'fin':return `${a.kind==='gelir'?'Gelir':'Gider'} kaydı: ${S(a.cat||a.desc||'Kayıt',60)} · ${TL(a.amount)}${a.cur&&a.cur!=='TRY'?' '+a.cur:''} · ${TR(a.date)||'bugün'}`;
  case 'tahsilat':return `Tahsilat: ${S(a.cust,60)} · ${TL(a.amount)} · ${TR(a.date)||'bugün'}`;
  case 'odeme':return `Ödendi işaretle: ${S(a.name,60)}${+a.amount>0?' · '+TL(a.amount):''}`;
  case 'borc_odeme':return `Borç ödemesi: ${S(a.name,60)} · ${TL(a.amount)} · ${TR(a.date)||'bugün'}`;
  case 'gorev_tamam':return `Görevi tamamla: ${S(a.title,80)}`;
  case 'teklif_durum':return `Teklif durumu: ${S(a.quote,60)} → ${({accepted:'Kabul edildi',rejected:'Reddedildi',pending:'Beklemede'})[a.status]||a.status}`;
  case 'kayit':return `Yeni kayıt (${S(a.list,30)}): ${S(a.fields&&a.fields.name,60)}`;
  default:return S(a.type,40)}}
const ok=a=>{switch(a.type){case 'fin':case 'tahsilat':case 'borc_odeme':return +a.amount>0;case 'odeme':return !!a.name;case 'gorev_tamam':return !!a.title;case 'teklif_durum':return !!a.quote&&['accepted','rejected','pending'].includes(a.status);case 'kayit':return !!(a.list&&a.fields&&a.fields.name);default:return false}};
async function propose(a,dept,qid){if(!ok(a))return {label:'Eksik bilgi; işlem önerilmedi: '+S(a.type,30),warn:true};
  const text=describe(a);await O.child('approvals/'+key()).set({dept,a,text,status:'bekliyor',at:Date.now(),q:qid||''});
  return {label:'Onayınızı bekliyor · '+text,warn:true,ap:true}}
const notes=[];
for(const f of files){
  let data;try{data=JSON.parse(fs.readFileSync(f,'utf8'))}catch(e){console.error('Geçersiz JSON',f);continue}
  for(const it of arr(data.items)){
    const qs=await O.child('queue/'+it.id).get(),q=qs.val()||{};
    if(q.status==='tamamlandı'){console.log('Zaten işlenmiş',it.id);continue}
    const dept=q.dept||it.dept||'asistan',origin=q.origin||it.origin||'tool';
    const labels=[];for(const a of arr(it.actions).slice(0,10)){try{const r=a&&NEEDS.includes(a.type)?await propose(a,dept,it.id):await act(a,dept);if(r)labels.push(r)}catch(e){}}
    for(const i of arr(it.ideas).slice(0,6)){await O.child('ideas/'+key()).set({title:S(i.title,140),summary:S(i.summary,1000),company:S(i.company||'Carena Group',40),impact:S(i.impact,10),firstStep:S(i.firstStep,300),status:'Yeni',by:'Can',at:Date.now()})}
    if(arr(it.ideas).length)labels.push({label:arr(it.ideas).length+' fikir panoya asıldı'});
    let rep=it.report&&typeof it.report==='object'&&(it.report.body||it.report.svg)?it.report:null;
    const replies=arr(it.replies).filter(r=>r&&r.text);
    if(!rep&&origin==='tool'&&replies.length)rep={title:q.title||'Rapor',body:replies.map(r=>r.text).join('\n\n')};
    if(rep){const r={dept:rep.dept&&NAMES[rep.dept]?rep.dept:dept,title:S(rep.title||q.title||'Rapor',140),body:S(rep.body,60000),at:Date.now(),source:'ofis',read:false};
      if(typeof rep.svg==='string'&&rep.svg.trim().startsWith('<svg')&&rep.svg.length<60000)r.svg=rep.svg;
      if(Array.isArray(rep.palette))r.palette=rep.palette.slice(0,6).map(String);
      if(Array.isArray(rep.sources))r.sources=rep.sources.filter(x=>x&&/^https:\/\//.test(x.url||'')).slice(0,15).map(x=>({url:S(x.url,500),title:S(x.title,200)}));
      if(labels.length)r.actions=[];await O.child('reports/'+key()).set(r)}
    if(origin==='team'){let first=true;for(const r of (replies.length?replies:[{dept,text:rep?'Hazırladım, raporu odama koydum.':'Not aldım.'}])){const d=NAMES[r.dept]?r.dept:dept;
        await O.child('team/'+key()).set({from:d,text:S(r.text),actions:first?labels:[],at:Date.now()});first=false;
        const cr=O.child('chats/'+d);const cs=(await cr.get()).val()||{};const msgs=[...arr(cs.msgs),{r:'a',t:'[Ekip sohbeti] '+S(r.text)}].slice(-40);await cr.set({msgs,at:Date.now()})}}
    if(origin==='chat'){const d=dept,cr=O.child('chats/'+d);const cs=(await cr.get()).val()||{};const msgs=arr(cs.msgs);const t=S((replies[0]&&replies[0].text)||(rep?'Hazırladım; raporu Raporlar sekmesine koydum.':'Not aldım.'))+(rep&&replies[0]?'\n\nRaporu Raporlar sekmesine de koydum.':'');
      const i=msgs.map(m=>!!m.pending).lastIndexOf(true);if(i>=0)msgs[i]={r:'a',t};else msgs.push({r:'a',t});await cr.set({msgs:msgs.slice(-40),at:Date.now()})}
    await O.child('queue/'+it.id).update({status:'tamamlandı',doneAt:Date.now()});
    await O.child('log/'+key()).set({dept,text:(rep?'"'+S(rep.title,80)+'" hazırladı':'Claude ile cevap verdi')+(labels.length?' · '+labels.length+' iş kaydetti':''),at:Date.now()});
    notes.push({title:(NAMES[dept]||'Ekip')+(labels.some(l=>l.ap)?' · onayınızı bekliyor':rep?' · Hazır: '+S(rep.title,60):' cevap verdi'),body:S((replies[0]&&replies[0].text)||(rep&&rep.body)||'',140).replace(/[#*]/g,''),link:'v2.html#ofis'});
  }
}
// Telefona bildirim
const tok=Object.entries((await U.child('push/tokens').get()).val()||{}).map(([k,v])=>({k,t:v&&v.token})).filter(x=>x.t);
if(tok.length)for(const n of notes.slice(0,5)){try{const r=await admin.messaging().sendEachForMulticast({tokens:tok.map(x=>x.t),data:{title:n.title,body:n.body,link:n.link,tag:'yanit-'+Date.now()},webpush:{headers:{Urgency:'high',TTL:'86400'}}});
  r.responses.forEach((x,i)=>{if(!x.success&&/registration-token-not-registered|invalid-registration-token/.test(x.error?.code||''))U.child('push/tokens/'+tok[i].k).remove()})}catch(e){}}
console.log(`İşlendi: ${notes.length} iş, ${files.length} dosya`);process.exit(0);

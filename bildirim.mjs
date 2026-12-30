// Carena Yönetim · telefon bildirimleri. GitHub Actions çalıştırır (her çalışma ~14 dk boyunca 45 sn'de bir kontrol eder).
import admin from 'firebase-admin';
const sa=JSON.parse(process.env.FIREBASE_SA||'{}'),UID=(process.env.FIREBASE_UID||'').trim();
if(!sa.project_id||!UID){console.error('FIREBASE_SA veya FIREBASE_UID eksik');process.exit(1)}
admin.initializeApp({credential:admin.credential.cert(sa),databaseURL:'https://gider-takip-1993e-default-rtdb.europe-west1.firebasedatabase.app'});
const db=admin.database(),U=db.ref('users/'+UID);
const pad=n=>String(n).padStart(2,'0'),now=new Date(),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const T=ymd(now),TM=ymd(new Date(now.getTime()+864e5)),HM=pad(now.getHours())+':'+pad(now.getMinutes()),H=now.getHours();
const arr=v=>Array.isArray(v)?v.filter(Boolean):(v?Object.values(v).filter(Boolean):[]);
const TL=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:0}).format(+n||0);
const fd=s=>s?s.slice(8,10)+'.'+s.slice(5,7):'';
const [tokS,sentS,gS,txS,bS,fS,tmS,qS,enS,evS,crS]=await Promise.all(['push/tokens','push/sent','gorevler','tx','borc/debts','ofis/flags','ofis/team','teklif/quotes','ofis/enmaliyet','evrak','crm/meta'].map(p=>U.child(p).get()));
const tokens=Object.entries(tokS.val()||{}).map(([k,v])=>({k,t:v&&v.token})).filter(x=>x.t);
if(!tokens.length){console.log('Kayıtlı cihaz yok');process.exit(0)}
const sent=sentS.val()||{},out=[];
const add=(key,title,body,link='v2.html#ofis')=>{key=key.replace(/[.#$\[\]\/]/g,'_');if(!sent[key])out.push({key,title,body,link})};
if(process.env.TEST==='1')add('test-'+Date.now(),'✅ Test bildirimi','Bildirim sistemi çalışıyor.','v2.html');
// 1) Sabah özeti (08:00 sonrası ilk çalışmada, günde bir)
const gv=arr(gS.val()).filter(g=>!g.done),od=gv.filter(g=>g.dueDate&&g.dueDate<T),td=gv.filter(g=>g.dueDate===T);
if(H>=8&&(od.length||td.length))add('ozet-'+T,'Defne · Günün işleri',[td.length?`Bugün ${td.length} görev`:'',od.length?`${od.length} geciken görev`:''].filter(Boolean).join(' · ')+(td[0]?` — ${td[0].baslik}`:''),'v2.html#gorevler');
// 2) Saatli görev hatırlatmaları
for(const g of td)if(g.hatirlatma&&g.hatirlatma<=HM)add('gh-'+g.id+'-'+T,'Hatırlatma',g.baslik+' · '+g.hatirlatma,'v2.html#gorevler');
// 3) Ödenmemiş giderler: bugün ve yarın son gün
const tx=Object.entries(txS.val()||{}).filter(([k,x])=>k!=='cfg'&&x&&x.id).map(([,x])=>x);
for(const x of tx){if(x.type!=='gider'||x.paid||!x.due)continue;
  if(x.due===T)add('od-'+x.id+'-'+T,'Murat · Bugün son ödeme günü',`${x.name||x.cat||'Ödeme'} · ${TL(x.amount)}`,'v2.html#finans');
  else if(x.due===TM&&H>=9)add('ot-'+x.id,'Murat · Yarın son ödeme günü',`${x.name||x.cat||'Ödeme'} · ${TL(x.amount)}`,'v2.html#finans')}
// 4) Alacak vadeleri (bugün)
for(const x of tx){if(!x.sale||!x.due||x.due!==T)continue;const k=(+x.amount||0)-(+x.col||0);if(k>0.004)add('al-'+x.id+'-'+T,'Zeynep · Bugün tahsilat günü',`${x.cust||x.name||'Müşteri'} · ${TL(k)}`,'v2.html#finans')}
// 5) Borç vadeleri: bugün ve yarın
for(const d of arr(bS.val())){const paid=arr(d.pay).reduce((a,p)=>a+(+p.amount||0),0),rest=(+d.total||0)-paid;if(rest<=0.004||!d.due)continue;
  if(d.due===T)add('bd-'+d.id+'-'+T,'Murat · Borç vadesi bugün',`${d.creditor||d.name||'Borç'} · ${new Intl.NumberFormat('tr-TR',{maximumFractionDigits:0}).format(rest)} ${d.cur||'TRY'}`,'v2.html#borclar');
  else if(d.due===TM&&H>=9)add('bt-'+d.id,'Murat · Borç vadesi yarın',`${d.creditor||d.name||'Borç'} · ${new Intl.NumberFormat('tr-TR',{maximumFractionDigits:0}).format(rest)} ${d.cur||'TRY'}`,'v2.html#borclar')}
// 6) Murat'ın yeni kayıt uyarıları
for(const [id,f] of Object.entries(fS.val()||{}))if(f&&!f.seen&&f.flag&&(f.at||0)>Date.now()-3*864e5)add('fl-'+id,'Murat · Kayıtta dikkat',f.flag);
// 7) Ekipten gelen yeni mesajlar (son 2 saat)
const NAMES={asistan:'Defne',satis:'Zeynep',b2b:'Emre',eticaret:'Ece',sosyal:'Kerem',kerem:'Kerem',katalog:'Ozan',arge:'Can',ihracat:'Deniz',lojistik:'Serkan',muhasebe:'Murat',ik:'Elif',bt:'Burak',hukuk:'Selin',operasyon:'Hakan'};
try{const no=(await U.child('ofis/config/company/names').get()).val()||{};for(const k in no)if(NAMES[k]&&no[k])NAMES[k]=String(no[k]).slice(0,24)}catch(e){}
for(const [id,m] of Object.entries(tmS.val()||{}))if(m&&m.from&&m.from!=='erhan'&&(m.at||0)>Date.now()-2*36e5&&!(m.actions||[]).some(a=>a&&a.warn&&/Sırada/.test(a.label||'')))add('tm-'+id,(NAMES[m.from]||'Ekip')+' cevap verdi',String(m.text||'').replace(/\*\*/g,'').slice(0,140));
// 8) Süresi dolmak üzere olan bekleyen teklifler (geçerlilik bugün)
for(const q of arr(qS.val()))if((!q.status||q.status==='pending')&&q.valid===T)add('tq-'+q.id,'Zeynep · Teklif süresi bugün doluyor',`${q.name||'Müşteri'} ${q.no?'· '+q.no:''}`,'v2.html#teklifler');

// 9) Teklif takibi: 3. ve 7. günde yanıt gelmemiş bekleyen teklifler (eski teklifler için toplu bildirim gitmez)
for(const q of arr(qS.val())){if(q.status&&q.status!=='pending')continue;const t0=+q.ts||Date.parse((q.date||'')+'T00:00:00');if(!t0)continue;const ag=Math.floor((now.getTime()-t0)/864e5);
  if(H>=9&&ag>=3&&ag<5)add('tk3-'+q.id,'Zeynep · Teklif takibi',`${q.name||'Müşteri'} ${q.no?'· '+q.no:''} — ${ag} gündür yanıt yok, arayın`,'v2.html#teklifler');
  if(H>=9&&ag>=7&&ag<9)add('tk7-'+q.id,'Zeynep · Teklif hâlâ bekliyor',`${q.name||'Müşteri'} ${q.no?'· '+q.no:''} — ${ag} gündür bekliyor`,'v2.html#teklifler')}
// 10) Kritik stok (Maliyet Listesi'nde "Kritik stok" girilen ürünler); ürün başına günde en fazla bir kez
for(const [eid,x] of Object.entries(enS.val()||{})){if(!x)continue;const mn=+x.min||0;if(H>=9&&mn>0&&(+x.adet||0)<=mn)add('ks-'+eid+'-'+T,'Hakan · Kritik stok',`${x.ad}: ${+x.adet||0} adet kaldı (kritik ${mn})`,'v2.html#ofis')}

// 11) Evrak süreleri: uyarı gününde, 7 gün kala, 1 gün kala ve süre dolduğu gün
for(const [eid,x] of Object.entries(evS.val()||{})){if(!x||!x.bitis||H<9)continue;const l=Math.round((Date.parse(x.bitis+'T00:00:00')-Date.parse(T+'T00:00:00'))/864e5),w=+x.uyari||30;
  const m=l===0?'bugün doluyor':l<0?null:`${l} gün kaldı`;if(!m)continue;
  if(l===w||l===7||l===1||l===0)add('ev-'+eid+'-'+l,'Evrak · Süre uyarısı',`${x.baslik} (${x.sirket||''}) — ${m}`,'v2.html#evrak')}

// 12) Müşteri takibi: takip tarihi gelen müşteriler (bugün/gecikmiş; gecikmişler için gün başına bir kez)
for(const [ck,x] of Object.entries(crS.val()||{})){if(!x||!x.takip||x.takip>T||H<9)continue;add('crm-'+ck+'-'+T,'Müşteri takibi',`${x.name||ck} — takip günü ${x.takip===T?'bugün':fd(x.takip)}`,'v2.html#musteri')}

// 13) Haftalık yönetim özeti: Pazartesi 08:00 sonrası ilk çalışmada
if(now.getDay()===1&&H>=8){const ago=n=>ymd(new Date(now.getTime()-n*864e5)),w0=ago(7),txA=arr(txS.val()),sm=ty=>txA.filter(t=>t.type===ty&&t.date>w0&&t.date<=T).reduce((q,t)=>q+(+t.amount||0),0),
  pq=arr(qS.val()).filter(q=>!q.status||q.status==='pending').length,kr=Object.values(enS.val()||{}).filter(x=>x&&+x.min>0&&(+x.adet||0)<=+x.min).length;
  add('hafta-'+T,'📊 Haftalık özet',`Gelir ${TL(sm('gelir'))} · Gider ${TL(sm('gider'))} · ${od.length} geciken görev · ${pq} bekleyen teklif${kr?' · '+kr+' kritik stok':''}`,'v2.html#ozet')}

const list=out.slice(0,8);let bad=new Set(),okN=0;
for(const n of list){
  const r=await admin.messaging().sendEachForMulticast({tokens:tokens.map(x=>x.t),data:{title:n.title,body:n.body,link:n.link,tag:n.key},webpush:{headers:{Urgency:'high',TTL:'86400'}}});
  r.responses.forEach((x,i)=>{if(x.success)okN++;else if(/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(x.error?.code||''))bad.add(tokens[i].k)});
  await U.child('push/sent/'+n.key).set(Date.now());
}
for(const k of bad)await U.child('push/tokens/'+k).remove();
// 30 günden eski gönderim kayıtlarını temizle
const old=Object.entries(sent).filter(([,t])=>t<Date.now()-30*864e5).slice(0,200);for(const [k] of old)await U.child('push/sent/'+k).remove();
console.log(`Bildirim: ${list.length} adet, ${okN} teslim, ${bad.size} geçersiz cihaz silindi`);
process.exit(0);

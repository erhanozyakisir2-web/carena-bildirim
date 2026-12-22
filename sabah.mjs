// Carena Ofis · sabah turu ve haftalık toplantı. GitHub Actions hafta içi her sabah çalıştırır.
// Departmanlara iş listesi hazırlar, Carena Yönetim'deki kuyruğa yazar ve Claude "Carena Ofis" görevini bir kez tetikler.
import admin from 'firebase-admin';
const sa=JSON.parse(process.env.FIREBASE_SA||'{}'),UID=(process.env.FIREBASE_UID||'').trim();
const RURL=(process.env.ROUTINE_URL||'').trim(),RTOK=(process.env.ROUTINE_TOKEN||'').trim();
const DRY=process.argv.includes('--dry'),FORCE=(process.argv.find(a=>a.startsWith('--gun='))||'').slice(6);
if(!sa.project_id||!UID){console.error('FIREBASE_SA veya FIREBASE_UID eksik');process.exit(1)}
if(!DRY&&(!RURL||!RTOK)){console.error('ROUTINE_URL veya ROUTINE_TOKEN eksik');process.exit(1)}
admin.initializeApp({credential:admin.credential.cert(sa),databaseURL:'https://gider-takip-1993e-default-rtdb.europe-west1.firebasedatabase.app'});
const U=admin.database().ref('users/'+UID),O=U.child('ofis');
const pad=n=>String(n).padStart(2,'0'),now=new Date(),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const T=ymd(now),addD=n=>ymd(new Date(now.getTime()+n*864e5)),fd=s=>s?s.slice(8,10)+'.'+s.slice(5,7)+'.'+s.slice(0,4):'yok';
const GUN=FORCE||['pazar','pazartesi','sali','carsamba','persembe','cuma','cumartesi'][now.getDay()];
const arr=v=>Array.isArray(v)?v.filter(Boolean):(v?Object.values(v).filter(Boolean):[]);
const TL=n=>new Intl.NumberFormat('tr-TR',{maximumFractionDigits:0}).format(+n||0);
if(['cumartesi','pazar'].includes(GUN)&&!FORCE){console.log('Hafta sonu, tur yok');process.exit(0)}

const done=(await O.child('sabah/'+T).get()).val();
if(done&&!FORCE){console.log('Bugünkü tur zaten yapıldı');process.exit(0)}

const NAMES={asistan:'Defne',satis:'Zeynep',b2b:'Emre',eticaret:'Ece',sosyal:'Kerem',katalog:'Ozan',arge:'Can',ihracat:'Deniz',lojistik:'Serkan',muhasebe:'Murat',ik:'Elif',bt:'Burak',hukuk:'Selin',operasyon:'Hakan'};
const ROLE={asistan:'Yönetici Asistanı',satis:'Satış & Pazarlama Müdürü',b2b:'B2B Bayi Portalı Sorumlusu',eticaret:'E-Ticaret & Pazaryeri Müdürü',sosyal:'Sosyal Medya Uzmanı',katalog:'Ürün-Teknik-Katalog Sorumlusu',arge:'Ar-Ge & Ür-Ge Müdürü',ihracat:'İthalat-İhracat-Gümrük Uzmanı',lojistik:'Lojistik Sorumlusu',muhasebe:'Muhasebe Müdürü',ik:'İK Müdürü',bt:'BT Sorumlusu',hukuk:'Hukuk Müşaviri',operasyon:'Operasyon & Üretim Müdürü'};
const [nmS,cfS,gS,txS,bS,qS,idS,prS]=await Promise.all(['ofis/config/company','ofis/config/company','gorevler','tx','borc/debts','teklif/quotes','ofis/ideas','ofis/prod'].map(p=>U.child(p).get()));
const no=(nmS.val()||{}).names||{};for(const k in no)if(NAMES[k]&&no[k])NAMES[k]=String(no[k]).slice(0,24);
const NOTES=String((cfS.val()||{}).notes||'').slice(0,4000);
const KAT={'carena-group':'Carena Group',carenaparts:'Carenaparts',otobakimevi:'OtoBakımEvi',enacore:'Enacore',kisisel:'Kişisel'};

// --- veriler ---
const tasks=arr(gS.val()).filter(t=>!t.done);
const late=tasks.filter(t=>t.dueDate&&t.dueDate<T),todayT=tasks.filter(t=>t.dueDate===T),week=tasks.filter(t=>t.dueDate>T&&t.dueDate<=addD(7));
const tline=t=>`- ${t.baslik} | ${KAT[t.kategori]||t.kategori||''} | son tarih ${fd(t.dueDate)} | öncelik ${t.oncelik||'orta'}${t.sorumlu?' | sorumlu '+(NAMES[t.sorumlu]||t.sorumlu):''}`;
const txAll=Object.entries(txS.val()||{}).filter(([k,v])=>k!=='cfg'&&v&&typeof v==='object').map(([,v])=>v);
const mo=T.slice(0,7),moTx=txAll.filter(t=>(t.date||'').startsWith(mo));
const sum=(a,ty)=>a.filter(t=>t.type===ty).reduce((s,t)=>s+(+t.amount||0),0);
const unpaid=txAll.filter(t=>t.type==='gider'&&!t.paid&&t.due&&t.due<=addD(7)).sort((a,b)=>a.due<b.due?-1:1);
const recv=txAll.filter(t=>t.type==='gelir'&&t.col&&!t.paid&&t.due&&t.due<=addD(7));
const debts=arr(bS.val()).map(d=>({...d,left:(+d.total||0)-arr(d.pay).reduce((s,p)=>s+(+p.amount||+p.a||0),0)})).filter(d=>d.left>0);
const debtSoon=debts.filter(d=>d.due&&d.due<=addD(14));
const quotes=arr(qS.val()).filter(q=>q.status==='pending');
const last7=txAll.filter(t=>t.date>=addD(-7)).sort((a,b)=>a.date<b.date?1:-1).slice(0,60);
const ideas=arr(idS.val()).slice(-20).map(i=>'- '+i.title+' ('+(i.status||'Yeni')+')').join('\n')||'yok';
const prod=arr(prS.val()).filter(p=>p.status!=='Tamamlandı').slice(0,25).map(p=>`- ${p.product} | ${p.qty} ${p.unit} | termin ${fd(p.due)} | ${p.status}`).join('\n')||'yok';
const FIN=`Bu ay (${mo}): gelir ${TL(sum(moTx,'gelir'))} TL, gider ${TL(sum(moTx,'gider'))} TL, tahsilat ${TL(sum(moTx,'tahsilat'))} TL.
7 gün içinde ödenecek giderler:\n${unpaid.map(t=>`- ${t.name} | ${TL(t.amount)} | vade ${fd(t.due)}`).join('\n')||'yok'}
7 gün içinde beklenen tahsilatlar:\n${recv.map(t=>`- ${t.cust||t.name} | ${TL(t.amount)} | ${fd(t.due)}`).join('\n')||'yok'}
14 gün içinde vadesi gelen borçlar:\n${debtSoon.map(d=>`- ${d.name} (${d.creditor||''}) | kalan ${TL(d.left)} ${d.cur||'TL'} | vade ${fd(d.due)}`).join('\n')||'yok'}
Bekleyen teklifler: ${quotes.length} adet${quotes.length?'\n'+quotes.slice(0,10).map(q=>`- ${q.name} | ${TL(q.total)} ${q.currency||''} | geçerlilik ${fd(q.valid)}`).join('\n'):''}`;
const TASKS=`Geciken görevler (${late.length}):\n${late.slice(0,20).map(tline).join('\n')||'yok'}\nBugün (${todayT.length}):\n${todayT.map(tline).join('\n')||'yok'}\nBu hafta (${week.length}):\n${week.slice(0,20).map(tline).join('\n')||'yok'}`;
const base=k=>`Sen ${NAMES[k]}, Carena Group'un ${ROLE[k]}. Carena Group: Carenaparts (B2B oto yedek parça, Avrupa operasyonları), Enacore (oto bakım ürünleri üretimi, B2B/B2C, bayilik), OtoBakımEvi (perakende e-ticaret, hazırlık aşamasında). Bugün ${fd(T)}, ${GUN}. Patron: Erhan Bey (CEO).${NOTES?'\n\nŞİRKET NOTLARI:\n'+NOTES:''}`;

// --- günün işleri ---
const items=[];const add=(dept,kind,title,prompt,web=false)=>items.push({id:O.push().key,dept,origin:'team',kind,title,web,prompt});
add('asistan','rapor','Sabah brifingi · '+fd(T),`${base('asistan')}

Sabah turu: Erhan Bey'e günün brifingini hazırla. Kısa ve net olsun: bugün mutlaka yapılması gerekenler, geciken işler (kime ait), yaklaşan ödeme/tahsilat/borç vadeleri, bekleyen teklifler ve senin önerdiğin 3 öncelik. Riskleri açıkça söyle. replies'a 2-3 cümlelik "Günaydın" özeti yaz.

GÖREVLER:\n${TASKS}\n\nFİNANS:\n${FIN}`);
add('muhasebe','rapor','Finans kontrolü · '+fd(T),`${base('muhasebe')}

Sabah turu: son 7 günün kayıtlarını kontrol et. Mükerrer olabilecek, olağandışı tutarlı, kategorisi veya açıklaması eksik kayıtları listele; yaklaşan ödemeleri ve nakit durumunu yorumla. Sorun yoksa "temiz" de. Kayıt ekleme. replies'a tek cümlelik özet yaz.

SON 7 GÜN (tarih|tür|tutar|grup|kalem|not):\n${last7.map(t=>[t.date,t.type,t.amount,t.cat,t.name,t.note||''].join('|')).join('\n')||'kayıt yok'}\n\n${FIN}`);
if(['pazartesi','persembe'].includes(GUN))add('satis','rapor','Pazar ve rakip taraması · '+fd(T),`${base('satis')}

Sabah turu: web'de araştırarak oto bakım ürünleri (Türkiye ve Almanya/AB) ve oto yedek parça B2B pazarındaki son gelişmeleri, rakip kampanyalarını ve fiyat hareketlerini tara. Enacore ve Carenaparts için 3 somut fırsat ve 1-2 tehdit çıkar. Kaynakları ekle. replies'a kısa özet yaz.`,true);
if(GUN==='carsamba')add('arge','fikir','Haftanın fikirleri · '+fd(T),`${base('arge')}

Sabah turu: Enacore, Carenaparts ve OtoBakımEvi için 3 yeni, birbirinden farklı ve uygulanabilir fikir üret (ürün, kanal, maliyet, ihracat). Panodaki fikirleri tekrar etme. ideas dizisine yaz, replies'a kısa not ekle.

PANODAKİ FİKİRLER:\n${ideas}\n\nAÇIK ÜRETİM İŞLERİ:\n${prod}`);
if(GUN==='cuma')add('hukuk','rapor','Haftalık mevzuat notu · '+fd(T),`${base('hukuk')}

Sabah turu: web'de araştırarak bu hafta Türkiye'de e-ticaret, KVKK, vergi/e-fatura, kimyasal ürün etiketleme ve ihracat-gümrük alanlarında yayımlanan, Carena Group'u etkileyebilecek düzenlemeleri özetle. Her biri için "bizi nasıl etkiler, ne yapmalıyız" yaz. Emin olmadığın bilgiyi verme, kaynak ekle. replies'a kısa özet yaz.`,true);
if(GUN==='pazartesi')add('toplanti','toplanti','Haftalık yönetim toplantısı · '+fd(T),`Haftalık yönetim toplantısı. Katılımcılar: ${Object.keys(NAMES).map(k=>NAMES[k]+' ('+ROLE[k]+')').join(', ')}.
Gündem: geçen haftanın değerlendirmesi, geciken işler, finans ve nakit durumu, bu haftanın öncelikleri, her departmanın ihtiyaçları. Her departman kendi alanından 2-4 cümlelik somut görüş versin (söyleyecek bir şeyi olmayan kısa geçsin); birbirlerine itiraz edebilirler. Sonunda Erhan Bey'e karar önerisi, riskler ve aksiyon listesi çıkar; aksiyonları actions'a task olarak ekle (owner departman anahtarı). replies'a Defne'nin ağzından 2 cümlelik özet yaz (dept: asistan).${NOTES?'\n\nŞİRKET NOTLARI:\n'+NOTES:''}

GÖREVLER:\n${TASKS}\n\nFİNANS:\n${FIN}\n\nFİKİRLER:\n${ideas}\n\nÜRETİM:\n${prod}`);

const text=JSON.stringify({v:1,sent:Date.now(),items});
console.log(GUN,'·',items.length,'iş ·',text.length,'karakter');
if(DRY){console.log(items.map(i=>i.dept+' · '+i.title).join('\n'));process.exit(0)}
if(text.length>64000){console.error('İstek çok büyük');process.exit(1)}
for(const it of items)await O.child('queue/'+it.id).set({dept:it.dept,origin:it.origin,kind:it.kind,title:it.title,web:it.web,prompt:it.prompt.slice(0,30000),status:'gönderildi',at:Date.now(),by:'sabah'});
const r=await fetch(RURL,{method:'POST',headers:{'Authorization':'Bearer '+RTOK,'anthropic-version':'2026-10-21','anthropic-beta':'experimental-cc-routine-2026-04-01','Content-Type':'application/json'},body:JSON.stringify({text})});
const j=await r.json().catch(()=>({}));
if(!r.ok){console.error('Claude hatası',r.status,JSON.stringify(j).slice(0,300));for(const it of items)await O.child('queue/'+it.id).update({status:'bekliyor'});process.exit(1)}
await O.child('sabah/'+T).set({at:Date.now(),n:items.length});
await O.child('config/claude/fires/'+T).transaction(n=>(+n||0)+1);
await O.child('log/'+O.push().key).set({dept:'asistan',text:`Sabah turu başladı: ${items.map(i=>NAMES[i.dept]||'Toplantı').join(', ')}`,at:Date.now()});
console.log('Gönderildi',j.claude_code_session_url||'');
process.exit(0);

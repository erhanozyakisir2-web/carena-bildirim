// Carena Yönetim - bildirim gönderici (GitHub Actions'ta çalışır)
// Faturalar, borçlar, alacaklar ve görev hatırlatmalarını telefonlara FCM ile gönderir.
const TZ = 'Europe/Istanbul';
const TL = n => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(n || 0);
const arr = o => (o ? Object.values(o) : []).filter(Boolean);

function istanbulNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  const today = `${p.year}-${p.month}-${p.day}`;
  const tm = new Date(Date.UTC(+p.year, +p.month - 1, +p.day + 1)).toISOString().slice(0, 10);
  const ago = n => new Date(Date.UTC(+p.year, +p.month - 1, +p.day - n)).toISOString().slice(0, 10);
  return { today, tomorrow: tm, hm: `${p.hour}:${p.minute}`, ago };
}

const dueOf = t => t.due || t.date;
const pays = d => arr(d.pay).reduce((s, p) => s + (+p.amount || 0), 0);
const dRest = d => Math.max(0, (+d.total || 0) - pays(d));
const sRest = t => Math.max(0, (+t.amount || 0) - (+t.col || 0));
const list = (items, f, max = 4) => items.slice(0, max).map(f).join(', ') + (items.length > max ? ` +${items.length - max}` : '');

// data: users/<uid> altındaki veri. Dönen: gönderilecek mesajlar (daha önce gönderilenler hariç)
function buildMessages(data, now, opts = {}) {
  const sent = (data.push && data.push.sent) || {};
  const out = [];
  const add = (key, title, body, url) => { if (!sent[key]) out.push({ key, title, body, url: url || 'v2.html' }); };
  const { today, tomorrow, hm } = now;

  // --- Görevler ve notlar (saati gelince) ---
  for (const g of arr(data.gorevler)) {
    if (g.done || !g.dueDate || !g.hatirlatma || g.remindedAt) continue;
    if (g.dueDate === today && hm >= g.hatirlatma) add(`g:${g.id}:${today}`, '⏰ Görev hatırlatma', `${g.hatirlatma} · ${g.baslik}`, 'v2.html#gorevler');
  }
  for (const n of arr(data.notlar)) {
    if (n.done || !n.saat || n.remindedAt) continue;
    if (n.tarih === today && hm >= n.saat) add(`n:${n.id}:${today}`, '📝 Not hatırlatma', `${n.saat} · ${String(n.metin || '').split('\n')[0].slice(0, 90)}`, 'v2.html#gorevler');
  }

  const morning = hm >= '08:00', evening = hm >= '17:00';

  // --- Faturalar / giderler ---
  const bills = arr(data.tx).filter(t => t.type === 'gider' && !t.sale && !t.paid);
  const bTod = bills.filter(t => dueOf(t) === today), bTom = bills.filter(t => dueOf(t) === tomorrow);
  const bLate = bills.filter(t => dueOf(t) < today && dueOf(t) >= now.ago(30));
  const bf = t => `${t.name}${t.wait && !(+t.amount > 0) ? ' (fatura bekleniyor)' : ' ' + TL(t.amount)}`;
  if (morning && (bTod.length || bTom.length || bLate.length)) {
    const parts = [];
    if (bTod.length) parts.push(`Bugün: ${list(bTod, bf)}`);
    if (bTom.length) parts.push(`Yarın: ${list(bTom, bf)}`);
    if (bLate.length) parts.push(`Gecikmiş: ${bLate.length} kalem ${TL(bLate.reduce((s, t) => s + (+t.amount || 0), 0))}`);
    add(`f:${today}`, '💳 Ödeme hatırlatma', parts.join(' · '), 'v2.html#finans');
  }
  if (evening && bTod.length) add(`fe:${today}`, '💳 Bugün son ödeme günü', `Henüz ödenmedi: ${list(bTod, bf)}`, 'v2.html#finans');

  // --- Borçlar ---
  const debts = arr(data.borc && data.borc.debts).filter(d => dRest(d) > 0 && d.due);
  const dTod = debts.filter(d => d.due === today), dTom = debts.filter(d => d.due === tomorrow), dLate = debts.filter(d => d.due < today);
  const MC = (n, c) => (!c || c === 'TRY') ? TL(n) : new Intl.NumberFormat('tr-TR', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(n || 0);
  const df = d => `${d.creditor} ${MC(dRest(d), d.cur)}`;
  if (morning && (dTod.length || dTom.length || dLate.length)) {
    const parts = [];
    if (dTod.length) parts.push(`Bugün: ${list(dTod, df)}`);
    if (dTom.length) parts.push(`Yarın: ${list(dTom, df)}`);
    if (dLate.length) parts.push(`Gecikmiş: ${dLate.length} borç (${list(dLate, df)})`);
    add(`b:${today}`, '🏦 Borç vadesi', parts.join(' · '), 'v2.html#borclar');
  }

  // --- Alacaklar (satışlar) ---
  // Cari tahsilatlar (siparişe bağlı olmayan) müşteri bazında vadesi geçen tutardan düşülür
  const cpay = {};
  for (const p of arr(data.tx).filter(t => t.type === 'tahsilat' || t.type === 'alis' || t.type === 'odeme')) cpay[p.cust] = (cpay[p.cust] || 0) + (p.type === 'odeme' ? -1 : 1) * (+p.amount || 0);
  const late0 = {};
  for (const t of arr(data.tx).filter(t => t.sale && sRest(t) > 0 && t.due && t.due < today)) late0[t.cust] = (late0[t.cust] || 0) + sRest(t);
  const lateNet = Object.entries(late0).map(([c, v]) => [c, Math.max(0, v - (cpay[c] || 0))]).filter(x => x[1] > 0.004);
  const recs = arr(data.tx).filter(t => t.sale && sRest(t) > 0 && t.due);
  const rTod = recs.filter(t => t.due === today), rLate = lateNet;
  const rf = t => `${t.cust || t.name} ${TL(sRest(t))}`;
  if (morning && (rTod.length || rLate.length)) {
    const parts = [];
    if (rTod.length) parts.push(`Bugün vadesi gelen: ${list(rTod, rf)}`);
    if (rLate.length) parts.push(`Vadesi geçen: ${rLate.length} müşteri ${TL(rLate.reduce((s, x) => s + x[1], 0))}`);
    add(`a:${today}`, '💰 Tahsilat hatırlatma', parts.join(' · '), 'v2.html#finans');
  }
  return out;
}

async function main() {
  const admin = require('firebase-admin');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)), databaseURL: process.env.DB_URL || 'https://gider-takip-1993e-default-rtdb.europe-west1.firebasedatabase.app' });
  const db = admin.database(), test = process.env.TEST === '1', dry = process.env.DRY === '1';
  // LOOP_MIN > 0: bu çalışma süresince her ~45 sn'de bir kontrol et (neredeyse anlık bildirim)
  const loopMin = test ? 0 : +process.env.LOOP_MIN || 0, endAt = Date.now() + loopMin * 60000, gap = 45000;
  do {
    await pass(admin, db, istanbulNow(), test, dry);
    if (!loopMin) break;
    if (Date.now() + gap + 20000 > endAt) break;
    await new Promise(r => setTimeout(r, gap));
  } while (true);
}

async function pass(admin, db, now, test, dry) {
  const users = (await admin.auth().listUsers(20)).users;
  for (const u of users) {
    const get = async p => (await db.ref(`users/${u.uid}/${p}`).get()).val();
    const [tx, gorevler, notlar, borc, push] = await Promise.all(['tx', 'gorevler', 'notlar', 'borc', 'push'].map(get));
    const tokens = Object.entries((push && push.tokens) || {});
    if (!tokens.length) { console.log('Kayıtlı telefon yok, atlandı'); continue; }
    const msgs = test ? [{ key: 'test:' + Date.now(), title: '✅ Test bildirimi', body: 'Bildirim sistemi çalışıyor.', url: 'v2.html' }] : buildMessages({ tx, gorevler, notlar, borc, push }, now);
    console.log(`${tokens.length} telefon, ${msgs.length} bildirim`);
    for (const m of msgs) {
      if (dry) { console.log('DRY:', m.title); continue; }
      let ok = 0;
      for (const [tk, v] of tokens) {
        try {
          await admin.messaging().send({ token: v.token, data: { title: m.title, body: m.body, url: m.url }, webpush: { headers: { Urgency: 'high', TTL: '43200' } } });
          ok++;
        } catch (e) {
          const c = e.code || '';
          if (c.includes('registration-token-not-registered') || c.includes('invalid-registration-token')) { await db.ref(`users/${u.uid}/push/tokens/${tk}`).remove(); console.log('Geçersiz telefon kaydı silindi'); }
          else console.log('Gönderilemedi:', c);
        }
      }
      if (ok && !test) await db.ref(`users/${u.uid}/push/sent/${m.key.replace(/[.#$\[\]\/]/g, '_')}`).set(Date.now());
    }
    // 4 günden eski gönderim kayıtlarını temizle
    const old = Object.entries((push && push.sent) || {}).filter(([, t]) => Date.now() - t > 4 * 864e5);
    for (const [k] of old) await db.ref(`users/${u.uid}/push/sent/${k}`).remove();
  }
}
module.exports = { buildMessages, istanbulNow };
if (require.main === module) main().then(() => process.exit(0)).catch(e => { console.error('HATA:', e.code || e.message); process.exit(1); });

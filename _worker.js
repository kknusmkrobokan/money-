/* =====================================================================
   Money+  -  server (Cloudflare Pages, mode _worker.js)

   Yang dibutuhkan di Cloudflare > proyek Pages > Settings:
     Bindings  : D1 database dengan nama variabel  DB          (wajib)
     Variables : KODE_UNDANGAN = kode bebas                    (opsional)
                 Kalau diisi, hanya yang tahu kode ini bisa mendaftar.

   Tabel dibuat otomatis saat website pertama kali dibuka.

   Kata sandi: browser mengolah kata sandi dengan PBKDF2 (600.000 putaran)
   dan hanya mengirim hasilnya. Server menambah garam acak lalu menyimpan
   hash-nya, jadi kata sandi asli tidak pernah sampai atau tersimpan di sini.
   ===================================================================== */

const HARI = 86400;
const UMUR_SESI = 30 * HARI;
const MAKS = 1000000000000;

/* ---------- Skema ---------- */
const milik = 'user_id TEXT NOT NULL REFERENCES pengguna(id) ON DELETE CASCADE';
const uang = k => `${k} INTEGER NOT NULL CHECK (${k} BETWEEN 1 AND ${MAKS})`;
const SKEMA = [
  `CREATE TABLE IF NOT EXISTS pengguna (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, garam TEXT NOT NULL, sandi TEXT NOT NULL,
    pemulihan TEXT NOT NULL, kode_admin TEXT, nama TEXT NOT NULL DEFAULT '', saldo_awal INTEGER NOT NULL DEFAULT 0,
    anggaran_tabungan INTEGER NOT NULL DEFAULT 0, darurat_bulan INTEGER NOT NULL DEFAULT 3, darurat_biaya INTEGER NOT NULL DEFAULT 0,
    darurat_rencana INTEGER NOT NULL DEFAULT 0, dibuat INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sesi (token TEXT PRIMARY KEY, ${milik}, kedaluwarsa INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS i_sesi ON sesi (user_id)`,
  `CREATE TABLE IF NOT EXISTS percobaan (kunci TEXT NOT NULL, waktu INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS i_percobaan ON percobaan (kunci, waktu)`,
  `CREATE TABLE IF NOT EXISTS kategori (id INTEGER PRIMARY KEY, ${milik}, nama TEXT NOT NULL COLLATE NOCASE, tipe TEXT NOT NULL CHECK (tipe IN ('masuk','keluar')),
    warna TEXT NOT NULL, anggaran INTEGER, UNIQUE (user_id, tipe, nama))`,
  `CREATE TABLE IF NOT EXISTS transaksi (id INTEGER PRIMARY KEY, ${milik}, tipe TEXT NOT NULL CHECK (tipe IN ('masuk','keluar')),
    kategori_id INTEGER, ${uang('nominal')}, tanggal TEXT NOT NULL, catatan TEXT NOT NULL DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS i_transaksi ON transaksi (user_id)`,
  `CREATE TABLE IF NOT EXISTS tabungan (id INTEGER PRIMARY KEY, ${milik}, nama TEXT NOT NULL, jenis TEXT NOT NULL DEFAULT 'lainnya',
    target INTEGER, tenggat TEXT, setoran INTEGER, UNIQUE (id, user_id))`,
  `CREATE INDEX IF NOT EXISTS i_tabungan ON tabungan (user_id)`,
  `CREATE TABLE IF NOT EXISTS mutasi (id INTEGER PRIMARY KEY, ${milik}, tabungan_id INTEGER NOT NULL, tipe TEXT NOT NULL CHECK (tipe IN ('setor','tarik')),
    ${uang('nominal')}, tanggal TEXT NOT NULL, catatan TEXT NOT NULL DEFAULT '', FOREIGN KEY (tabungan_id, user_id) REFERENCES tabungan (id, user_id) ON DELETE CASCADE)`,
  `CREATE INDEX IF NOT EXISTS i_mutasi ON mutasi (user_id)`,
  `CREATE INDEX IF NOT EXISTS i_mutasi_tab ON mutasi (tabungan_id)`,
  `CREATE TABLE IF NOT EXISTS darurat (id INTEGER PRIMARY KEY, ${milik}, tipe TEXT NOT NULL CHECK (tipe IN ('setor','tarik')),
    ${uang('nominal')}, tanggal TEXT NOT NULL, catatan TEXT NOT NULL DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS i_darurat ON darurat (user_id)`,
  `CREATE TABLE IF NOT EXISTS hutang (id INTEGER PRIMARY KEY, ${milik}, arah TEXT NOT NULL CHECK (arah IN ('hutang','piutang')), pihak TEXT NOT NULL,
    ${uang('nominal')}, tanggal TEXT NOT NULL, jatuh_tempo TEXT, ke_saldo INTEGER NOT NULL DEFAULT 1, catatan TEXT NOT NULL DEFAULT '', UNIQUE (id, user_id))`,
  `CREATE INDEX IF NOT EXISTS i_hutang ON hutang (user_id)`,
  `CREATE TABLE IF NOT EXISTS bayar (id INTEGER PRIMARY KEY, ${milik}, hutang_id INTEGER NOT NULL, ${uang('nominal')}, tanggal TEXT NOT NULL,
    catatan TEXT NOT NULL DEFAULT '', FOREIGN KEY (hutang_id, user_id) REFERENCES hutang (id, user_id) ON DELETE CASCADE)`,
  `CREATE INDEX IF NOT EXISTS i_bayar ON bayar (user_id)`,
  `CREATE INDEX IF NOT EXISTS i_bayar_hut ON bayar (hutang_id)`,
  `CREATE TABLE IF NOT EXISTS dompet (id INTEGER PRIMARY KEY, ${milik}, nama TEXT NOT NULL COLLATE NOCASE, jenis TEXT NOT NULL DEFAULT 'tunai',
    saldo_awal INTEGER NOT NULL DEFAULT 0, UNIQUE (user_id, nama), UNIQUE (id, user_id))`,
  `CREATE TABLE IF NOT EXISTS pindah (id INTEGER PRIMARY KEY, ${milik}, dari_id INTEGER NOT NULL, ke_id INTEGER NOT NULL, ${uang('nominal')}, tanggal TEXT NOT NULL,
    catatan TEXT NOT NULL DEFAULT '', CHECK (dari_id <> ke_id), FOREIGN KEY (dari_id, user_id) REFERENCES dompet (id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (ke_id, user_id) REFERENCES dompet (id, user_id) ON DELETE CASCADE)`,
  `CREATE INDEX IF NOT EXISTS i_pindah ON pindah (user_id)`,
  // Pengaman: kategori harus milik sendiri; tabungan & dana darurat tidak boleh minus; bayar tidak melebihi hutang.
  ...['INSERT', 'UPDATE'].map(a => `CREATE TRIGGER IF NOT EXISTS t_kategori_${a} BEFORE ${a} ON transaksi WHEN NEW.kategori_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM kategori WHERE id = NEW.kategori_id AND user_id = NEW.user_id AND tipe = NEW.tipe) BEGIN SELECT RAISE(ABORT, 'KATEGORI_SALAH'); END`),
  ...[['INSERT', 'NEW'], ['DELETE', 'OLD']].map(([a, r]) => `CREATE TRIGGER IF NOT EXISTS t_mutasi_${a} AFTER ${a} ON mutasi WHEN EXISTS (SELECT 1 FROM pengguna WHERE id = ${r}.user_id) AND EXISTS (SELECT 1 FROM tabungan WHERE id = ${r}.tabungan_id)
    AND (SELECT COALESCE(SUM(CASE tipe WHEN 'setor' THEN nominal ELSE -nominal END), 0) FROM mutasi WHERE tabungan_id = ${r}.tabungan_id) < 0 BEGIN SELECT RAISE(ABORT, 'TABUNGAN_KURANG'); END`),
  ...[['INSERT', 'NEW'], ['DELETE', 'OLD']].map(([a, r]) => `CREATE TRIGGER IF NOT EXISTS t_darurat_${a} AFTER ${a} ON darurat WHEN EXISTS (SELECT 1 FROM pengguna WHERE id = ${r}.user_id)
    AND (SELECT COALESCE(SUM(CASE tipe WHEN 'setor' THEN nominal ELSE -nominal END), 0) FROM darurat WHERE user_id = ${r}.user_id) < 0 BEGIN SELECT RAISE(ABORT, 'DARURAT_KURANG'); END`),
  `CREATE TRIGGER IF NOT EXISTS t_bayar AFTER INSERT ON bayar WHEN (SELECT SUM(nominal) FROM bayar WHERE hutang_id = NEW.hutang_id) > (SELECT nominal FROM hutang WHERE id = NEW.hutang_id)
    BEGIN SELECT RAISE(ABORT, 'BAYAR_LEBIH'); END`,
  `CREATE TRIGGER IF NOT EXISTS t_hutang AFTER UPDATE ON hutang WHEN (SELECT COALESCE(SUM(nominal), 0) FROM bayar WHERE hutang_id = NEW.id) > NEW.nominal
    BEGIN SELECT RAISE(ABORT, 'BAYAR_LEBIH'); END`
];
// Tabel yang mencatat uang keluar/masuk dompet.
const ARUS = ['transaksi', 'mutasi', 'darurat', 'hutang', 'bayar'];
// Kolom yang menyusul setelah versi pertama; database lama mendapatkannya lewat ALTER.
// dihitung = 0: dompet tidak ikut total saldo. untuk: NULL = bebas dipakai, 0 = dana darurat, selain itu id tujuan tabungan. ke_saldo = 0: catatan lama yang tidak menyentuh dompet mana pun.
const KOLOM_BARU = [...ARUS.map(t => [t, 'dompet_id INTEGER']), ['dompet', 'dihitung INTEGER NOT NULL DEFAULT 1'], ['dompet', 'untuk INTEGER'],
  ...['mutasi', 'bayar'].map(t => [t, 'ke_saldo INTEGER NOT NULL DEFAULT 1'])];
const SKEMA_DOMPET = ARUS.flatMap(t => ['INSERT', 'UPDATE'].map(a => `CREATE TRIGGER IF NOT EXISTS t_dompet_${t}_${a} BEFORE ${a} ON ${t} WHEN NEW.dompet_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM dompet WHERE id = NEW.dompet_id AND user_id = NEW.user_id) BEGIN SELECT RAISE(ABORT, 'DOMPET_SALAH'); END`)).concat(['INSERT', 'UPDATE'].map(a => `CREATE TRIGGER IF NOT EXISTS t_untuk_${a} BEFORE ${a} ON dompet WHEN NEW.untuk > 0
    AND NOT EXISTS (SELECT 1 FROM tabungan WHERE id = NEW.untuk AND user_id = NEW.user_id) BEGIN SELECT RAISE(ABORT, 'TUJUAN_SALAH'); END`));
const KATEGORI_AWAL = [['Gaji', 'masuk', '#1f8a5f'], ['Usaha', 'masuk', '#5b7fd6'], ['Uang saku', 'masuk', '#f2c14e'], ['Lain-lain', 'masuk', '#9aa8a0'],
  ['Makanan', 'keluar', '#1f8a5f'], ['Transportasi', 'keluar', '#f2a58a'], ['Belanja', 'keluar', '#f2c14e'], ['Tagihan', 'keluar', '#5b7fd6'],
  ['Pendidikan', 'keluar', '#7a5bb5'], ['Kesehatan', 'keluar', '#d96c8a'], ['Hiburan', 'keluar', '#4fb8c4'], ['Lain-lain', 'keluar', '#9aa8a0']];

/* ---------- Pemeriksa isian ---------- */
class Galat extends Error { constructor(pesan, status = 400, kode = '') { super(pesan); this.status = status; this.kode = kode; } }
const salah = n => { throw new Galat(`Isian ${n} tidak valid.`); };
const V = {
  teks: (min, maks) => (v, n) => { if (typeof v !== 'string') salah(n); v = v.trim(); if (v.length < min || v.length > maks) salah(n); return v; },
  uang: (v, n) => Number.isSafeInteger(v) && v >= 1 && v <= MAKS ? v : salah(n),
  uangNol: (v, n) => Number.isSafeInteger(v) && v >= 0 && v <= MAKS ? v : salah(n),
  tanggal: (v, n) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v ? v : salah(n),
  id: (v, n) => Number.isSafeInteger(v) && v > 0 ? v : salah(n),
  pilih: (...o) => (v, n) => o.includes(v) ? v : salah(n),
  warna: (v, n) => /^#[0-9a-f]{6}$/i.test(v) ? v : salah(n),
  boleh: f => (v, n) => v === null || v === undefined ? null : f(v, n),
  bulan: (v, n) => Number.isSafeInteger(v) && v >= 1 && v <= 36 ? v : salah(n),
  ya: v => v ? 1 : 0,
  yaBawaan: v => v === undefined || v ? 1 : 0 // tidak dikirim = ya
};
const ALIRAN = V.pilih('masuk', 'keluar'), GERAK = V.pilih('setor', 'tarik'), CATATAN = V.teks(0, 200), DOMPET = V.boleh(V.id);
// Kolom yang boleh diisi dari browser. Tabel tanpa `ubah` hanya bisa ditambah dan dihapus.
const TABEL = {
  dompet: { ubah: true, kolom: { nama: V.teks(1, 40), jenis: V.pilih('tunai', 'bank', 'ewallet', 'investasi', 'lainnya'), saldo_awal: V.uangNol, dihitung: V.yaBawaan, untuk: V.boleh(V.uangNol) } },
  kategori: { ubah: true, kolom: { nama: V.teks(1, 40), tipe: ALIRAN, warna: V.warna, anggaran: V.boleh(V.uang) } },
  transaksi: { ubah: true, kolom: { tipe: ALIRAN, kategori_id: V.boleh(V.id), dompet_id: DOMPET, nominal: V.uang, tanggal: V.tanggal, catatan: CATATAN } },
  tabungan: { ubah: true, kolom: { nama: V.teks(1, 60), jenis: V.teks(1, 20), target: V.boleh(V.uang), tenggat: V.boleh(V.tanggal), setoran: V.boleh(V.uang) } },
  mutasi: { kolom: { tabungan_id: V.id, dompet_id: DOMPET, tipe: GERAK, nominal: V.uang, tanggal: V.tanggal, ke_saldo: V.yaBawaan, catatan: CATATAN } },
  darurat: { kolom: { dompet_id: DOMPET, tipe: GERAK, nominal: V.uang, tanggal: V.tanggal, catatan: CATATAN } },
  hutang: { ubah: true, kolom: { arah: V.pilih('hutang', 'piutang'), pihak: V.teks(1, 60), dompet_id: DOMPET, nominal: V.uang, tanggal: V.tanggal, jatuh_tempo: V.boleh(V.tanggal), ke_saldo: V.ya, catatan: CATATAN } },
  bayar: { kolom: { hutang_id: V.id, dompet_id: DOMPET, nominal: V.uang, tanggal: V.tanggal, ke_saldo: V.yaBawaan, catatan: CATATAN } },
  pindah: { kolom: { dari_id: V.id, ke_id: V.id, nominal: V.uang, tanggal: V.tanggal, catatan: CATATAN } }
};
const PROFIL = { nama: V.teks(0, 80), saldo_awal: V.uangNol, anggaran_tabungan: V.uangNol, darurat_bulan: V.bulan, darurat_biaya: V.uangNol, darurat_rencana: V.uangNol };
const kolomProfil = 'username, ' + Object.keys(PROFIL).join(', ');

function saring(aturan, isi, sebagian) {
  const hasil = {};
  for (const [k, f] of Object.entries(aturan)) if (!sebagian || k in isi) hasil[k] = f(isi[k], k);
  if (!Object.keys(hasil).length) throw new Galat('Tidak ada yang diubah.');
  return hasil;
}

/* ---------- Kriptografi ---------- */
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const acak = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sama = (a, b) => { if (a.length !== b.length) return false; let s = 0; for (let i = 0; i < a.length; i++) s |= a.charCodeAt(i) ^ b.charCodeAt(i); return s === 0; };
const kodeBaru = () => { const h = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', a = crypto.getRandomValues(new Uint8Array(20)); return [...a].map((x, i) => (i && i % 5 === 0 ? '-' : '') + h[x % 32]).join(''); };
const rapikan = k => String(k ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const kunci = (v, n = 'kata sandi') => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v) ? v : salah(n);
const namaAkun = v => { v = String(v ?? '').trim().toLowerCase(); if (!/^[a-z0-9._]{3,30}$/.test(v)) throw new Galat('Username harus 3 sampai 30 karakter: huruf, angka, titik, atau garis bawah.'); return v; };

/* ---------- Server ---------- */
let skemaSiap = false;
async function siapkanSkema(db) {
  if (skemaSiap) return;
  // Sidik jari skema disimpan di database. Kalau masih sama, semua pemeriksaan tabel dilewati supaya server cepat bangun.
  const versi = await sha(JSON.stringify([SKEMA, KOLOM_BARU, SKEMA_DOMPET]));
  try { if ((await db.prepare('SELECT versi FROM skema WHERE id = 1').first())?.versi === versi) { skemaSiap = true; return; } }
  catch (e) { if (!/no such table/i.test(e.message)) throw e; }
  await db.batch(SKEMA.map(s => db.prepare(s)));
  for (const [t, kolom] of KOLOM_BARU) { // tambahkan kalau belum ada
    try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN ${kolom}`).run(); }
    catch (e) { if (!/duplicate column/i.test(e.message)) throw e; }
  }
  // Dicatat paling akhir: kalau ada langkah yang gagal, pemeriksaan diulang pada permintaan berikutnya.
  await db.batch([...SKEMA_DOMPET.map(s => db.prepare(s)), db.prepare('CREATE TABLE IF NOT EXISTS skema (id INTEGER PRIMARY KEY, versi TEXT NOT NULL)')]);
  await db.prepare('INSERT OR REPLACE INTO skema VALUES (1, ?)').bind(versi).run();
  skemaSiap = true;
}
const kini = () => Math.floor(Date.now() / 1000);
const jawab = (isi, status = 200, kepala = {}) => new Response(JSON.stringify(isi), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...kepala } });
const kue = (token, umur) => ({ 'set-cookie': `mplus=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${umur}` });

async function batasi(db, batas) { // [[kunci, maksimal, detik], ...]
  for (const [k, maks, detik] of batas) {
    const { n } = await db.prepare('SELECT COUNT(*) n FROM percobaan WHERE kunci = ? AND waktu > ?').bind(k, kini() - detik).first();
    if (n >= maks) throw new Galat('Terlalu banyak percobaan. Tunggu 15 menit lalu coba lagi.', 429);
  }
}
const catatCoba = (db, ...k) => db.batch([db.prepare('DELETE FROM percobaan WHERE waktu < ?').bind(kini() - HARI), ...k.map(x => db.prepare('INSERT INTO percobaan VALUES (?, ?)').bind(x, kini()))]);
async function sesiBaru(db, id) {
  const token = acak(32);
  await db.batch([db.prepare('DELETE FROM sesi WHERE user_id = ? AND kedaluwarsa < ?').bind(id, kini()),
    db.prepare('INSERT INTO sesi VALUES (?, ?, ?)').bind(await sha(token), id, kini() + UMUR_SESI)]);
  return kue(token, UMUR_SESI);
}

async function api(req, env, jalur) {
  const db = env.DB;
  if (!db?.prepare) throw new Galat('Database belum disambungkan. Di Cloudflare, buka Settings > Bindings, tambahkan D1 database dengan nama DB, lalu deploy ulang.', 503, 'DB');
  await siapkanSkema(db);
  const m = req.method, asal = req.headers.get('origin');
  let isi = {};
  if (m !== 'GET') {
    // Tolak permintaan dari situs lain (CSRF).
    if ((asal && asal !== new URL(req.url).origin) || !/^application\/json/.test(req.headers.get('content-type') || '')) throw new Galat('Permintaan ditolak.', 403);
    const t = await req.text();
    if (t.length > 10000) throw new Galat('Data terlalu besar.', 413);
    try { isi = t ? JSON.parse(t) : {}; } catch { throw new Galat('Data tidak valid.'); }
    if (!isi || typeof isi !== 'object' || Array.isArray(isi)) throw new Galat('Data tidak valid.');
  }
  const [a, b] = jalur, rute = `${m} ${jalur.join('/')}`;
  const ip = (await sha('ip' + (req.headers.get('cf-connecting-ip') || ''))).slice(0, 24);
  const token = /(?:^|;\s*)mplus=([0-9a-f]{64})/.exec(req.headers.get('cookie') || '')?.[1];
  const tokenHash = token && await sha(token);
  const saya = tokenHash && await db.prepare('SELECT p.* FROM sesi s JOIN pengguna p ON p.id = s.user_id WHERE s.token = ? AND s.kedaluwarsa > ?').bind(tokenHash, kini()).first();

  /* --- tanpa login --- */
  if (rute === 'GET saya') return jawab({ masuk: !!saya, undangan: !!env.KODE_UNDANGAN });
  if (rute === 'POST daftar') {
    const username = namaAkun(isi.username), k = kunci(isi.kunci), nama = V.teks(1, 80)(isi.nama, 'nama');
    await batasi(db, [['d:' + ip, 30, 3600], ['u:' + ip, 15, 900]]);
    if (env.KODE_UNDANGAN && !sama(await sha(String(isi.undangan ?? '').trim()), await sha(env.KODE_UNDANGAN.trim()))) { await catatCoba(db, 'u:' + ip); throw new Galat('Kode undangan salah.', 403); }
    const id = crypto.randomUUID(), garam = acak(16), kode = kodeBaru();
    try {
      await db.batch([db.prepare('INSERT INTO pengguna (id, username, garam, sandi, pemulihan, nama, dibuat) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, username, garam, await sha(garam + k), await sha(rapikan(kode)), nama, kini()),
        db.prepare(`INSERT INTO kategori (user_id, nama, tipe, warna) VALUES ${KATEGORI_AWAL.map(() => '(?, ?, ?, ?)').join(', ')}`).bind(...KATEGORI_AWAL.flatMap(x => [id, ...x]))]);
    } catch (e) { if (/UNIQUE/.test(e.message)) throw new Galat('Username itu sudah dipakai. Coba yang lain.', 409); throw e; }
    await catatCoba(db, 'd:' + ip);
    return jawab({ kode }, 201, await sesiBaru(db, id));
  }
  if (rute === 'POST masuk') {
    const username = namaAkun(isi.username), k = kunci(isi.kunci), kc = [`m:${username}:${ip}`, `mi:${ip}`, `mu:${username}`];
    await batasi(db, [[kc[0], 8, 900], [kc[1], 60, 900], [kc[2], 60, 900]]);
    const u = await db.prepare('SELECT id, garam, sandi FROM pengguna WHERE username = ?').bind(username).first();
    if (!u || !sama(await sha(u.garam + k), u.sandi)) { await catatCoba(db, ...kc); throw new Galat('Username atau kata sandi salah.', 401); }
    return jawab({}, 200, await sesiBaru(db, u.id));
  }
  if (rute === 'POST pulihkan') {
    const username = namaAkun(isi.username), k = kunci(isi.kunci), kode = rapikan(isi.kode), kc = [`p:${username}`, `pi:${ip}`];
    await batasi(db, [[kc[0], 10, 900], [kc[1], 20, 900]]);
    const u = await db.prepare('SELECT id, pemulihan, kode_admin FROM pengguna WHERE username = ?').bind(username).first();
    const admin = rapikan(u?.kode_admin);
    if (!u || !(sama(await sha(kode), u.pemulihan) || (admin.length >= 8 && sama(kode, admin)))) { await catatCoba(db, ...kc); throw new Galat('Username atau kode pemulihan salah.', 401); }
    const garam = acak(16), baru = kodeBaru();
    await db.batch([db.prepare('UPDATE pengguna SET garam = ?, sandi = ?, pemulihan = ?, kode_admin = NULL WHERE id = ?').bind(garam, await sha(garam + k), await sha(rapikan(baru)), u.id),
      db.prepare('DELETE FROM sesi WHERE user_id = ?').bind(u.id)]);
    return jawab({ kode: baru }, 200, await sesiBaru(db, u.id));
  }
  if (rute === 'POST keluar') { if (tokenHash) await db.prepare('DELETE FROM sesi WHERE token = ?').bind(tokenHash).run(); return jawab({}, 200, kue('', 0)); }

  /* --- wajib login; semua kueri dibatasi user_id milik sendiri --- */
  if (!saya) throw new Galat('Sesi berakhir. Silakan masuk lagi.', 401, 'SESI');
  const periksaSandi = async v => {
    const kc = `s:${saya.id}`; await batasi(db, [[kc, 8, 900]]);
    if (!sama(await sha(saya.garam + kunci(v)), saya.sandi)) { await catatCoba(db, kc); throw new Galat('Kata sandi sekarang salah.', 403); }
  };
  if (rute === 'GET data') {
    // Pengguna lama belum punya dompet: buat "Dompet utama" berisi saldo awal lama, lalu masukkan semua catatan ke sana.
    if (!await db.prepare('SELECT 1 FROM dompet WHERE user_id = ? LIMIT 1').bind(saya.id).first()) await db.batch([
      db.prepare(`INSERT INTO dompet (user_id, nama, jenis, saldo_awal) SELECT id, 'Dompet utama', 'tunai', saldo_awal FROM pengguna
        WHERE id = ? AND NOT EXISTS (SELECT 1 FROM dompet WHERE user_id = ?)`).bind(saya.id, saya.id),
      ...ARUS.map(t => db.prepare(`UPDATE ${t} SET dompet_id = (SELECT MIN(id) FROM dompet WHERE user_id = ?) WHERE user_id = ? AND dompet_id IS NULL`).bind(saya.id, saya.id)),
      db.prepare('UPDATE pengguna SET saldo_awal = 0 WHERE id = ?').bind(saya.id)]);
    const nama = Object.keys(TABEL);
    const r = await db.batch([db.prepare(`SELECT ${kolomProfil} FROM pengguna WHERE id = ?`).bind(saya.id),
      ...nama.map(t => db.prepare(`SELECT id, ${Object.keys(TABEL[t].kolom).join(', ')} FROM ${t} WHERE user_id = ? ORDER BY id`).bind(saya.id))]);
    return jawab({ profil: r[0].results[0], ...Object.fromEntries(nama.map((t, i) => [t, r[i + 1].results])) });
  }
  if (rute === 'PATCH profil') {
    const o = saring(PROFIL, isi, true), k = Object.keys(o);
    return jawab(await db.prepare(`UPDATE pengguna SET ${k.map(x => x + ' = ?').join(', ')} WHERE id = ? RETURNING ${kolomProfil}`).bind(...Object.values(o), saya.id).first());
  }
  if (rute === 'POST sandi') {
    await periksaSandi(isi.lama);
    const garam = acak(16);
    await db.batch([db.prepare('UPDATE pengguna SET garam = ?, sandi = ? WHERE id = ?').bind(garam, await sha(garam + kunci(isi.baru)), saya.id),
      db.prepare('DELETE FROM sesi WHERE user_id = ? AND token <> ?').bind(saya.id, tokenHash)]);
    return jawab({});
  }
  if (rute === 'POST kode') { await periksaSandi(isi.lama); const kode = kodeBaru(); await db.prepare('UPDATE pengguna SET pemulihan = ? WHERE id = ?').bind(await sha(rapikan(kode)), saya.id).run(); return jawab({ kode }); }
  if (rute === 'POST hapus-akun') {
    await periksaSandi(isi.lama);
    await db.prepare('DELETE FROM pengguna WHERE id = ?').bind(saya.id).run();
    return jawab({}, 200, kue('', 0));
  }

  const T = Object.hasOwn(TABEL, a) && TABEL[a], id = b === undefined ? null : Number(b);
  if (!T || jalur.length > 2 || (id !== null && !(Number.isSafeInteger(id) && id > 0))) throw new Galat('Tidak ditemukan.', 404);
  const balik = 'id, ' + Object.keys(T.kolom).join(', ');
  if (m === 'POST' && id === null) {
    const o = saring(T.kolom, isi), k = Object.keys(o);
    if (a === 'pindah' && o.dari_id === o.ke_id) throw new Galat('Dompet asal dan tujuan harus berbeda.');
    return jawab(await db.prepare(`INSERT INTO ${a} (user_id, ${k.join(', ')}) VALUES (?${', ?'.repeat(k.length)}) RETURNING ${balik}`).bind(saya.id, ...Object.values(o)).first(), 201);
  }
  if (m === 'PATCH' && id && T.ubah) {
    const o = saring(T.kolom, isi, true);
    if (a === 'kategori') delete o.tipe; // jenis kategori tetap
    const kk = Object.keys(o);
    if (!kk.length) throw new Galat('Tidak ada yang diubah.');
    const r = await db.prepare(`UPDATE ${a} SET ${kk.map(x => x + ' = ?').join(', ')} WHERE id = ? AND user_id = ? RETURNING ${balik}`).bind(...Object.values(o), id, saya.id).first();
    if (!r) throw new Galat('Catatan ini sudah tidak ada. Muat ulang halaman.', 404);
    return jawab(r);
  }
  if (m === 'DELETE' && id) {
    const hapus = db.prepare(`DELETE FROM ${a} WHERE id = ? AND user_id = ?`).bind(id, saya.id), u = saya.id;
    if (a === 'dompet') {
      // Dompet tidak dihapus begitu saja: saldo awal dan semua catatannya digabung ke dompet lain.
      const ke = V.id(isi.pindah, 'dompet tujuan');
      if (ke === id) throw new Galat('Pilih dompet lain sebagai tujuan.');
      const { n } = await db.prepare('SELECT COUNT(*) n FROM dompet WHERE user_id = ? AND id IN (?, ?)').bind(u, id, ke).first();
      if (n < 2) throw new Galat('Dompet ini sudah tidak ada. Muat ulang halaman.', 404);
      await db.batch([
        db.prepare('UPDATE dompet SET saldo_awal = saldo_awal + (SELECT saldo_awal FROM dompet WHERE id = ? AND user_id = ?) WHERE id = ? AND user_id = ?').bind(id, u, ke, u),
        ...ARUS.map(t => db.prepare(`UPDATE ${t} SET dompet_id = ? WHERE dompet_id = ? AND user_id = ?`).bind(ke, id, u)),
        db.prepare('DELETE FROM pindah WHERE user_id = ? AND ((dari_id = ? AND ke_id = ?) OR (dari_id = ? AND ke_id = ?))').bind(u, id, ke, ke, id),
        db.prepare('UPDATE pindah SET dari_id = ? WHERE dari_id = ? AND user_id = ?').bind(ke, id, u),
        db.prepare('UPDATE pindah SET ke_id = ? WHERE ke_id = ? AND user_id = ?').bind(ke, id, u),
        hapus]);
      return jawab({});
    }
    if (a === 'kategori') await db.batch([db.prepare('UPDATE transaksi SET kategori_id = NULL WHERE kategori_id = ? AND user_id = ?').bind(id, saya.id), hapus]);
    else if (a === 'tabungan') await db.batch([db.prepare('UPDATE dompet SET untuk = NULL WHERE untuk = ? AND user_id = ?').bind(id, u), hapus]);
    else await hapus.run();
    return jawab({});
  }
  throw new Galat('Tidak ditemukan.', 404);
}

const PESAN = [[/TABUNGAN_KURANG/, 'Isi tabungan tidak cukup untuk perubahan ini.'], [/DARURAT_KURANG/, 'Isi dana darurat tidak cukup untuk perubahan ini.'],
  [/BAYAR_LEBIH/, 'Total pembayaran melebihi jumlah hutang.'], [/KATEGORI_SALAH/, 'Kategori tidak cocok. Muat ulang halaman.'],
  [/DOMPET_SALAH/, 'Dompet tidak ditemukan. Muat ulang halaman.'],
  [/TUJUAN_SALAH/, 'Tujuan tabungan tidak ditemukan. Muat ulang halaman.'],
  [/UNIQUE/, 'Nama itu sudah dipakai.'], [/FOREIGN KEY/, 'Catatan induknya sudah tidak ada. Muat ulang halaman.']];

export default {
  async fetch(req, env) {
    const jalur = new URL(req.url).pathname;
    if (!jalur.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await api(req, env, jalur.slice(5).split('/').filter(Boolean)); }
    catch (e) {
      if (e instanceof Galat) return jawab({ galat: e.message, kode: e.kode }, e.status);
      const p = PESAN.find(([r]) => r.test(e.message));
      if (p) return jawab({ galat: p[1] }, 409);
      console.error(e);
      return jawab({ galat: 'Server sedang bermasalah. Coba lagi sebentar.' }, 500);
    }
  }
};

'use strict';
/* =====================================================================
   Money+  -  logika aplikasi
   Bagian: 1. bantuan  2. data  3. hitungan  4. tampilan  5. formulir
           6. aksi     7. masuk / daftar     8. mulai
   ===================================================================== */

/* ---------- 1. BANTUAN ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ikon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const ribuan = n => Math.abs(Math.round(n)).toLocaleString('id-ID');
const rp = n => (n < 0 ? '-' : '') + 'Rp' + ribuan(n);
const ringkas = n => {
  const a = Math.abs(n), f = (x, s) => x.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' ' + s;
  return a >= 1e9 ? f(n / 1e9, 'M') : a >= 1e6 ? f(n / 1e6, 'jt') : a >= 1e3 ? f(n / 1e3, 'rb') : String(n);
};
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const dua = n => String(n).padStart(2, '0');
const isoTgl = d => `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`;
const hariIni = () => isoTgl(new Date());
const tgl = s => { const [y, m, d] = s.split('-'); return `${+d} ${BULAN[m - 1].slice(0, 3)} ${y}`; };
const namaBulan = b => `${BULAN[+b.slice(5) - 1]} ${b.slice(0, 4)}`;
const geserBulan = (b, n) => { const d = new Date(+b.slice(0, 4), +b.slice(5) - 1 + n, 1); return isoTgl(d).slice(0, 7); };
const akhirBulan = b => isoTgl(new Date(+b.slice(0, 4), +b.slice(5), 0));
const selisihHari = s => { const [y, m, d] = s.split('-').map(Number), n = new Date(); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5); };
const jumlah = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
const persen = (a, b) => b > 0 ? Math.round(a / b * 100) : 0;
const angkaDari = s => Number(String(s).replace(/\D/g, '')) || 0;
let tToast;
function toast(teks) { $('#toast').textContent = teks; clearTimeout(tToast); tToast = setTimeout(() => { $('#toast').textContent = ''; }, 3800); }

const pesanGalat = e => e?.pesan || (e instanceof TypeError ? 'Tidak bisa terhubung. Periksa koneksi internet lalu coba lagi.' : 'Gagal: ' + (e?.message || e));

/* ---------- 2. DATA ---------- */
const kosongkan = () => ({ profil: null, dompet: [], kategori: [], transaksi: [], tabungan: [], mutasi: [], darurat: [], hutang: [], bayar: [], pindah: [] });
const saringAwal = () => ({ teks: '', tipe: '', kategori: '', dompet: '', semua: false });
const S = {
  user: null, demo: false, data: kosongkan(), bulan: hariIni().slice(0, 7), batas: 100,
  saring: saringAwal(), periode: 'bulan', dompetTerakhir: null
};
// Tabel yang mencatat uang keluar atau masuk sebuah dompet.
const ARUS = ['transaksi', 'mutasi', 'darurat', 'hutang', 'bayar'];

// Memanggil server (_worker.js). Galat dari server sudah berbahasa Indonesia.
async function api(cara, jalur, isi) {
  const r = await fetch('/api/' + jalur, { method: cara, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: cara === 'GET' ? undefined : JSON.stringify(isi ?? {}) });
  const d = /json/.test(r.headers.get('content-type') || '') ? await r.json() : { galat: 'Server Money+ tidak aktif di alamat ini.', kode: 'TANPA_SERVER' };
  if (r.ok && !d.kode?.startsWith?.('TANPA')) return d;
  if (d.kode === 'SESI' && S.user) setTimeout(() => selesai('Sesi berakhir. Silakan masuk lagi.'));
  throw { pesan: d.galat || 'Server sedang bermasalah. Coba lagi sebentar.', kode: d.kode };
}
// Kata sandi diolah di browser, jadi aslinya tidak pernah dikirim ke server.
async function olahSandi(username, sandi) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(sandi.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode('moneyplus|' + username.trim().toLowerCase()), iterations: 600000 }, k, 256);
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const dbAwan = {
  muat: () => api('GET', 'data'),
  tambah: (k, baris) => api('POST', k, baris),
  ubah: (k, id, baris) => api('PATCH', `${k}/${id}`, baris),
  hapus: (k, id) => api('DELETE', `${k}/${id}`),
  profil: baris => api('PATCH', 'profil', baris)
};
let noDemo = 1000;
const dbDemo = {
  muat: async () => dataContoh(),
  tambah: async (k, b) => ({ ...b, id: ++noDemo }),
  ubah: async (k, id, b) => ({ ...S.data[k].find(x => x.id === id), ...b }),
  hapus: async () => {},
  profil: async b => ({ ...S.data.profil, ...b })
};
const db = () => S.demo ? dbDemo : dbAwan;

// Simpan ke database lalu cerminkan ke memori.
async function simpan(k, id, baris) {
  if (id) {
    const b = await db().ubah(k, id, baris);
    S.data[k] = S.data[k].map(x => x.id === id ? b : x);
  } else S.data[k].push(await db().tambah(k, baris));
}
async function buang(k, id) {
  await db().hapus(k, id);
  S.data[k] = S.data[k].filter(x => x.id !== id);
  if (k === 'tabungan') S.data.dompet.forEach(d => { if (d.untuk === id) d.untuk = null; });
  if (k === 'tabungan') S.data.mutasi = S.data.mutasi.filter(x => x.tabungan_id !== id);
  if (k === 'hutang') S.data.bayar = S.data.bayar.filter(x => x.hutang_id !== id);
  if (k === 'kategori') S.data.transaksi.forEach(x => { if (x.kategori_id === id) x.kategori_id = null; });
}
// Menghapus dompet: saldo awal dan semua catatannya digabung ke dompet `ke` (sama seperti di server).
async function hapusDompet(id, ke) {
  if (!S.demo) await api('DELETE', `dompet/${id}`, { pindah: ke });
  const D = S.data, x = dompet(id);
  D.dompet = D.dompet.map(d => d.id === ke ? { ...d, saldo_awal: d.saldo_awal + x.saldo_awal } : d).filter(d => d.id !== id);
  ARUS.forEach(k => D[k].forEach(r => { if (r.dompet_id === id) r.dompet_id = ke; }));
  D.pindah = D.pindah.filter(p => !((p.dari_id === id && p.ke_id === ke) || (p.dari_id === ke && p.ke_id === id)))
    .map(p => ({ ...p, dari_id: p.dari_id === id ? ke : p.dari_id, ke_id: p.ke_id === id ? ke : p.ke_id }));
  if (S.saring.dompet == id) S.saring.dompet = '';
  if (S.dompetTerakhir === id) S.dompetTerakhir = null;
}

function dataContoh() {
  const d = kosongkan(), kini = hariIni(), b0 = kini.slice(0, 7);
  d.profil = { username: 'tamu', nama: 'Tamu', saldo_awal: 0, anggaran_tabungan: 1200000, darurat_bulan: 3, darurat_biaya: 0, darurat_rencana: 500000 };
  // Dompet: 1 tunai, 2 bank, 3 dompet digital, 4 investasi untuk dana darurat.
  d.dompet = [{ id: 1, nama: 'Tunai', jenis: 'tunai', saldo_awal: 300000 }, { id: 2, nama: 'Bank BCA', jenis: 'bank', saldo_awal: 1200000 }, { id: 3, nama: 'GoPay', jenis: 'ewallet', saldo_awal: 0 },
    { id: 4, nama: 'Reksa dana', jenis: 'investasi', saldo_awal: 2500000, untuk: 0 }];
  const kat = [['Gaji', 'masuk', '#1f8a5f'], ['Usaha', 'masuk', '#5b7fd6'], ['Makanan', 'keluar', '#1f8a5f', 1500000], ['Transportasi', 'keluar', '#f2a58a', 600000],
    ['Belanja', 'keluar', '#f2c14e', 700000], ['Tagihan', 'keluar', '#5b7fd6', 900000], ['Pendidikan', 'keluar', '#7a5bb5'], ['Hiburan', 'keluar', '#4fb8c4', 300000]];
  d.kategori = kat.map(([nama, tipe, warna, anggaran = null], i) => ({ id: i + 1, nama, tipe, warna, anggaran }));
  let id = 0;
  const catat = (b, h, tipe, kategori_id, nominal, catatan, dompet_id) => {
    const tanggal = `${b}-${dua(h)}`;
    if (tanggal <= kini) d.transaksi.push({ id: ++id, tipe, kategori_id, dompet_id, nominal, tanggal, catatan });
  };
  for (let i = -5; i <= 0; i++) {
    const b = geserBulan(b0, i), v = (i + 6) * 37 % 11;
    catat(b, 1, 'masuk', 1, 4500000, 'Gaji bulanan', 2);
    catat(b, 12, 'masuk', 2, 450000 + v * 60000, 'Jualan online', 3);
    [2, 7, 13, 19, 24].forEach((h, j) => catat(b, h, 'keluar', 3, 185000 + (v + j) % 5 * 32000, ['Belanja dapur', 'Makan siang seminggu', 'Belanja dapur', 'Makan bareng teman', 'Belanja dapur'][j], j === 3 ? 3 : 1));
    [3, 16].forEach(h => catat(b, h, 'keluar', 4, 150000 + v * 9000, 'Bensin', 1));
    catat(b, 5, 'keluar', 6, 385000, 'Listrik dan internet', 2);
    catat(b, 10, 'keluar', 5, 210000 + v * 43000, 'Kebutuhan rumah', 2);
    catat(b, 14, 'keluar', 7, 250000, 'Buku dan fotokopi', 1);
    catat(b, 21, 'keluar', 8, 90000 + v * 14000, 'Nonton', 3);
    [2, 15].forEach(h => { const tanggal = `${b}-${dua(h)}`; if (tanggal <= kini) d.pindah.push({ id: ++id, dari_id: 2, ke_id: 1, nominal: 900000, tanggal, catatan: 'Tarik tunai ATM' }); });
  }
  d.tabungan = [
    { id: 1, nama: 'Laptop baru', jenis: 'gadget', target: 8000000, tenggat: akhirBulan(geserBulan(b0, 8)), setoran: 700000 },
    { id: 2, nama: 'Liburan ke Jogja', jenis: 'liburan', target: 2500000, tenggat: akhirBulan(geserBulan(b0, 3)), setoran: 300000 }];
  for (let i = -5; i <= 0; i++) {
    const tanggal = `${geserBulan(b0, i)}-02`; if (tanggal > kini) continue;
    d.mutasi.push({ id: ++id, tabungan_id: 1, dompet_id: 2, tipe: 'setor', nominal: i ? 550000 : 400000, tanggal, catatan: '' });
    if (i > -4) d.mutasi.push({ id: ++id, tabungan_id: 2, dompet_id: 2, tipe: 'setor', nominal: 300000, tanggal, catatan: '' });
    d.darurat.push({ id: ++id, dompet_id: 2, tipe: 'setor', nominal: 500000, tanggal, catatan: '' });
  }
  const lusa = new Date(); lusa.setDate(lusa.getDate() + 5);
  d.hutang = [
    { id: 1, arah: 'hutang', pihak: 'Koperasi', dompet_id: 2, nominal: 2000000, tanggal: `${geserBulan(b0, -3)}-10`, jatuh_tempo: isoTgl(lusa), ke_saldo: true, catatan: 'Servis motor' },
    { id: 2, arah: 'piutang', pihak: 'Raka', dompet_id: 1, nominal: 300000, tanggal: `${geserBulan(b0, -1)}-18`, jatuh_tempo: null, ke_saldo: true, catatan: '' }];
  d.bayar = [-2, -1].map((i, j) => ({ id: ++id, hutang_id: 1, dompet_id: 2, nominal: 500000, tanggal: `${geserBulan(b0, i)}-10`, catatan: `Cicilan ${j + 1}` }));
  return d;
}

/* ---------- 3. HITUNGAN ---------- */
const kategori = id => S.data.kategori.find(k => k.id === id);
const txBulan = b => S.data.transaksi.filter(t => t.tanggal.startsWith(b));
const total = (arr, tipe) => jumlah(arr.filter(t => t.tipe === tipe), t => t.nominal);
// Isi tujuan = setoran yang dicatat di Money+ (pot) + saldo dompet yang ditandai untuk tujuan itu.
// Hanya pot yang bisa ditarik; uang di dompet dikeluarkan lewat dompetnya.
const dompetUntuk = u => S.data.dompet.filter(d => d.untuk != null && (u === null ? d.untuk > 0 : d.untuk === u));
const diDompet = (u, sampai) => jumlah(dompetUntuk(u), d => saldo(sampai, d.id));
const isiTabungan = (id, sampai) => potTabungan(id, sampai) + diDompet(id ?? null, sampai);
const isiDarurat = sampai => potDarurat(sampai) + diDompet(0, sampai);
const potTabungan = (id, sampai = '9999') => jumlah(S.data.mutasi.filter(m => (id == null || m.tabungan_id === id) && m.tanggal <= sampai), m => m.tipe === 'setor' ? m.nominal : -m.nominal);
const potDarurat = (sampai = '9999') => jumlah(S.data.darurat.filter(m => m.tanggal <= sampai), m => m.tipe === 'setor' ? m.nominal : -m.nominal);
const bulanIni = () => hariIni().slice(0, 7);
// Catatan dengan ke_saldo mati (misalnya tabungan yang sudah terkumpul sebelum memakai Money+) tidak menyentuh dompet mana pun.
const keSaldo = x => x.ke_saldo === undefined || !!x.ke_saldo;
// Perpindahan uang antartujuan dalam satu periode: setor, tarik, dan pindah saldo ke atau dari dompet yang ditandai.
function arusTujuan(b) {
  const u = id => dompet(id)?.untuk ?? null, pot = (m, t) => m.tipe === 'setor' ? [u(m.dompet_id), t, m.nominal] : [t, u(m.dompet_id), m.nominal], cocok = m => m.tanggal.startsWith(b) && keSaldo(m);
  return [...S.data.mutasi.filter(cocok).map(m => pot(m, m.tabungan_id)), ...S.data.darurat.filter(cocok).map(m => pot(m, 0)),
    ...S.data.pindah.filter(cocok).map(p => [u(p.dari_id), u(p.ke_id), p.nominal])].filter(([dari, ke]) => dari !== ke);
}
// Setoran bersih periode tertentu untuk satu tujuan (atau dana darurat bila id kosong).
const setorBulan = (b, id = 0) => jumlah(arusTujuan(b), ([dari, ke, n]) => ke === id ? n : dari === id ? -n : 0);
const setorDarurat = b => jumlah(arusTujuan(b), ([, ke, n]) => ke === 0 ? n : 0);
// Biaya hidup sebulan: diisi sendiri, atau rata-rata pengeluaran 3 bulan terakhir.
function biayaHidup() {
  if (S.data.profil.darurat_biaya) return S.data.profil.darurat_biaya;
  const n = [-3, -2, -1].map(i => total(txBulan(geserBulan(bulanIni(), i)), 'keluar')).filter(Boolean);
  return n.length ? Math.round(jumlah(n, x => x) / n.length) : total(txBulan(bulanIni()), 'keluar');
}
// Jatah per bulan supaya sisa target habis dalam m bulan (termasuk bulan ini yang sudah terisi `sudah`).
function perluPerBulan(sisa, sudah, m) { const x = Math.ceil((sisa + sudah) / m); return sudah > x && m > 1 ? Math.ceil(sisa / (m - 1)) : x; }
// Rencana sebuah tujuan: sisa target, jatah bulan ini, dan perkiraan selesai.
function rencana(t) {
  const n = isiTabungan(t.id), sisa = t.target ? Math.max(0, t.target - n) : null, sudah = Math.max(0, setorBulan(bulanIni(), t.id));
  let jatah = Math.max(0, (t.setoran || 0) - sudah); if (sisa !== null) jatah = Math.min(jatah, sisa);
  const r = { n, sisa, sudah, jatah, p: t.target ? Math.floor(n / t.target * 100) : null, selesai: null, telat: 0, perlu: 0 };
  if (sisa && t.setoran) r.selesai = geserBulan(bulanIni(), Math.ceil((sisa - jatah) / t.setoran));
  if (sisa && t.tenggat) {
    const beda = (x, y) => (+x.slice(0, 4) - +y.slice(0, 4)) * 12 + +x.slice(5, 7) - +y.slice(5, 7), sampai = beda(t.tenggat, bulanIni());
    if (sampai >= 0) { r.bulan = sampai + 1; r.perlu = perluPerBulan(sisa, sudah, r.bulan); }
    if (r.selesai) r.telat = beda(r.selesai, t.tenggat);
  }
  return r;
}
const terbayar = id => jumlah(S.data.bayar.filter(b => b.hutang_id === id), b => b.nominal);
const sisaHutang = h => h.nominal - terbayar(h.id);
// Saldo = uang yang bebas dipakai: saldo awal + masuk - keluar - tabungan - dana darurat,
// ditambah pinjaman yang diterima, dikurangi cicilan (piutang sebaliknya).
// Tanpa `did`: total semua dompet yang ikut dihitung. Dengan `did`: saldo satu dompet.
// Pindah saldo hanya mengubah total kalau salah satu dompetnya tidak ikut dihitung.
function saldo(sampai = '9999', did) {
  const D = S.data, semua = did === undefined, luar = new Set(D.dompet.filter(d => !dihitung(d)).map(d => d.id));
  const ikut = id => semua ? !luar.has(id) : id === did, tepat = x => x.tanggal <= sampai && keSaldo(x) && ikut(x.dompet_id);
  const arah = new Map(D.hutang.map(h => [h.id, h.arah])), gerak = m => m.tipe === 'setor' ? m.nominal : -m.nominal;
  return (semua ? D.profil.saldo_awal : 0) + jumlah(D.dompet.filter(d => ikut(d.id)), d => d.saldo_awal)
    + jumlah(D.transaksi.filter(tepat), t => t.tipe === 'masuk' ? t.nominal : -t.nominal)
    - jumlah(D.mutasi.filter(tepat), gerak) - jumlah(D.darurat.filter(tepat), gerak)
    + jumlah(D.hutang.filter(tepat), h => h.arah === 'hutang' ? h.nominal : -h.nominal)
    + jumlah(D.bayar.filter(tepat), b => arah.get(b.hutang_id) === 'hutang' ? -b.nominal : b.nominal)
    + jumlah(D.pindah.filter(p => p.tanggal <= sampai), p => (ikut(p.ke_id) ? p.nominal : 0) - (ikut(p.dari_id) ? p.nominal : 0));
}
// Aset = semua yang kamu miliki: semua dompet (termasuk yang di luar total saldo), tabungan, dana darurat, dan piutang yang belum kembali.
function aset(sampai = '9999') {
  const D = S.data, sisa = arah => {
    const h = D.hutang.filter(x => x.arah === arah && x.tanggal <= sampai), id = new Set(h.map(x => x.id));
    return jumlah(h, x => x.nominal) - jumlah(D.bayar.filter(b => id.has(b.hutang_id) && b.tanggal <= sampai), b => b.nominal);
  };
  const r = { dompet: saldo(sampai) + jumlah(dompetLuar().filter(d => d.untuk == null), d => saldo(sampai, d.id)), tabungan: isiTabungan(null, sampai), darurat: isiDarurat(sampai), piutang: sisa('piutang'), hutang: sisa('hutang') };
  r.total = r.dompet + r.tabungan + r.darurat + r.piutang;
  return r;
}
const dompet = id => S.data.dompet.find(d => d.id === id);
const ditandai = d => d.dihitung === undefined || !!d.dihitung; // centang "Hitung di total saldo"
const dihitung = d => d.untuk == null && ditandai(d); // dompet yang sudah punya tujuan tidak bebas dipakai
const namaUntuk = d => d.untuk == null ? 'Bebas dipakai' : d.untuk === 0 ? 'Dana darurat' : S.data.tabungan.find(t => t.id === d.untuk)?.nama || 'Tabungan';
const dompetLuar = () => S.data.dompet.filter(d => !dihitung(d));
const namaDompet = id => dompet(id)?.nama || 'Tanpa dompet';
const banyakDompet = () => S.data.dompet.length > 1;
function perKategori(tx, tipe) {
  const m = new Map();
  tx.filter(t => t.tipe === tipe).forEach(t => m.set(t.kategori_id, (m.get(t.kategori_id) || 0) + t.nominal));
  return [...m].map(([id, n]) => { const k = kategori(id); return { id: k?.id, nama: k?.nama || 'Tanpa kategori', warna: k?.warna || '#9aa8a0', n }; }).sort((a, b) => b.n - a.n);
}
const urutBaru = arr => [...arr].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.id - a.id);

/* ---------- 4. TAMPILAN ---------- */
const MENU = [['dashboard', 'Dashboard', 'home'], ['dompet', 'Dompet', 'wallet'], ['transaksi', 'Transaksi', 'tx'], ['anggaran', 'Anggaran', 'budget'], ['tabungan', 'Tabungan', 'save'], ['darurat', 'Dana Darurat', 'shield'], ['hutang', 'Hutang', 'debt'], ['piutang', 'Piutang', 'lend'], ['laporan', 'Laporan', 'report'], ['pengaturan', 'Pengaturan', 'set']];
const UTAMA_HP = ['dashboard', 'transaksi', 'tabungan', 'hutang'], menuHp = utama => MENU.filter(m => UTAMA_HP.includes(m[0]) === utama);
const JENIS = { pendidikan: ['Pendidikan', 'school'], gadget: ['Gadget', 'phone'], kendaraan: ['Kendaraan', 'car'], rumah: ['Rumah', 'house'], liburan: ['Liburan', 'trip'], menikah: ['Menikah', 'heart'], ibadah: ['Ibadah', 'pray'], usaha: ['Modal usaha', 'shop'], lainnya: ['Lainnya', 'goal'] };
const jenis = t => JENIS[t.jenis] || JENIS.lainnya;
const JENIS_DOMPET = { tunai: ['Uang tunai', 'cash'], bank: ['Rekening bank', 'bank'], ewallet: ['Dompet digital', 'hp'], investasi: ['Investasi', 'trend'], lainnya: ['Lainnya', 'wallet'] };
const jenisDompet = d => JENIS_DOMPET[d?.jenis] || JENIS_DOMPET.lainnya;
const halaman = () => { const h = location.hash.slice(1); return MENU.some(m => m[0] === h) ? h : 'dashboard'; };

const GAMBAR = `<svg viewBox="0 0 240 150" aria-hidden="true">
  <ellipse cx="120" cy="130" rx="74" ry="14" fill="#1a7a53"/><ellipse cx="120" cy="124" rx="74" ry="14" fill="#8fd3ae"/>
  ${[[112, 114], [124, 101], [116, 88]].map(([x, y]) => `<path d="M${x - 36} ${y - 6}v9c0 5 16 9 36 9s36-4 36-9v-9z" fill="#d99a1c"/><ellipse cx="${x}" cy="${y - 6}" rx="36" ry="9" fill="#f7d06a"/><ellipse cx="${x}" cy="${y - 6}" rx="25" ry="5.500" fill="#f2c14e"/>`).join('')}
  <path d="M116 82C118 62 117 52 120 38" stroke="#1a7a53" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M119 44C121 22 138 10 164 8c0 26-17 38-45 36z" fill="#3fa877"/><path d="M119 44C130 32 142 22 164 8" stroke="#1a7a53" stroke-width="2" fill="none"/>
  <path d="M117 58C114 42 100 34 80 34c2 19 16 27 37 24z" fill="#1f8a5f"/>
  <path d="M190 40v18M181 49h18M52 62v14M45 69h14M206 84v10M201 89h10" stroke="#f2a58a" stroke-width="4.500" stroke-linecap="round"/></svg>`;

const pilihBulan = () => `<div class="bulan"><button class="ikon" data-act="bulan" data-n="-1" aria-label="Bulan sebelumnya">${ikon('left')}</button><b aria-live="polite">${namaBulan(S.bulan)}</b><button class="ikon" data-act="bulan" data-n="1" aria-label="Bulan berikutnya">${ikon('right')}</button></div>`;
const progres = (p, kelas = '') => `<div class="progres ${kelas}" role="progressbar" aria-valuenow="${Math.min(p, 100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.max(0, Math.min(p, 100))}%"></i></div>`;
const kepalaPanel = (mata, judul, kanan = '') => `<header><div><div class="mata">${mata}</div><h2>${judul}</h2></div>${kanan}</header>`;
const ke = (h, t) => `<a class="tautan" href="#${h}">${t}</a>`;
const btn = (act, teks, extra = '', kelas = '', ik = 'plus') => `<button class="btn ${kelas}" data-act="${act}" ${extra}>${ik ? ikon(ik) : ''}${teks}</button>`;
const namaPengguna = () => S.data.profil?.nama || S.data.profil?.username || 'Pengguna';

function kerangka() {
  const p = halaman(), nm = namaPengguna();
  const cur = k => k === p ? 'aria-current="page"' : '';
  $('#app').innerHTML = `
  <header class="kepala"><a class="merek" href="#dashboard"><svg><use href="#i-logo"/></svg>Money+</a>
    <a class="akun" href="#pengaturan" title="Pengaturan akun"><span>${esc(nm)}</span><span class="inisial" aria-hidden="true">${esc([...nm][0]?.toUpperCase())}</span></a></header>
  ${S.demo ? `<div class="demo">Kamu melihat data contoh. Perubahan di sini hilang saat halaman ditutup.</div>` : ''}
  <div class="badan"><nav class="sisi" aria-label="Menu utama">${MENU.map(([k, t, i]) => `<a href="#${k}" ${cur(k)}>${ikon(i)}${t}</a>`).join('')}
    <button class="bawah" data-act="keluar">${ikon('out')}${S.demo ? 'Keluar dari contoh' : 'Keluar'}</button></nav>
  <main id="isi" tabindex="-1">${HALAMAN[p]()}</main></div>
  <nav class="bawah-hp" aria-label="Menu utama">${menuHp(true).map(([k, t, i]) => `<a href="#${k}" ${cur(k)}>${ikon(i)}${t}</a>`).join('')}
    <button data-act="menu" ${!UTAMA_HP.includes(p) ? 'aria-current="page"' : ''}>${ikon('more')}Lainnya</button></nav>`;
  document.title = `${MENU.find(m => m[0] === p)[1]} | Money+`;
}

function grafikBatang() {
  const data = [-5, -4, -3, -2, -1, 0].map(i => { const b = geserBulan(S.bulan, i), t = txBulan(b); return { b, m: total(t, 'masuk'), k: total(t, 'keluar') }; });
  const maks = Math.max(...data.flatMap(d => [d.m, d.k]));
  if (!maks) return `<div class="kosong">Belum ada pemasukan atau pengeluaran dalam 6 bulan terakhir.${btn('tx-baru', 'Catat transaksi pertama', 'data-tipe="masuk"')}</div>`;
  const p10 = 10 ** Math.floor(Math.log10(maks / 4)), langkah = [1, 2, 2.5, 5, 10].map(x => x * p10).find(x => x * 4 >= maks), atas = langkah * 4;
  return `<div class="batang">${[1, 2, 3, 4].map(i => `<div class="g" style="bottom:${i * 25}%"><span>${ringkas(langkah * i)}</span></div>`).join('')}
    ${data.map((d, i) => `<div class="k ${i < 1 ? 'awal' : i > 4 ? 'akhir' : ''}" tabindex="0" role="img" aria-label="${namaBulan(d.b)}: pemasukan ${rp(d.m)}, pengeluaran ${rp(d.k)}"><i class="b-masuk" style="height:${d.m / atas * 100}%"></i><i class="b-keluar" style="height:${d.k / atas * 100}%"></i><div class="tip"><b>${namaBulan(d.b)}</b><br>Masuk ${rp(d.m)}<br>Keluar ${rp(d.k)}</div></div>`).join('')}</div>
    <div class="sumbu" aria-hidden="true">${data.map((d, i) => `<span class="${i === 5 ? 'kini' : ''}">${BULAN[+d.b.slice(5) - 1].slice(0, 3)}</span>`).join('')}</div>
    <div class="legenda"><span><i class="titik b-masuk"></i>Pemasukan</span><span><i class="titik b-keluar"></i>Pengeluaran</span></div>`;
}
function donat(tx) {
  const r = perKategori(tx, 'keluar'), tot = jumlah(r, x => x.n);
  if (!tot) return `<div class="kosong">Belum ada pengeluaran bulan ini.${btn('tx-baru', 'Catat pengeluaran', 'data-tipe="keluar"')}</div>`;
  const K = 2 * Math.PI * 40; let geser = 0;
  const busur = r.map(x => { const p = x.n / tot * K, s = `<circle cx="50" cy="50" r="40" fill="none" stroke="${esc(x.warna)}" stroke-width="16" stroke-dasharray="${r.length > 1 ? Math.max(p - .8, .3) : p} ${K}" stroke-dashoffset="${-geser}"/>`; geser += p; return s; }).join('');
  return `<div class="donat"><figure><svg viewBox="0 0 100 100" aria-hidden="true">${busur}</svg><figcaption>Rp${ringkas(tot)}<small>terpakai</small></figcaption></figure>
    <ul class="rincian">${r.slice(0, 5).map(x => `<li>${x.id ? `<input type="color" value="${esc(x.warna)}" data-ubah="warna" data-id="${x.id}" aria-label="Warna ${esc(x.nama)}" title="Ganti warna">` : `<i class="titik" style="background:${x.warna};margin:0 8px"></i>`}<span class="nm">${esc(x.nama)}</span><span class="angka">${rp(x.n)}</span></li>`).join('')}
    ${r.length > 5 ? `<li class="redup"><span class="nm">${r.length - 5} kategori lain</span><span class="angka">${rp(jumlah(r.slice(5), x => x.n))}</span></li>` : ''}</ul></div>`;
}
function tabelTx(arr) {
  return `<table class="tx"><thead><tr><th>Tanggal</th><th>Kategori</th><th>Catatan</th><th class="kn">Jumlah</th><th><span class="redup"></span></th></tr></thead><tbody>${arr.map(t => {
    const k = kategori(t.kategori_id), nm = k?.nama || 'Tanpa kategori';
    return `<tr><td class="tg angka">${tgl(t.tanggal)}${banyakDompet() ? `<span class="dp">${esc(namaDompet(t.dompet_id))}</span>` : ''}</td><td class="kt"><span class="kat"><i class="titik" style="background:${esc(k?.warna || '#9aa8a0')}"></i>${esc(nm)}</span></td><td class="ct ctt">${esc(t.catatan)}</td><td class="kn angka ${t.tipe === 'masuk' ? 'plus' : ''}"><b>${t.tipe === 'masuk' ? '+' : '-'}${rp(t.nominal)}</b></td>
    <td class="tombol"><button class="ikon" data-act="tx-ubah" data-id="${t.id}" aria-label="Ubah ${esc(nm)} ${rp(t.nominal)}">${ikon('edit')}</button><button class="ikon" data-act="hapus" data-k="transaksi" data-id="${t.id}" aria-label="Hapus ${esc(nm)} ${rp(t.nominal)}">${ikon('del')}</button></td></tr>`;
  }).join('')}</tbody></table>`;
}
function panelAset(a, per) {
  const baris = [[S.data.dompet.some(d => d.untuk != null) ? 'Dompet lainnya' : 'Semua dompet', a.dompet], ['Tabungan', a.tabungan], ['Dana darurat', a.darurat], ['Piutang', a.piutang]].filter(([, n], i) => !i || n);
  return `<div class="aset"><div><span>Total aset</span><strong class="${a.total < 0 ? 'minus' : ''}">${rp(a.total)}</strong><span class="redup kecil">${per}${a.hutang ? `. Setelah dikurangi hutang ${rp(a.hutang)}, bersihnya ${rp(a.total - a.hutang)}.` : ''}</span></div>
    <dl class="rinci">${baris.map(([t, n]) => `<dt>${t}</dt><dd>${rp(n)}</dd>`).join('')}</dl></div>`;
}
// Dompet yang ditandai untuk sebuah tujuan, beserta isinya.
const rinciDompet = u => dompetUntuk(u).map(d => `<dt>Di ${esc(d.nama)}</dt><dd>${rp(saldo(undefined, d.id))}</dd>`).join('');
// Tombol tarik: dari pot kalau ada isinya, kalau tidak dari dompet yang ditandai.
function tombolTarik(u, teks, act, extra) {
  const pot = u ? potTabungan(u) : potDarurat(), d = dompetUntuk(u)[0];
  return pot <= 0 && d && banyakDompet() ? btn('pindah', teks, `data-dari="${d.id}"`, '', 'down') : btn(act, teks, `${extra} data-tipe="tarik" ${pot > 0 ? '' : 'disabled'}`, '', 'down');
}
function tempo(h) {
  if (!h.jatuh_tempo) return '';
  const n = selisihHari(h.jatuh_tempo);
  return n < 0 ? `<span class="lencana telat">Terlambat ${-n} hari</span>` : n <= 7 ? `<span class="lencana dekat">${n ? `Jatuh tempo ${n} hari lagi` : 'Jatuh tempo hari ini'}</span>` : `<span class="lencana">Jatuh tempo ${tgl(h.jatuh_tempo)}</span>`;
}
const urutTempo = arr => [...arr].sort((a, b) => (a.jatuh_tempo || '9999').localeCompare(b.jatuh_tempo || '9999'));
const lamaBulan = x => x < 1 ? 'kurang dari 1 bulan' : `${x.toLocaleString('id-ID', { maximumFractionDigits: 1 })} bulan`;
const kelasAnggaran = p => p > 100 ? 'lewat' : p >= 80 ? 'hampir' : '';

const HALAMAN = {
  dashboard() {
    const D = S.data, tx = txBulan(S.bulan), akhir = akhirBulan(S.bulan), kini = S.bulan === hariIni().slice(0, 7);
    const m = total(tx, 'masuk'), k = total(tx, 'keluar'), s = saldo(akhir), per = kini ? 'saat ini' : `akhir ${namaBulan(S.bulan)}`;
    const kb = D.kategori.filter(x => x.tipe === 'keluar' && x.anggaran), batas = jumlah(kb, x => x.anggaran);
    const pakaiK = x => jumlah(tx.filter(t => t.kategori_id === x.id), t => t.nominal), pakai = jumlah(kb, pakaiK), pB = persen(pakai, batas);
    const hut = urutTempo(D.hutang.filter(h => h.arah === 'hutang' && sisaHutang(h) > 0)), piu = urutTempo(D.hutang.filter(h => h.arah === 'piutang' && sisaHutang(h) > 0));
    const kpi = (ik, kls, t, n, kecil) => `<div class="panel"><span class="tanda ${kls}">${ikon(ik)}</span><div><span>${t}</span><strong class="${n < 0 ? 'minus' : ''}">${rp(n)}</strong><small>${kecil}</small></div></div>`;
    return `
    <section class="panel sambut"><div><h1>Selamat datang di <em>catatan keuanganmu.</em></h1><p>Atur uangmu, satu langkah kecil setiap kali.</p></div>${GAMBAR}</section>
    <div class="bilah">${pilihBulan()}<div class="cepat"><span class="mata">Tambah cepat</span>${btn('tx-baru', 'Pemasukan', 'data-tipe="masuk"')}${btn('tx-baru', 'Pengeluaran', 'data-tipe="keluar"')}${banyakDompet() ? btn('pindah', 'Pindah saldo') : ''}${btn('setor-cepat', 'Tabungan')}${btn('darurat', 'Dana darurat', 'data-tipe="setor"')}${btn('hutang-baru', 'Hutang', 'data-arah="hutang"')}${btn('hutang-baru', 'Piutang', 'data-arah="piutang"')}</div></div>
    <section class="kpi" aria-label="Ringkasan">${kpi('up', 't-masuk', 'Pemasukan', m, namaBulan(S.bulan))}${kpi('down', 't-keluar', 'Pengeluaran', k, namaBulan(S.bulan))}${kpi('save', 't-tabung', 'Tabungan', isiTabungan(null, akhir), per)}${kpi('wallet', 't-saldo', 'Total saldo', s, per + (dompetLuar().length ? `, di luar ${dompetLuar().length} dompet` : ''))}</section>
    <section class="panel">${kepalaPanel('Uangmu ada di mana', 'Dompet', ke('dompet', 'Atur'))}<div class="dompet-mini">${D.dompet.map(d => { const n = saldo(akhir, d.id); return `<a class="dm" href="#dompet"><span class="tanda-k">${ikon(jenisDompet(d)[1])}</span><span><span class="redup kecil">${esc(d.nama)}</span><b class="angka ${n < 0 ? 'minus' : ''}">${rp(n)}</b>${dihitung(d) ? '' : `<span class="redup kecil">${d.untuk == null ? 'Di luar total' : esc(namaUntuk(d))}</span>`}</span></a>`; }).join('')}${D.dompet.length ? '' : `<div class="kosong">Belum ada dompet.${btn('dompet-baru', 'Buat dompet')}</div>`}</div>${panelAset(aset(akhir), per)}</section>
    <div class="grid2"><section class="panel">${kepalaPanel('Sekilas', 'Pemasukan dan pengeluaran')}${grafikBatang()}</section>
      <section class="panel">${kepalaPanel('Ke mana perginya', 'Roda pengeluaran', ke('laporan', 'Lihat semua'))}${donat(tx)}</section></div>
    <div class="grid3">
      <section class="panel">${kepalaPanel('Rencana bulanan', 'Anggaran', ke('anggaran', 'Atur'))}${batas ? `<div class="butir"><div class="baris"><span class="besar">${rp(pakai)}</span><b>${pB}%</b></div>${progres(pB, kelasAnggaran(pB))}<span class="kecil redup">${pakai > batas ? `Lewat ${rp(pakai - batas)} dari batas ${rp(batas)}` : `Sisa ${rp(batas - pakai)} dari ${rp(batas)}`}</span></div>
        ${kb.map(x => ({ x, p: persen(pakaiK(x), x.anggaran) })).sort((a, b) => b.p - a.p).slice(0, 2).map(({ x, p }) => `<div class="butir"><div class="baris"><span>${esc(x.nama)}</span><span class="${p > 100 ? 'minus' : 'redup'}">${p}%</span></div>${progres(p, kelasAnggaran(p))}</div>`).join('')}` : `<div class="kosong">Belum ada batas pengeluaran.${ke('anggaran', 'Buat anggaran')}</div>`}</section>
      <section class="panel">${kepalaPanel('Target berikutnya', 'Tujuan tabungan', ke('tabungan', 'Lihat semua'))}${D.tabungan.length ? D.tabungan.slice(0, 3).map(t => { const r = rencana(t); return `<div class="butir"><div class="baris"><b class="kat">${ikon(jenis(t)[1])}${esc(t.nama)}</b>${t.target ? `<b>${r.p}%</b>` : ''}</div>${t.target ? progres(r.p) : ''}<span class="kecil redup">${rp(r.n)}${t.target ? ` dari ${rp(t.target)}` : ''}</span></div>`; }).join('') : `<div class="kosong">Belum ada tujuan tabungan.${btn('tabungan-baru', 'Buat tujuan')}</div>`}</section>
      <section class="panel">${kepalaPanel('Jaga-jaga', 'Dana darurat', ke('darurat', 'Lihat'))}${(() => { const n = isiDarurat(), b = biayaHidup(), t = b * D.profil.darurat_bulan, p = t ? Math.floor(n / t * 100) : 0; return `<div class="butir"><div class="baris"><span class="besar">${rp(n)}</span>${t ? `<b>${p}%</b>` : ''}</div>${t ? progres(p) : ''}<span class="kecil redup">${t ? `dari ${rp(t)}, untuk ${D.profil.darurat_bulan} bulan` : 'Catat pengeluaran dulu supaya targetnya bisa dihitung.'}</span></div>${b && n ? `<div class="butir"><span>Cukup untuk <b>${lamaBulan(n / b)}</b> biaya hidup.</span></div>` : ''}`; })()}</section>
    </div>
    <div class="grid2">${[['hutang', 'Yang harus dibayar', 'Hutang', hut, 'Tidak ada hutang berjalan.'], ['piutang', 'Yang harus ditagih', 'Piutang', piu, 'Tidak ada piutang berjalan.']].map(([k, mata, j, arr, kosong]) => `<section class="panel">${kepalaPanel(mata, j, ke(k, 'Lihat semua'))}${arr.length ? `<div class="butir"><span class="besar">${rp(jumlah(arr, sisaHutang))}</span><span class="kecil redup">sisa dari ${arr.length} catatan</span></div>${arr.slice(0, 2).map(h => `<div class="butir"><div class="baris"><b>${esc(h.pihak)}</b><span class="angka">${rp(sisaHutang(h))}</span></div>${h.jatuh_tempo ? `<div>${tempo(h)}</div>` : ''}</div>`).join('')}` : `<div class="kosong">${kosong}</div>`}</section>`).join('')}</div>
    <section class="panel">${kepalaPanel('Catatan', 'Transaksi terbaru', ke('transaksi', 'Lihat semua'))}${tx.length ? tabelTx(urutBaru(tx).slice(0, 5)) : `<div class="kosong">Belum ada transaksi di ${namaBulan(S.bulan)}.</div>`}</section>`;
  },

  dompet() {
    const D = S.data.dompet, tx = txBulan(bulanIni()), banyak = D.length > 1, luar = dompetLuar();
    const P = urutBaru(S.data.pindah);
    return `<div class="judul"><div><h1>Dompet</h1><p class="redup">Total saldo ${rp(saldo())} di ${D.length - luar.length} dompet${luar.length ? `, ditambah ${rp(jumlah(luar, d => saldo(undefined, d.id)))} di ${luar.length} dompet yang tidak dihitung` : ''}. Pisahkan uang tunai, rekening bank, dompet digital, dan investasi supaya tahu uangmu ada di mana.</p></div>
      <div class="aksi">${banyak ? btn('pindah', 'Pindah saldo', '', '', 'tx') : ''}${btn('dompet-baru', 'Dompet baru', '', 'utama')}</div></div>
    <div class="kartu">${D.map(d => {
      const n = saldo(undefined, d.id), j = jenisDompet(d), t = tx.filter(x => x.dompet_id === d.id);
      return `<section class="panel"><div class="baris" style="align-items:center"><h2 class="kat"><span class="tanda-k">${ikon(j[1])}</span>${esc(d.nama)}</h2><span style="white-space:nowrap"><button class="ikon" data-act="dompet-ubah" data-id="${d.id}" aria-label="Ubah ${esc(d.nama)}">${ikon('edit')}</button>${banyak ? `<button class="ikon" data-act="dompet-hapus" data-id="${d.id}" aria-label="Hapus ${esc(d.nama)}">${ikon('del')}</button>` : ''}</span></div>
      <span class="besar ${n < 0 ? 'minus' : ''}">${rp(n)}</span>
      <dl class="rinci"><dt>Jenis</dt><dd>${j[0]}</dd><dt>Untuk</dt><dd>${esc(namaUntuk(d))}</dd><dt>Saldo awal</dt><dd>${rp(d.saldo_awal)}</dd><dt>Masuk ${BULAN[+bulanIni().slice(5) - 1]}</dt><dd class="plus">${rp(total(t, 'masuk'))}</dd><dt>Keluar ${BULAN[+bulanIni().slice(5) - 1]}</dt><dd>${rp(total(t, 'keluar'))}</dd></dl>
      ${d.untuk == null ? `<label class="cek"><input type="checkbox" data-ubah="dihitung" data-id="${d.id}" ${dihitung(d) ? 'checked' : ''}>Hitung di total saldo</label>` : `<p class="kecil redup">Tidak masuk total saldo karena sudah disisihkan untuk ${d.untuk ? 'tabungan' : 'dana darurat'}.</p>`}
      <div class="aksi">${btn('tx-baru', 'Catat', `data-tipe="keluar" data-dompet="${d.id}"`)}${banyak ? btn('pindah', 'Pindahkan', `data-dari="${d.id}"`, '', 'tx') : ''}</div></section>`;
    }).join('')}</div>
    <section class="panel"><header><h2>Riwayat pindah saldo</h2></header>${P.length ? `<ul class="riwayat">${P.map(p => `<li><span class="nm">${tgl(p.tanggal)}: ${esc(namaDompet(p.dari_id))} ke ${esc(namaDompet(p.ke_id))}${p.catatan ? `<br><span class="redup">${esc(p.catatan)}</span>` : ''}</span><b class="angka">${rp(p.nominal)}</b><button class="ikon" data-act="hapus" data-k="pindah" data-id="${p.id}" aria-label="Hapus pindah saldo ${tgl(p.tanggal)}">${ikon('del')}</button></li>`).join('')}</ul>`
      : `<div class="kosong">${banyak ? 'Belum ada. Pakai Pindah saldo saat tarik tunai, transfer ke rekening sendiri, atau isi saldo dompet digital.' : 'Tambahkan dompet kedua untuk bisa memindahkan saldo antardompet.'}</div>`}</section>`;
  },

  transaksi() {
    const f = S.saring, banyak = banyakDompet();
    return `<div class="judul"><h1>Transaksi</h1><div class="aksi">${btn('tx-baru', 'Pemasukan', 'data-tipe="masuk"')}${btn('tx-baru', 'Pengeluaran', 'data-tipe="keluar"', 'utama')}</div></div>
    <div class="bilah">${pilihBulan()}</div>
    <section class="panel"><div class="saring ${banyak ? 'lima' : ''}"><input class="cari" type="search" id="cari" placeholder="Cari catatan atau kategori" aria-label="Cari transaksi" value="${esc(f.teks)}">
      <select data-ubah="saring-tipe" aria-label="Jenis"><option value="">Semua jenis</option><option value="masuk" ${f.tipe === 'masuk' ? 'selected' : ''}>Pemasukan</option><option value="keluar" ${f.tipe === 'keluar' ? 'selected' : ''}>Pengeluaran</option></select>
      <select data-ubah="saring-kategori" aria-label="Kategori"><option value="">Semua kategori</option>${S.data.kategori.filter(k => !f.tipe || k.tipe === f.tipe).map(k => `<option value="${k.id}" ${f.kategori == k.id ? 'selected' : ''}>${esc(k.nama)}${f.tipe ? '' : k.tipe === 'masuk' ? ' (masuk)' : ' (keluar)'}</option>`).join('')}</select>
      ${banyak ? `<select data-ubah="saring-dompet" aria-label="Dompet"><option value="">Semua dompet</option>${S.data.dompet.map(d => `<option value="${d.id}" ${f.dompet == d.id ? 'selected' : ''}>${esc(d.nama)}</option>`).join('')}</select>` : ''}
      <label class="cek"><input type="checkbox" data-ubah="saring-semua" ${f.semua ? 'checked' : ''}>Semua bulan</label></div>
      <div id="daftar">${daftarTx()}</div></section>`;
  },

  anggaran() {
    const tx = txBulan(S.bulan), kat = S.data.kategori.filter(k => k.tipe === 'keluar');
    const baris = kat.map(k => ({ k, n: jumlah(tx.filter(t => t.kategori_id === k.id), t => t.nominal) })).sort((a, b) => !!b.k.anggaran - !!a.k.anggaran || b.n - a.n);
    const batas = jumlah(kat, k => k.anggaran || 0), pakai = jumlah(baris.filter(b => b.k.anggaran), b => b.n), p = persen(pakai, batas);
    const P = S.data.profil, alokasi = [['Batas pengeluaran', batas, 'anggaran'], ['Tujuan tabungan', P.anggaran_tabungan || jumlah(S.data.tabungan, t => t.setoran || 0), 'tabungan'], ['Dana darurat', P.darurat_rencana, 'darurat']], semua = jumlah(alokasi, x => x[1]);
    const dapat = total(tx, 'masuk') || total(txBulan(geserBulan(S.bulan, -1)), 'masuk'), beda = dapat - semua;
    return `<div class="judul"><h1>Anggaran</h1>${pilihBulan()}</div>
    <section class="panel"><header><h2>Rencana uang bulanan</h2><b class="angka">${rp(semua)}</b></header>${alokasi.map(([t, n, h]) => `<div class="butir"><div class="baris"><span>${h === 'anggaran' ? t : ke(h, t)}</span><span class="angka">${n ? rp(n) : 'Belum diatur'}</span></div>${dapat ? progres(persen(n, dapat)) : ''}</div>`).join('')}
      ${dapat ? `<div class="butir"><b class="${beda < 0 ? 'minus' : ''}">${beda < 0 ? `Rencana melebihi pemasukan sebesar ${rp(-beda)}` : `${rp(beda)} dari pemasukan belum direncanakan`}</b><span class="kecil redup">Dibanding pemasukan ${total(tx, 'masuk') ? namaBulan(S.bulan) : namaBulan(geserBulan(S.bulan, -1))}, ${rp(dapat)}.</span></div>` : ''}</section>
    <h2>Pengeluaran per kategori</h2>
    <section class="panel">${batas ? `<div class="butir"><div class="baris"><span class="besar">${rp(pakai)}</span><b>${p}%</b></div>${progres(p, kelasAnggaran(p))}<span class="redup">${pakai > batas ? `Lewat ${rp(pakai - batas)} dari batas ${rp(batas)}` : `Sisa ${rp(batas - pakai)} dari ${rp(batas)}`}</span></div>` : '<p class="redup">Tentukan batas untuk tiap kategori. Batas yang sama berlaku setiap bulan.</p>'}</section>
    <section class="panel">${baris.length ? baris.map(({ k, n }) => { const q = persen(n, k.anggaran); return `<div class="butir"><div class="baris" style="align-items:center"><span class="kat"><i class="titik" style="background:${esc(k.warna)}"></i><b>${esc(k.nama)}</b></span><button class="btn" data-act="batas" data-id="${k.id}">${k.anggaran ? 'Ubah batas' : 'Pasang batas'}</button></div>${k.anggaran ? progres(q, kelasAnggaran(q)) : ''}<div class="baris kecil redup"><span>${rp(n)} terpakai${k.anggaran ? ` dari ${rp(k.anggaran)}` : ''}</span>${k.anggaran ? `<span class="${q > 100 ? 'minus' : ''}">${q > 100 ? 'Lewat batas' : q + '%'}</span>` : ''}</div></div>`; }).join('') : `<div class="kosong">Belum ada kategori pengeluaran.${ke('pengaturan', 'Tambah kategori')}</div>`}</section>`;
  },

  tabungan() {
    const T = S.data.tabungan, A = S.data.profil.anggaran_tabungan, dibagi = jumlah(T, t => t.setoran || 0), R = new Map(T.map(t => [t.id, rencana(t)]));
    const sudah = jumlah(T, t => R.get(t.id).sudah), jatah = jumlah(T, t => R.get(t.id).jatah), plafon = A || dibagi;
    return `<div class="judul"><div><h1>Tujuan tabungan</h1><p class="redup">Terkumpul ${rp(isiTabungan())}. Dana darurat dicatat terpisah.</p></div>${btn('tabungan-baru', 'Tujuan baru', '', 'utama')}</div>
    <section class="panel"><header><div><h2>Anggaran menabung bulan ini</h2></div><button class="btn" data-act="anggaran-tabungan">${A ? 'Ubah anggaran' : 'Tentukan anggaran'}</button></header>
      ${plafon ? `<div class="butir"><div class="baris"><span><span class="besar">${rp(sudah)}</span> <span class="redup">dari ${rp(plafon)}</span></span><b>${persen(sudah, plafon)}%</b></div>${progres(persen(sudah, plafon))}
      ${A ? `<p class="${dibagi > A ? 'minus' : 'redup'}">${dibagi > A ? `Pembagian ke tujuan ${rp(dibagi)}, lewat ${rp(dibagi - A)} dari anggaran.` : dibagi === A ? 'Semua anggaran sudah dibagi ke tujuan.' : `${rp(dibagi)} sudah dibagi ke tujuan, ${rp(A - dibagi)} belum dibagi.`}</p>` : ''}</div>
      ${jatah ? `<div class="aksi">${btn('setor-semua', `Setor jatah bulan ini (${rp(jatah)})`, '', 'utama')}</div>` : dibagi ? '<p class="plus"><b>Jatah bulan ini sudah terpenuhi.</b></p>' : ''}` : '<p class="redup">Tentukan berapa yang ingin kamu tabung tiap bulan, lalu bagi ke tujuan di bawah.</p>'}</section>
    ${T.length ? `<div class="kartu">${T.map(t => {
      const r = R.get(t.id), h = urutBaru(S.data.mutasi.filter(m => m.tabungan_id === t.id)), lewat = t.tenggat && t.tenggat < hariIni();
      const jadwal = r.sisa === 0 ? '<span class="lencana">Target tercapai</span>' : !t.tenggat || !r.sisa ? '' : lewat ? '<span class="lencana telat">Tenggat sudah lewat</span>' : !t.setoran ? `<span class="lencana dekat">Perlu ${rp(r.perlu)} per bulan</span>` : r.telat > 0 ? `<span class="lencana telat">Terlambat ${r.telat} bulan, perlu ${rp(r.perlu)} per bulan</span>` : '<span class="lencana">Sesuai jadwal</span>';
      return `<section class="panel"><div class="baris" style="align-items:center"><h2 class="kat"><span class="tanda-k">${ikon(jenis(t)[1])}</span>${esc(t.nama)}</h2><span style="white-space:nowrap"><button class="ikon" data-act="tabungan-ubah" data-id="${t.id}" aria-label="Ubah ${esc(t.nama)}">${ikon('edit')}</button><button class="ikon" data-act="hapus" data-k="tabungan" data-id="${t.id}" aria-label="Hapus ${esc(t.nama)}">${ikon('del')}</button></span></div>
      <div class="baris"><span class="besar">${rp(r.n)}</span>${t.target ? `<b>${r.p}%</b>` : ''}</div>${t.target ? progres(r.p) : ''}
      <dl class="rinci">${rinciDompet(t.id)}${t.target ? `<dt>Target</dt><dd>${rp(t.target)}</dd>` : ''}${r.sisa ? `<dt>Kurang</dt><dd>${rp(r.sisa)}</dd>` : ''}${t.setoran ? `<dt>Bulan ini</dt><dd>${rp(r.sudah)} dari ${rp(t.setoran)}</dd>` : ''}${t.tenggat ? `<dt>Tenggat</dt><dd>${tgl(t.tenggat)}</dd>` : ''}${r.selesai ? `<dt>Perkiraan selesai</dt><dd>${namaBulan(r.selesai)}</dd>` : ''}</dl>
      ${jadwal ? `<div>${jadwal}</div>` : ''}
      <div class="aksi">${btn('mutasi', 'Setor', `data-id="${t.id}" data-tipe="setor"`, 'utama')}${tombolTarik(t.id, 'Tarik', 'mutasi', `data-id="${t.id}"`)}</div>${riwayat(h, 'mutasi')}</section>`;
    }).join('')}</div>` : `<section class="panel kosong" style="padding:24px"><h2>Buat tujuan pertamamu</h2><p>Misalnya laptop, liburan, atau biaya kuliah. Isi targetnya dan jatah per bulan, lalu Money+ menghitung kapan tercapai.</p>${btn('tabungan-baru', 'Buat tujuan', '', 'utama')}</section>`}`;
  },

  darurat() {
    const P = S.data.profil, n = isiDarurat(), b = biayaHidup(), t = b * P.darurat_bulan, p = t ? Math.floor(n / t * 100) : 0, sisa = Math.max(0, t - n), sudah = setorDarurat(bulanIni());
    return `<div class="judul"><div><h1>Dana darurat</h1><p class="redup">Khusus untuk keadaan mendesak, terpisah dari tabungan.</p></div><button class="btn" data-act="darurat-atur">${ikon('set')}Atur target</button></div>
    <div class="grid2"><section class="panel dd"><div class="baris"><span class="besar" style="font-size:32px">${rp(n)}</span>${t ? `<b>${p}%</b>` : ''}</div>${t ? progres(p) : ''}
      <p>${!b ? 'Isi biaya hidup per bulan di Atur target, atau catat pengeluaran dulu.' : n ? `Cukup untuk <b>${lamaBulan(n / b)}</b> biaya hidup.` : 'Belum ada isinya. Mulai dari jumlah kecil yang bisa rutin.'}</p>
      <div class="aksi">${btn('darurat', 'Setor', 'data-tipe="setor"', 'utama')}${tombolTarik(0, 'Pakai dana', 'darurat', '')}</div></section>
    <section class="panel"><header><h2>Rencana</h2></header><dl class="rinci">${rinciDompet(0)}
      <dt>Biaya hidup per bulan</dt><dd>${b ? rp(b) : 'Belum ada'}</dd>${P.darurat_biaya ? '' : '<dt class="redup kecil" style="grid-column:1/-1">Dihitung dari rata-rata pengeluaranmu 3 bulan terakhir.</dt>'}
      <dt>Target</dt><dd>${P.darurat_bulan} bulan${t ? `, ${rp(t)}` : ''}</dd>${t ? `<dt>Kurang</dt><dd>${sisa ? rp(sisa) : 'Tercapai'}</dd>` : ''}
      <dt>Setoran bulan ini</dt><dd>${rp(sudah)}${P.darurat_rencana ? ` dari ${rp(P.darurat_rencana)}` : ''}</dd>
      ${sisa && P.darurat_rencana ? `<dt>Perkiraan tercapai</dt><dd>${namaBulan(geserBulan(bulanIni(), Math.ceil((sisa - Math.min(sisa, Math.max(0, P.darurat_rencana - sudah))) / P.darurat_rencana)))}</dd>` : ''}</dl></section></div>
    <section class="panel"><header><h2>Riwayat</h2></header>${dompetUntuk(0).length ? `<p class="kecil redup">Setoran ke ${esc(dompetUntuk(0).map(d => d.nama).join(', '))} tercatat di Riwayat pindah saldo, ${ke('dompet', 'halaman Dompet')}.</p>` : ''}${S.data.darurat.length ? riwayat(urutBaru(S.data.darurat), 'darurat', true) : '<div class="kosong">Belum ada setoran atau pemakaian.</div>'}</section>`;
  },

  hutang: () => halamanHutang('hutang'),
  piutang: () => halamanHutang('piutang'),

  laporan() {
    const tahun = S.periode === 'tahun', awal = tahun ? S.bulan.slice(0, 4) : S.bulan, tx = txBulan(awal), m = total(tx, 'masuk'), k = total(tx, 'keluar');
    const rinci = (tipe, judul) => { const r = perKategori(tx, tipe), t = jumlah(r, x => x.n); return `<section class="panel"><header><h2>${judul}</h2><b class="angka">${rp(t)}</b></header>${r.length ? r.map(x => `<div class="butir"><div class="baris"><span class="kat"><i class="titik" style="background:${esc(x.warna)}"></i>${esc(x.nama)}</span><span class="angka">${rp(x.n)} <span class="redup">(${persen(x.n, t)}%)</span></span></div><div class="progres"><i style="width:${x.n / t * 100}%;background:${esc(x.warna)}"></i></div></div>`).join('') : '<div class="kosong">Belum ada catatan.</div>'}</section>`; };
    const setor = jumlah(S.data.tabungan, t => setorBulan(awal, t.id));
    const bayarH = arah => jumlah(S.data.bayar.filter(x => x.tanggal.startsWith(awal) && keSaldo(x) && S.data.hutang.find(h => h.id === x.hutang_id)?.arah === arah), x => x.nominal);
    return `<div class="judul"><h1>Laporan ${tahun ? awal : namaBulan(S.bulan)}</h1>${window.MONEYPLUS_PRATINJAU ? '' : `<div class="aksi">${btn('csv', 'Unduh CSV', '', '', 'dl')}${btn('cetak', 'Cetak', '', '', 'print')}</div>`}</div>
    <div class="bilah">${pilihBulan()}<div class="pilih aksi" style="display:grid;width:220px">${[['bulan', 'Bulanan'], ['tahun', 'Tahunan']].map(([v, t]) => `<label><input type="radio" name="periode" value="${v}" data-ubah="periode" ${S.periode === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>
    <section class="panel"><table><tbody>${[['Pemasukan', m], ['Pengeluaran', -k], [m - k >= 0 ? 'Selisih (surplus)' : 'Selisih (defisit)', m - k], ['Tabungan bersih', setor], ['Dana darurat bersih', setorBulan(awal)], ['Hutang dibayar', bayarH('hutang')], ['Piutang kembali', bayarH('piutang')]].map(([t, n], i) => `<tr><td>${i === 2 ? `<b>${t}</b>` : t}</td><td class="kn angka ${n < 0 ? 'minus' : ''}">${i === 2 ? `<b>${rp(n)}</b>` : rp(n)}</td></tr>`).join('')}</tbody></table></section>
    <div class="grid2">${rinci('keluar', 'Pengeluaran per kategori')}${rinci('masuk', 'Pemasukan per kategori')}</div>
    ${tahun ? `<section class="panel"><header><h2>Bulan demi bulan</h2></header><div class="gulir"><table><thead><tr><th>Bulan</th><th class="kn">Pemasukan</th><th class="kn">Pengeluaran</th><th class="kn">Selisih</th></tr></thead><tbody>${BULAN.map((b, i) => { const t = txBulan(`${awal}-${dua(i + 1)}`), a = total(t, 'masuk'), c = total(t, 'keluar'); return `<tr><td>${b}</td><td class="kn angka">${rp(a)}</td><td class="kn angka">${rp(c)}</td><td class="kn angka ${a - c < 0 ? 'minus' : ''}">${rp(a - c)}</td></tr>`; }).join('')}</tbody></table></div></section>` : ''}`;
  },

  pengaturan() {
    const P = S.data.profil;
    const grup = (tipe, judul) => `<section class="panel"><header><h2>${judul}</h2><button class="btn" data-act="kat-baru" data-tipe="${tipe}">${ikon('plus')}Kategori</button></header><ul class="rincian">${S.data.kategori.filter(k => k.tipe === tipe).map(k => `<li><input type="color" value="${esc(k.warna)}" data-ubah="warna" data-id="${k.id}" aria-label="Warna ${esc(k.nama)}"><span class="nm">${esc(k.nama)}</span><button class="ikon" data-act="kat-ubah" data-id="${k.id}" aria-label="Ubah ${esc(k.nama)}">${ikon('edit')}</button><button class="ikon" data-act="hapus" data-k="kategori" data-id="${k.id}" aria-label="Hapus ${esc(k.nama)}">${ikon('del')}</button></li>`).join('')}</ul></section>`;
    return `<h1>Pengaturan</h1>
    <div class="grid2"><section class="panel"><header><h2>Profil</h2><button class="btn" data-act="profil">Ubah</button></header><table><tbody><tr><td class="redup">Nama</td><td class="kn">${esc(namaPengguna())}</td></tr>${S.demo ? '' : `<tr><td class="redup">Username</td><td class="kn ctt">${esc(P.username)}</td></tr>`}<tr><td class="redup">Dompet</td><td class="kn">${S.data.dompet.length} dompet, saldo awal ${rp(P.saldo_awal + jumlah(S.data.dompet, d => d.saldo_awal))} ${ke('dompet', 'Atur')}</td></tr></tbody></table></section>
    <section class="panel"><header><h2>Cara saldo dihitung</h2></header><p>Saldo adalah uang yang bebas dipakai, dijumlahkan dari semua dompet yang ditandai “Hitung di total saldo”. Tiap dompet punya saldo awal sendiri, ditambah pemasukan, dikurangi pengeluaran, tabungan, dan dana darurat yang dicatat di dompet itu. Uang pinjaman menambah saldo, dan cicilan menguranginya. Untuk piutang berlaku kebalikannya. Pindah saldo tidak mengubah total, kecuali salah satu dompetnya tidak dihitung. Jumlah yang sudah terkumpul atau sudah dibayar sebelum memakai Money+ tidak mengubah dompet mana pun.</p><p style="margin-top:10px">Total aset lebih luas dari saldo: isi semua dompet, termasuk yang tidak dihitung di total saldo, ditambah tabungan, dana darurat, dan piutang yang belum kembali.</p><p style="margin-top:10px">Dompet yang ditandai untuk dana darurat atau tujuan tabungan ikut mengisi tujuan itu dan tidak masuk total saldo.</p></section></div>
    <div class="grid2">${grup('keluar', 'Kategori pengeluaran')}${grup('masuk', 'Kategori pemasukan')}</div>
    <section class="panel"><header><h2>Akun</h2></header><div class="aksi">${S.demo ? btn('keluar', 'Keluar dari contoh', '', '', 'out') : `${btn('sandi', 'Ganti kata sandi', '', '', '')}${btn('kode', 'Buat kode pemulihan baru', '', '', '')}${btn('keluar', 'Keluar', '', '', 'out')}${btn('hapus-akun', 'Hapus akun dan semua data', '', '', 'del')}`}</div></section>`;
  }
};

function riwayat(arr, k, terbuka = false) {
  if (!arr.length) return '';
  const isi = `<ul class="riwayat">${arr.map(m => `<li><span class="nm">${tgl(m.tanggal)}${m.catatan ? `<br><span class="redup">${esc(m.catatan)}</span>` : ''}</span><b class="angka ${m.tipe === 'setor' ? 'plus' : ''}">${m.tipe === 'setor' ? '+' : m.tipe ? '-' : ''}${rp(m.nominal)}</b><button class="ikon" data-act="hapus" data-k="${k}" data-id="${m.id}" aria-label="Hapus riwayat ${tgl(m.tanggal)}">${ikon('del')}</button></li>`).join('')}</ul>`;
  return terbuka ? isi : `<details><summary>Riwayat (${arr.length})</summary>${isi}</details>`;
}
function halamanHutang(arah) {
  const semua = S.data.hutang.filter(h => h.arah === arah), aktif = urutTempo(semua.filter(h => sisaHutang(h) > 0)), lunas = semua.filter(h => sisaHutang(h) <= 0), H = arah === 'hutang';
  const kartu = h => {
    const b = terbayar(h.id), s = sisaHutang(h), p = Math.floor(b / h.nominal * 100);
    return `<section class="panel"><div class="baris" style="align-items:center"><h2>${esc(h.pihak)}</h2><span style="white-space:nowrap"><button class="ikon" data-act="hutang-ubah" data-id="${h.id}" aria-label="Ubah ${esc(h.pihak)}">${ikon('edit')}</button><button class="ikon" data-act="hapus" data-k="hutang" data-id="${h.id}" aria-label="Hapus ${esc(h.pihak)}">${ikon('del')}</button></span></div>
    <div class="baris"><span class="besar">${s > 0 ? rp(s) : 'Lunas'}</span><span class="redup">${p}% ${H ? 'terbayar' : 'kembali'}</span></div>${progres(p)}
    <p class="kecil redup">${rp(b)} dari ${rp(h.nominal)}, sejak ${tgl(h.tanggal)}${h.catatan ? `<br>${esc(h.catatan)}` : ''}</p>${s > 0 && h.jatuh_tempo ? `<div>${tempo(h)}</div>` : ''}
    ${s > 0 ? `<div class="aksi">${btn('bayar', H ? 'Catat pembayaran' : 'Catat uang kembali', `data-id="${h.id}"`, 'utama')}</div>` : ''}${riwayat(urutBaru(S.data.bayar.filter(x => x.hutang_id === h.id)), 'bayar')}</section>`;
  };
  return `<div class="judul"><div><h1>${H ? 'Hutang' : 'Piutang'}</h1><p class="redup">${H ? 'Sisa yang harus kamu bayar' : 'Uangmu yang belum dikembalikan orang lain'}: ${rp(jumlah(aktif, sisaHutang))}</p></div>${btn('hutang-baru', H ? 'Hutang baru' : 'Piutang baru', `data-arah="${arah}"`, 'utama')}</div>
  ${aktif.length ? `<div class="kartu">${aktif.map(kartu).join('')}</div>` : `<section class="panel kosong" style="padding:24px"><h2>${H ? 'Tidak ada hutang berjalan' : 'Tidak ada piutang berjalan'}</h2><p>${H ? 'Catat pinjaman atau cicilan supaya jatuh temponya tidak terlewat.' : 'Catat uang yang dipinjam orang lain supaya mudah ditagih.'}</p></section>`}
  ${lunas.length ? `<h2>Sudah lunas</h2><div class="kartu">${lunas.map(kartu).join('')}</div>` : ''}`;
}
function txTersaring() {
  const f = S.saring, q = f.teks.trim().toLowerCase();
  return urutBaru((f.semua ? S.data.transaksi : txBulan(S.bulan)).filter(t => (!f.tipe || t.tipe === f.tipe) && (!f.kategori || t.kategori_id == f.kategori) && (!f.dompet || t.dompet_id == f.dompet)
    && (!q || (t.catatan + ' ' + (kategori(t.kategori_id)?.nama || '')).toLowerCase().includes(q))));
}
function daftarTx() {
  const r = txTersaring(), m = total(r, 'masuk'), k = total(r, 'keluar');
  if (!r.length) return `<div class="kosong">${S.saring.teks || S.saring.tipe || S.saring.kategori || S.saring.dompet ? 'Tidak ada transaksi yang cocok dengan saringan ini.' : 'Belum ada transaksi. Tekan Pemasukan atau Pengeluaran untuk mulai mencatat.'}</div>`;
  return `<p class="kecil redup" style="margin-bottom:6px">${r.length} transaksi, masuk ${rp(m)}, keluar ${rp(k)}</p>${tabelTx(r.slice(0, S.batas))}${r.length > S.batas ? `<p style="margin-top:12px"><button class="btn" data-act="lebih">Tampilkan ${Math.min(100, r.length - S.batas)} lagi</button></p>` : ''}`;
}
const gambarUlang = () => { if (S.data.profil) kerangka(); };

/* ---------- 5. FORMULIR ---------- */
const F = {
  uang: (n, label, v = '', extra = '', bantu = '') => `<label class="f">${label}<span class="uang"><span>Rp</span><input name="${n}" inputmode="numeric" autocomplete="off" data-uang maxlength="17" value="${v ? ribuan(v) : ''}" placeholder="0" ${extra}></span>${bantu ? `<span class="bantu">${bantu}</span>` : ''}</label>`,
  teks: (n, label, v = '', extra = '') => `<label class="f">${label}<input name="${n}" value="${esc(v)}" autocomplete="off" ${extra}></label>`,
  tanggal: (n, label, v = hariIni(), extra = 'required') => `<label class="f">${label}<input type="date" name="${n}" value="${esc(v || '')}" min="2000-01-01" max="2100-12-31" ${extra}></label>`,
  pilih: (n, label, opsi, v) => `<label class="f">${label}<select name="${n}">${opsi.map(([a, b]) => `<option value="${a}" ${a == v ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`,
  radio: (n, opsi, v) => `<div class="pilih" role="radiogroup">${opsi.map(([a, b]) => `<label><input type="radio" name="${n}" value="${a}" ${a === v ? 'checked' : ''}><span>${b}</span></label>`).join('')}</div>`,
  // Pilihan dompet beserta saldonya. Kalau hanya ada satu dompet, tidak perlu ditanyakan.
  dompet: (label = 'Dompet', v) => {
    v = dompet(v) ? v : (dompet(S.dompetTerakhir) || S.data.dompet[0])?.id ?? '';
    return banyakDompet() ? F.pilih('dompet_id', label, S.data.dompet.map(d => [d.id, `${d.nama} (${rp(saldo(undefined, d.id))})`]), v) : `<input type="hidden" name="dompet_id" value="${v}">`;
  }
};
// Mengambil dompet dari isian formulir dan mengingatnya untuk formulir berikutnya.
const dompetDari = o => { const id = +o.dompet_id || null; if (id) S.dompetTerakhir = id; return id; };
const dlg = $('#dlg');
// Membuka dialog formulir. `kirim` menerima data; galat ditampilkan di dalam dialog.
function formulir(judul, isi, tombol, kirim, { bahaya = false, sukses = 'Tersimpan', siap } = {}) {
  dlg.innerHTML = `<form class="isian"><div class="atas"><h2 id="dlg-judul">${judul}</h2><button type="button" class="ikon" data-act="tutup" aria-label="Tutup">${ikon('x')}</button></div>${isi}<p class="galat" role="alert" hidden></p><div class="kaki"><button type="button" class="btn" data-act="tutup">Batal</button><button class="btn ${bahaya ? 'bahaya' : 'utama'}">${tombol}</button></div></form>`;
  const f = $('form', dlg), g = $('.galat', f);
  siap?.(f);
  f.onsubmit = async e => {
    e.preventDefault();
    const b = $('.kaki .btn:last-child', f); if (b.disabled) return;
    g.hidden = true; b.disabled = true;
    const o = Object.fromEntries(new FormData(f));
    f.querySelectorAll('[data-uang]').forEach(i => { o[i.name] = angkaDari(i.value); });
    try { await kirim(o); dlg.close(); gambarUlang(); if (sukses) toast(sukses); }
    catch (err) { g.textContent = err.pesan || pesanGalat(err); g.hidden = false; }
    b.disabled = false;
  };
  if (!dlg.open) dlg.showModal();
  if (matchMedia('(min-width:821px)').matches) f.querySelector('input:not([type=radio]),select')?.focus();
}
const tolak = pesan => { throw { pesan }; };
const wajibUang = (n, apa = 'Jumlah') => { if (!n) tolak(`${apa} harus lebih dari 0.`); if (n > 1e12) tolak(`${apa} terlalu besar.`); };
const tglAwal = () => S.bulan === hariIni().slice(0, 7) ? hariIni() : `${S.bulan}-01`;

function formTx(t) {
  const baru = !t.id, opsi = tipe => [...S.data.kategori.filter(k => k.tipe === tipe).map(k => [k.id, k.nama]), ['', 'Tanpa kategori']];
  formulir(baru ? 'Transaksi baru' : 'Ubah transaksi',
    F.radio('tipe', [['masuk', 'Pemasukan'], ['keluar', 'Pengeluaran']], t.tipe) + F.uang('nominal', 'Jumlah', t.nominal, 'required')
    + F.dompet('Dompet', t.dompet_id) + F.pilih('kategori_id', 'Kategori', opsi(t.tipe), baru ? opsi(t.tipe)[0][0] : t.kategori_id ?? '') + F.tanggal('tanggal', 'Tanggal', t.tanggal || tglAwal())
    + F.teks('catatan', 'Catatan', t.catatan, 'maxlength="200" placeholder="Boleh dikosongkan"'), 'Simpan',
    async o => { wajibUang(o.nominal); await simpan('transaksi', t.id, { tipe: o.tipe, nominal: o.nominal, kategori_id: +o.kategori_id || null, dompet_id: dompetDari(o), tanggal: o.tanggal, catatan: o.catatan.trim() }); },
    { siap: f => f.addEventListener('change', e => { if (e.target.name === 'tipe') f.kategori_id.innerHTML = opsi(e.target.value).map(([a, b]) => `<option value="${a}">${esc(b)}</option>`).join(''); }) });
}
function formTabungan(t = {}) {
  let lamaBeres = false;
  const lain = jumlah(S.data.tabungan.filter(x => x.id !== t.id), x => x.setoran || 0), A = S.data.profil.anggaran_tabungan;
  formulir(t.id ? 'Ubah tujuan' : 'Tujuan tabungan baru', F.teks('nama', 'Menabung untuk apa?', t.nama, 'required maxlength="60" placeholder="Contoh: Laptop untuk skripsi"') + F.pilih('jenis', 'Jenis tujuan', Object.entries(JENIS).map(([k, v]) => [k, v[0]]), t.jenis || 'lainnya')
    + F.uang('target', 'Jumlah target', t.target, '', 'Kosongkan kalau hanya ingin menabung tanpa target.') + F.tanggal('tenggat', 'Ingin tercapai pada', t.tenggat || '', '')
    + F.uang('setoran', 'Jatah menabung per bulan', t.setoran, '', '<span id="saran"></span>') + (t.id ? '' : F.uang('lama', 'Sudah terkumpul sebelumnya', '', '', 'Untuk tabungan yang sudah berjalan. Tidak mengurangi dompet mana pun.') + F.uang('awal', 'Setoran pertama', '', '', 'Boleh dikosongkan. Uang ini diambil dari dompet.') + F.dompet('Setoran pertama diambil dari')), 'Simpan',
    async o => {
      if (!o.nama.trim()) tolak('Nama tujuan harus diisi.');
      if (o.target) wajibUang(o.target, 'Target'); if (o.setoran) wajibUang(o.setoran, 'Jatah'); if (o.awal) wajibUang(o.awal, 'Setoran'); if (o.lama) wajibUang(o.lama, 'Jumlah yang sudah terkumpul');
      await simpan('tabungan', t.id, { nama: o.nama.trim(), jenis: o.jenis, target: o.target || null, tenggat: o.tenggat || null, setoran: o.setoran || null });
      t.id ||= S.data.tabungan.at(-1).id; // kalau langkah berikutnya gagal, kirim ulang tidak membuat catatan ganda
      if (o.lama && !lamaBeres) {
        await simpan('mutasi', null, { tabungan_id: t.id, dompet_id: null, tipe: 'setor', nominal: o.lama, tanggal: hariIni(), ke_saldo: false, catatan: 'Sudah terkumpul sebelumnya' });
        lamaBeres = true;
      }
      if (o.awal) {
        await simpan('mutasi', null, { tabungan_id: t.id, dompet_id: dompetDari(o), tipe: 'setor', nominal: o.awal, tanggal: hariIni(), catatan: '' });
      }
    }, { siap: f => {
      const saran = () => {
        const target = angkaDari(f.target.value), teks = [], set = angkaDari(f.setoran.value);
        if (target && f.tenggat.value >= hariIni()) {
          const r = rencana({ id: t.id || -1, target, tenggat: f.tenggat.value, setoran: 0 }), awal = f.awal ? angkaDari(f.awal.value) : 0, lama = f.lama ? angkaDari(f.lama.value) : 0;
          const perlu = awal || lama ? target > awal + lama ? perluPerBulan(target - awal - lama, awal, r.bulan) : 0 : r.perlu;
          if (perlu) teks.push(`Supaya tercapai tepat waktu, sisihkan sekitar ${rp(perlu)} per bulan.`);
        }
        if (A) teks.push(lain + set > A ? `Total jatah menjadi ${rp(lain + set)}, lewat dari anggaran ${rp(A)}.` : `Anggaran menabung yang belum dibagi: ${rp(A - lain - set)}.`);
        $('#saran', f).textContent = teks.join(' ') || 'Uang yang ingin kamu sisihkan untuk tujuan ini setiap bulan.';
      };
      f.addEventListener('input', () => setTimeout(saran)); saran();
    } });
}
// Dengan satu dompet, pakai saldo dompet itu (bisa saja tidak ikut total saldo).
const saldoPakai = () => saldo(undefined, banyakDompet() ? undefined : S.data.dompet[0]?.id);
const dariSaldo = () => banyakDompet() ? 'Diambil dari dompet yang dipilih di bawah.' : `Dipindahkan dari saldo, sekarang ${rp(saldoPakai())}.`;
// Setor ke tujuan `u`. Kalau tujuannya punya dompet, uangnya dipindahkan ke dompet itu supaya saldonya tetap cocok.
async function setorKe(u, isi) {
  const d = dompetUntuk(u)[0], { dompet_id, ...sisa } = isi;
  if (!d) return simpan(u ? 'mutasi' : 'darurat', null, { ...(u ? { tabungan_id: u } : {}), dompet_id, tipe: 'setor', ...sisa });
  if (dompet(dompet_id)?.untuk === u) tolak(`Isi ${dompet(dompet_id).nama} sudah termasuk tujuan ini. Pilih dompet lain sebagai sumbernya.`);
  await simpan('pindah', null, { dari_id: dompet_id, ke_id: d.id, ...sisa });
}
const infoSetor = u => { const d = dompetUntuk(u)[0]; return d ? `<p class="bantu">Uangnya dipindahkan ke dompet ${esc(d.nama)}.</p>` : ''; };
// Sumber setoran bawaan: dompet terakhir atau pertama yang bebas dipakai.
const sumberSetor = () => [dompet(S.dompetTerakhir), ...S.data.dompet].find(d => d && d.untuk == null)?.id;
const tombolIsi = (n, teks) => n > 0 ? `<button type="button" class="btn" data-act="isi" data-n="${n}">${teks}</button>` : '';
function formMutasi(id, tipe) {
  const T = S.data.tabungan, isiJatah = id => { const j = rencana(cari('tabungan', id)).jatah; return infoSetor(id) + tombolIsi(j, `Isi jatah bulan ini (${rp(j)})`); };
  formulir(tipe === 'setor' ? 'Setor tabungan' : 'Tarik tabungan', F.pilih('tabungan_id', 'Tujuan', T.map(t => [t.id, `${t.nama} (${rp((tipe === 'setor' ? isiTabungan : potTabungan)(t.id))})`]), id) + F.uang('nominal', 'Jumlah', '', 'required', tipe === 'setor' ? dariSaldo() : 'Uang ini kembali ke saldo.')
    + `<div id="jatah">${tipe === 'setor' ? isiJatah(id) : ''}</div>` + F.dompet(tipe === 'setor' ? 'Diambil dari dompet' : 'Masuk ke dompet', tipe === 'setor' ? sumberSetor() : undefined) + F.tanggal('tanggal', 'Tanggal', tglAwal()) + F.teks('catatan', 'Catatan', '', 'maxlength="200" placeholder="Boleh dikosongkan"'), tipe === 'setor' ? 'Setor' : 'Tarik',
    async o => { wajibUang(o.nominal); if (tipe === 'tarik' && o.nominal > potTabungan(+o.tabungan_id)) tolak(`Yang bisa ditarik di sini hanya ${rp(potTabungan(+o.tabungan_id))}.${dompetUntuk(+o.tabungan_id).length ? ' Sisanya ada di dompet, pakai Pindah saldo.' : ''}`); const isi = { dompet_id: dompetDari(o), nominal: o.nominal, tanggal: o.tanggal, catatan: o.catatan.trim() }; if (tipe === 'setor') await setorKe(+o.tabungan_id, isi); else await simpan('mutasi', null, { tabungan_id: +o.tabungan_id, tipe, ...isi }); },
    { sukses: tipe === 'setor' ? 'Setoran tercatat' : 'Penarikan tercatat', siap: f => { if (tipe === 'setor') f.tabungan_id.onchange = () => { $('#jatah', f).innerHTML = isiJatah(+f.tabungan_id.value); }; } });
}
function formSetorSemua() {
  const daftar = () => S.data.tabungan.map(t => [t, rencana(t).jatah]).filter(x => x[1] > 0), d = daftar(), tot = jumlah(d, x => x[1]), s = saldoPakai();
  formulir('Setor jatah bulan ini', `<ul class="riwayat">${d.map(([t, n]) => `<li style="min-height:40px"><span class="nm">${esc(t.nama)}${dompetUntuk(t.id).length ? `<br><span class="redup">ke dompet ${esc(dompetUntuk(t.id)[0].nama)}</span>` : ''}</span><b class="angka">${rp(n)}</b></li>`).join('')}<li style="min-height:44px"><b class="nm">Total</b><b class="angka">${rp(tot)}</b></li></ul>${tot > s ? `<p class="galat">Saldomu ${rp(s)}, lebih kecil dari total ini.</p>` : `<p class="redup">Dipindahkan dari saldo, sekarang ${rp(s)}.</p>`}${F.dompet('Diambil dari dompet', sumberSetor())}`, 'Setor semua', async o => {
    const dompet_id = dompetDari(o);
    for (const [t, n] of daftar()) await setorKe(t.id, { dompet_id, nominal: n, tanggal: hariIni(), catatan: 'Jatah bulanan' });
  }, { sukses: 'Jatah bulan ini tersetor' });
}
function formDarurat(tipe) {
  const P = S.data.profil, jatah = Math.max(0, P.darurat_rencana - setorDarurat(bulanIni())), masuk = tipe === 'setor';
  formulir(masuk ? 'Setor dana darurat' : 'Pakai dana darurat', F.uang('nominal', 'Jumlah', '', 'required', masuk ? dariSaldo() : `Tersedia ${rp(potDarurat())}. Uang ini masuk ke saldo; catat belanjanya sebagai pengeluaran.`)
    + (masuk ? infoSetor(0) + tombolIsi(jatah, `Isi rencana bulan ini (${rp(jatah)})`) : '') + F.dompet(masuk ? 'Diambil dari dompet' : 'Masuk ke dompet', masuk ? sumberSetor() : undefined) + F.tanggal('tanggal', 'Tanggal', tglAwal()) + F.teks('catatan', masuk ? 'Catatan' : 'Dipakai untuk apa?', '', `maxlength="200" ${masuk ? 'placeholder="Boleh dikosongkan"' : 'required placeholder="Contoh: Berobat"'}`), masuk ? 'Setor' : 'Pakai dana',
    async o => { wajibUang(o.nominal); if (!masuk && o.nominal > potDarurat()) tolak(`Yang bisa dipakai di sini hanya ${rp(potDarurat())}.${dompetUntuk(0).length ? ' Sisanya ada di dompet, pakai Pindah saldo.' : ''}`); const isi = { dompet_id: dompetDari(o), nominal: o.nominal, tanggal: o.tanggal, catatan: o.catatan.trim() }; if (masuk) await setorKe(0, isi); else await simpan('darurat', null, { tipe, ...isi }); }, { sukses: masuk ? 'Setoran tercatat' : 'Pemakaian tercatat' });
}
function formHutang(h) {
  const H = h.arah === 'hutang', baru = !h.id;
  formulir(`${h.id ? 'Ubah' : 'Catat'} ${h.arah}`, F.teks('pihak', H ? 'Pinjam dari' : 'Dipinjam oleh', h.pihak, `required maxlength="60" placeholder="${H ? 'Nama orang atau lembaga' : 'Nama orang'}"`) + F.uang('nominal', 'Jumlah', h.nominal, 'required', H ? 'Kalau ada bunga tetap, tulis total yang harus dibayar.' : '')
    + F.tanggal('tanggal', 'Tanggal pinjam', h.tanggal || tglAwal()) + F.tanggal('jatuh_tempo', H ? 'Jatuh tempo' : 'Janji dikembalikan', h.jatuh_tempo || '', '') + F.teks('catatan', 'Catatan', h.catatan, 'maxlength="200" placeholder="Boleh dikosongkan"')
    + (baru ? F.uang('lama', H ? 'Sudah dibayar sebelumnya' : 'Sudah dikembalikan sebelumnya', '', '', `Untuk ${h.arah} yang sudah berjalan. Tidak mengubah dompet mana pun.`) : '')
    + `<label class="cek"><input type="checkbox" name="ke_saldo" ${h.id && !h.ke_saldo ? '' : 'checked'}><span><b>${H ? 'Uang pinjaman ini masuk ke saldo saya' : 'Uang ini keluar dari saldo saya'}</b><br><span class="bantu">${H ? 'Hilangkan centang untuk hutang lama, paylater, atau cicilan barang.' : 'Hilangkan centang untuk piutang lama atau barang yang belum dibayar.'}</span></span></label>`
    + `<div id="dompet-hutang">${F.dompet(H ? 'Masuk ke dompet' : 'Diambil dari dompet', h.dompet_id)}</div>`, 'Simpan',
    async o => {
      wajibUang(o.nominal); if (!o.pihak.trim()) tolak('Nama harus diisi.');
      if (o.jatuh_tempo && o.jatuh_tempo < o.tanggal) tolak('Tanggal kembali tidak boleh sebelum tanggal pinjam.');
      if (o.lama > o.nominal) tolak(`${H ? 'Yang sudah dibayar' : 'Yang sudah dikembalikan'} tidak boleh melebihi jumlah ${h.arah}.`);
      if (h.id && o.nominal < terbayar(h.id)) tolak(`Sudah ada pembayaran ${rp(terbayar(h.id))}, jumlahnya tidak boleh kurang dari itu.`);
      await simpan('hutang', h.id, { arah: h.arah, pihak: o.pihak.trim(), dompet_id: dompetDari(o), nominal: o.nominal, tanggal: o.tanggal, jatuh_tempo: o.jatuh_tempo || null, ke_saldo: !!o.ke_saldo, catatan: o.catatan.trim() });
      h.id ||= S.data.hutang.at(-1).id; // kalau langkah berikutnya gagal, kirim ulang tidak membuat catatan ganda
      if (baru && o.lama) await simpan('bayar', null, { hutang_id: h.id, dompet_id: null, nominal: o.lama, tanggal: hariIni(), ke_saldo: false, catatan: H ? 'Sudah dibayar sebelumnya' : 'Sudah dikembalikan sebelumnya' });
    }, { siap: f => {
      let dipilih = false; // centang yang sudah diatur sendiri oleh pengguna tidak diubah lagi
      const atur = () => { $('#dompet-hutang', f).hidden = !f.ke_saldo.checked; };
      f.ke_saldo.onchange = () => { dipilih = true; atur(); };
      // Kalau sudah ada yang dibayar, berarti catatan lama: uangnya tidak perlu masuk atau keluar dompet lagi.
      if (baru) f.lama.oninput = () => { if (!dipilih) { f.ke_saldo.checked = !angkaDari(f.lama.value); atur(); } };
      atur();
    } });
}
function formBayar(h) {
  const H = h.arah === 'hutang';
  formulir(H ? `Bayar hutang ke ${esc(h.pihak)}` : `Uang kembali dari ${esc(h.pihak)}`, F.uang('nominal', 'Jumlah', '', 'required', `Sisa ${rp(sisaHutang(h))}`) + tombolIsi(sisaHutang(h), 'Isi sisa penuh') + F.dompet(H ? 'Bayar dari dompet' : 'Masuk ke dompet') + F.tanggal('tanggal', 'Tanggal') + F.teks('catatan', 'Catatan', '', 'maxlength="200" placeholder="Boleh dikosongkan"'), 'Simpan',
    async o => { wajibUang(o.nominal); if (o.nominal > sisaHutang(h)) tolak(`Sisanya hanya ${rp(sisaHutang(h))}.`); await simpan('bayar', null, { hutang_id: h.id, dompet_id: dompetDari(o), nominal: o.nominal, tanggal: o.tanggal, catatan: o.catatan.trim() }); if (sisaHutang(h) <= 0) setTimeout(() => toast('Lunas! Tidak ada sisa lagi.')); });
}
function formKategori(k) {
  formulir(k.id ? 'Ubah kategori' : `Kategori ${k.tipe === 'masuk' ? 'pemasukan' : 'pengeluaran'} baru`, F.teks('nama', 'Nama', k.nama, 'required maxlength="40"') + `<label class="cek" style="align-items:center"><input type="color" name="warna" value="${esc(k.warna || '#1f8a5f')}">Warna di grafik</label>`, 'Simpan',
    async o => {
      const nama = o.nama.trim(); if (!nama) tolak('Nama harus diisi.');
      if (S.data.kategori.some(x => x.id !== k.id && x.tipe === k.tipe && x.nama.toLowerCase() === nama.toLowerCase())) tolak('Nama itu sudah dipakai.');
      await simpan('kategori', k.id, { nama, warna: o.warna, tipe: k.tipe, anggaran: k.anggaran ?? null });
    });
}
function formDompet(d = {}) {
  formulir(d.id ? 'Ubah dompet' : 'Dompet baru', F.teks('nama', 'Nama dompet', d.nama, 'required maxlength="40" placeholder="Contoh: Tunai, BCA, GoPay, Reksa dana"')
    + F.pilih('jenis', 'Jenis', Object.entries(JENIS_DOMPET).map(([k, v]) => [k, v[0]]), d.jenis || 'tunai')
    + F.uang('saldo_awal', 'Saldo awal', d.saldo_awal, '', 'Uang yang sudah ada di dompet ini sebelum mulai dicatat di Money+. Boleh 0.')
    + `<div class="isian" style="gap:5px">${F.pilih('untuk', 'Dompet ini untuk', [['bebas', 'Bebas dipakai'], ['0', 'Dana darurat'], ...S.data.tabungan.map(t => [t.id, `Tabungan: ${t.nama}`])], d.untuk ?? 'bebas')}<span class="bantu" id="info-untuk"></span></div>`
    + `<label class="cek" id="cek-dihitung"><input type="checkbox" name="dihitung" ${ditandai(d) ? 'checked' : ''}><span><b>Hitung di total saldo</b><br><span class="bantu">Hilangkan centang supaya isi dompet ini tidak masuk total saldo di dashboard, misalnya untuk investasi.</span></span></label>`, 'Simpan',
    async o => {
      const nama = o.nama.trim(); if (!nama) tolak('Nama harus diisi.');
      if (S.data.dompet.some(x => x.id !== d.id && x.nama.toLowerCase() === nama.toLowerCase())) tolak('Nama itu sudah dipakai.');
      if (o.saldo_awal > 1e12) tolak('Saldo awal terlalu besar.');
      await simpan('dompet', d.id, { nama, jenis: o.jenis, saldo_awal: o.saldo_awal, dihitung: !!o.dihitung, untuk: o.untuk === 'bebas' ? null : +o.untuk });
    }, { sukses: d.id ? 'Tersimpan' : 'Dompet dibuat', siap: f => {
      const atur = () => {
        const v = f.untuk.value;
        $('#cek-dihitung', f).hidden = v !== 'bebas';
        $('#info-untuk', f).textContent = v !== 'bebas' ? `Seluruh isi dompet ini otomatis mengisi ${v === '0' ? 'dana darurat' : 'tabungan itu'}, tanpa perlu setor lagi. Tidak masuk total saldo.`
          : S.data.tabungan.length ? 'Pilih tujuan kalau isi dompet ini sudah disisihkan.' : 'Tujuan tabungan muncul di sini setelah dibuat di halaman Tabungan.';
      };
      f.untuk.onchange = atur; atur();
    } });
}
function formPindah(dari) {
  const D = S.data.dompet; if (D.length < 2) return formDompet();
  dari = dompet(dari) ? dari : (dompet(S.dompetTerakhir) || D[0]).id;
  const opsi = D.map(d => [d.id, `${d.nama} (${rp(saldo(undefined, d.id))})`]);
  formulir('Pindah saldo', F.pilih('dari_id', 'Dari dompet', opsi, dari) + F.pilih('ke_id', 'Ke dompet', opsi, D.find(d => d.id !== dari).id)
    + F.uang('nominal', 'Jumlah', '', 'required', 'Misalnya tarik tunai di ATM, transfer ke rekening sendiri, atau isi saldo dompet digital. ' + (dompetLuar().length ? 'Total saldo hanya berubah kalau salah satu dompetnya tidak dihitung.' : 'Total saldo tidak berubah.'))
    + F.tanggal('tanggal', 'Tanggal', tglAwal()) + F.teks('catatan', 'Catatan', '', 'maxlength="200" placeholder="Boleh dikosongkan"'), 'Pindahkan',
    async o => {
      wajibUang(o.nominal); if (o.dari_id === o.ke_id) tolak('Pilih dua dompet yang berbeda.');
      await simpan('pindah', null, { dari_id: +o.dari_id, ke_id: +o.ke_id, nominal: o.nominal, tanggal: o.tanggal, catatan: o.catatan.trim() });
    }, { sukses: 'Saldo dipindahkan' });
}
function formHapusDompet(id) {
  const x = dompet(id), lain = S.data.dompet.filter(d => d.id !== id); if (!x) return;
  if (!lain.length) return toast('Dompet terakhir tidak bisa dihapus.');
  const n = jumlah(ARUS, k => S.data[k].filter(r => r.dompet_id === id).length) + S.data.pindah.filter(p => p.dari_id === id || p.ke_id === id).length;
  formulir('Hapus dompet?', `<p>Dompet “${esc(x.nama)}” akan dihapus. Saldo awalnya${n ? ` dan ${n} catatan di dalamnya` : ''} digabung ke dompet yang kamu pilih. ${dompetLuar().length ? 'Total saldo bisa berubah kalau salah satu dompetnya tidak dihitung.' : 'Total saldo tidak berubah.'}</p>`
    + F.pilih('ke', 'Gabungkan ke', lain.map(d => [d.id, d.nama]), lain[0].id), 'Hapus dompet',
    async o => { await hapusDompet(id, +o.ke); }, { bahaya: true, sukses: 'Dompet dihapus' });
}
function formHapus(k, id) {
  const x = S.data[k].find(r => r.id === id); if (!x) return;
  const teks = {
    transaksi: () => `Transaksi ${rp(x.nominal)} tanggal ${tgl(x.tanggal)} akan dihapus.`,
    tabungan: () => {
      const n = jumlah(S.data.mutasi.filter(m => m.tabungan_id === id && keSaldo(m)), m => m.tipe === 'setor' ? m.nominal : -m.nominal);
      return `“${esc(x.nama)}” dan seluruh riwayatnya akan dihapus. ${n > 0 ? `${rp(n)} yang disetor dari dompet kembali ke dompet asalnya.` : n < 0 ? `${rp(-n)} yang pernah ditarik ke dompet ikut dibatalkan.` : ''}${dompetUntuk(id).length ? ` Dompet ${esc(dompetUntuk(id).map(d => d.nama).join(', '))} tetap ada dan menjadi bebas dipakai.` : ''}`;
    },
    mutasi: () => `Riwayat ${x.tipe === 'setor' ? 'setoran' : 'penarikan'} ${rp(x.nominal)} akan dihapus.`,
    darurat: () => `Riwayat ${x.tipe === 'setor' ? 'setoran' : 'pemakaian'} ${rp(x.nominal)} akan dihapus.`,
    hutang: () => `Catatan “${esc(x.pihak)}” dan ${S.data.bayar.filter(b => b.hutang_id === id).length} pembayarannya akan dihapus. Saldo dihitung ulang seolah catatan ini tidak pernah ada.`,
    bayar: () => `Pembayaran ${rp(x.nominal)} tanggal ${tgl(x.tanggal)} akan dihapus.`,
    pindah: () => `Pindah saldo ${rp(x.nominal)} dari ${esc(namaDompet(x.dari_id))} ke ${esc(namaDompet(x.ke_id))} akan dihapus.`,
    kategori: () => { const n = S.data.transaksi.filter(t => t.kategori_id === id).length; return `Kategori “${esc(x.nama)}” akan dihapus. ${n ? `${n} transaksi di dalamnya tetap ada sebagai “Tanpa kategori”.` : ''}`; }
  }[k]();
  formulir('Hapus catatan?', `<p>${teks}</p>`, 'Hapus', async () => {
    if (k === 'mutasi' && x.tipe === 'setor' && potTabungan(x.tabungan_id) < x.nominal) tolak('Setoran ini sudah ikut ditarik. Hapus penarikannya dulu.');
    if (k === 'darurat' && x.tipe === 'setor' && potDarurat() < x.nominal) tolak('Setoran ini sudah ikut terpakai. Hapus pemakaiannya dulu.');
    await buang(k, id);
  }, { bahaya: true, sukses: 'Terhapus' });
}

function unduhCsv() {
  // Awalan ' mencegah Excel menjalankan catatan yang diawali = + - @ sebagai rumus.
  const sel = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+$/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const awal = S.periode === 'tahun' ? S.bulan.slice(0, 4) : S.bulan, D = S.data, cocok = x => x.tanggal.startsWith(awal);
  const dp = x => keSaldo(x) ? namaDompet(x.dompet_id) : '';
  const baris = [
    ...D.transaksi.filter(cocok).map(t => [t.tanggal, t.tipe === 'masuk' ? 'Pemasukan' : 'Pengeluaran', kategori(t.kategori_id)?.nama || 'Tanpa kategori', dp(t), t.nominal, t.catatan]),
    ...D.mutasi.filter(cocok).map(m => [m.tanggal, !keSaldo(m) ? 'Tabungan sebelumnya' : m.tipe === 'setor' ? 'Setor tabungan' : 'Tarik tabungan', D.tabungan.find(t => t.id === m.tabungan_id)?.nama, dp(m), m.nominal, m.catatan]),
    ...D.darurat.filter(cocok).map(m => [m.tanggal, m.tipe === 'setor' ? 'Setor dana darurat' : 'Pakai dana darurat', 'Dana darurat', dp(m), m.nominal, m.catatan]),
    ...D.hutang.filter(cocok).map(h => [h.tanggal, h.arah === 'hutang' ? 'Hutang baru' : 'Piutang baru', h.pihak, dp(h), h.nominal, h.catatan]),
    ...D.bayar.filter(cocok).map(b => { const h = D.hutang.find(x => x.id === b.hutang_id); return [b.tanggal, h?.arah === 'hutang' ? 'Bayar hutang' : 'Piutang kembali', h?.pihak, dp(b), b.nominal, b.catatan]; }),
    ...D.pindah.filter(cocok).map(p => [p.tanggal, 'Pindah saldo', `${namaDompet(p.dari_id)} ke ${namaDompet(p.ke_id)}`, '', p.nominal, p.catatan])
  ].sort((a, b) => a[0].localeCompare(b[0]));
  if (!baris.length) return toast('Belum ada catatan untuk diunduh.');
  const isi = '\ufeff' + [['Tanggal', 'Jenis', 'Kategori / nama', 'Dompet', 'Jumlah', 'Catatan'], ...baris].map(r => r.map(sel).join(';')).join('\r\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([isi], { type: 'text/csv' })), download: `money-plus-${awal}.csv` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- 6. AKSI ---------- */
const cari = (k, id) => S.data[k].find(x => x.id === id);
const AKSI = {
  bulan: e => { S.bulan = geserBulan(S.bulan, +e.n); S.batas = 100; gambarUlang(); $(`[data-act=bulan][data-n="${e.n}"]`)?.focus(); },
  'tx-baru': e => formTx({ tipe: e.tipe, dompet_id: +e.dompet || undefined }),
  'dompet-baru': () => formDompet(), 'dompet-ubah': e => formDompet(cari('dompet', +e.id)), 'dompet-hapus': e => formHapusDompet(+e.id), pindah: e => formPindah(+e.dari), 'tx-ubah': e => formTx(cari('transaksi', +e.id)),
  'tabungan-baru': () => formTabungan(), 'tabungan-ubah': e => formTabungan({ ...cari('tabungan', +e.id) }),
  'setor-cepat': () => S.data.tabungan.length ? formMutasi(S.data.tabungan[0].id, 'setor') : formTabungan(),
  mutasi: e => formMutasi(+e.id, e.tipe),
  'hutang-baru': e => formHutang({ arah: e.arah }), 'hutang-ubah': e => formHutang(cari('hutang', +e.id)), bayar: e => formBayar(cari('hutang', +e.id)),
  darurat: e => formDarurat(e.tipe), 'setor-semua': formSetorSemua,
  'anggaran-tabungan': () => formulir('Anggaran menabung', F.uang('n', 'Jumlah per bulan', S.data.profil.anggaran_tabungan, '', `Total untuk semua tujuan tabungan. Yang sudah dibagi: ${rp(jumlah(S.data.tabungan, t => t.setoran || 0))}.`), 'Simpan', async o => { if (o.n) wajibUang(o.n); S.data.profil = await db().profil({ anggaran_tabungan: o.n }); }),
  'darurat-atur': () => { const P = S.data.profil; formulir('Target dana darurat', F.pilih('bulan', 'Cukup untuk berapa lama?', [1, 2, 3, 4, 6, 9, 12, 24].map(n => [n, `${n} bulan biaya hidup`]), P.darurat_bulan) + F.uang('biaya', 'Biaya hidup per bulan', P.darurat_biaya, '', 'Kosongkan supaya dihitung dari rata-rata pengeluaran 3 bulan terakhir.') + F.uang('rencana', 'Rencana setoran per bulan', P.darurat_rencana, '', 'Boleh dikosongkan.'), 'Simpan', async o => { if (Math.max(o.biaya, o.rencana) > 1e12) tolak('Jumlahnya terlalu besar.'); S.data.profil = await db().profil({ darurat_bulan: +o.bulan, darurat_biaya: o.biaya, darurat_rencana: o.rencana }); }); },
  isi: e => { $('[name=nominal]', dlg).value = ribuan(e.n); },
  'kat-baru': e => formKategori({ tipe: e.tipe }), 'kat-ubah': e => formKategori(cari('kategori', +e.id)),
  batas: e => { const k = cari('kategori', +e.id); formulir(`Batas ${esc(k.nama)}`, F.uang('n', 'Batas per bulan', k.anggaran, '', 'Kosongkan untuk menghapus batas.'), 'Simpan', async o => { if (o.n) wajibUang(o.n, 'Batas'); await simpan('kategori', k.id, { anggaran: o.n || null }); }); },
  hapus: e => formHapus(e.k, +e.id),
  profil: () => formulir('Ubah profil', F.teks('nama', 'Nama', S.data.profil.nama, 'maxlength="80"') + '<p class="bantu">Saldo awal sekarang diatur per dompet di halaman Dompet.</p>', 'Simpan', async o => { S.data.profil = await db().profil({ nama: o.nama.trim() }); }),
  lebih: () => { S.batas += 100; $('#daftar').innerHTML = daftarTx(); },
  csv: unduhCsv, cetak: () => window.print(), tutup: () => dlg.close(),
  menu: () => { dlg.innerHTML = `<form class="isian" method="dialog"><div class="atas" style="margin:0"><h2 id="dlg-judul">Menu</h2><button class="ikon" aria-label="Tutup">${ikon('x')}</button></div><div class="menu">${menuHp(false).map(([k, t, i]) => `<a href="#${k}" data-act="tutup">${ikon(i)}${t}</a>`).join('')}<button type="button" data-act="keluar">${ikon('out')}Keluar</button></div></form>`; dlg.showModal(); },
  mata: (e, el) => { const i = el.previousElementSibling, buka = i.type === 'password'; i.type = buka ? 'text' : 'password'; el.setAttribute('aria-pressed', buka); },
  keluar: async () => { dlg.close(); if (!S.demo) try { await api('POST', 'keluar'); } catch (e) { return toast(pesanGalat(e)); } selesai(); },
  sandi: () => formulir('Ganti kata sandi', isianSandi('lama', 'Kata sandi sekarang', 'current-password') + isianSandi('baru', 'Kata sandi baru', 'new-password', 8), 'Ganti', async o => {
    const u = S.data.profil.username; await api('POST', 'sandi', { lama: await olahSandi(u, o.lama), baru: await olahSandi(u, o.baru) });
  }, { sukses: 'Kata sandi diganti' }),
  kode: () => formulir('Kode pemulihan baru', '<p>Kode lama langsung tidak berlaku setelah kode baru dibuat.</p>' + isianSandi('lama', 'Kata sandi sekarang', 'current-password'), 'Buat kode', async o => {
    const d = await api('POST', 'kode', { lama: await olahSandi(S.data.profil.username, o.lama) }); setTimeout(() => layarKode(d.kode, gambarUlang));
  }, { sukses: '' }),
  salin: async e => { try { await navigator.clipboard.writeText(e.teks); toast('Kode disalin'); } catch { toast('Tidak bisa menyalin. Tulis kodenya secara manual.'); } },
  'hapus-akun': () => formulir('Hapus akun?', '<p>Akun dan semua catatanmu dihapus permanen dan tidak bisa dikembalikan. Unduh CSV di halaman Laporan dulu kalau masih perlu datanya.</p>' + isianSandi('lama', 'Kata sandi', 'current-password') + F.teks('yakin', 'Ketik HAPUS untuk melanjutkan', '', 'required'), 'Hapus akun', async o => {
    if (o.yakin.trim().toUpperCase() !== 'HAPUS') tolak('Ketik HAPUS dulu.');
    await api('POST', 'hapus-akun', { lama: await olahSandi(S.data.profil.username, o.lama) }); selesai();
  }, { bahaya: true, sukses: 'Akun terhapus' }),
  demo: () => mulaiDemo(), layar: e => layarMasuk(e.ke), ulang: () => S.user ? masuk() : location.reload()
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  AKSI[el.dataset.act]?.(el.dataset, el);
});
const UBAH = {
  warna: async (v, d) => { try { await simpan('kategori', +d.id, { warna: v }); } catch (e) { toast(pesanGalat(e)); } gambarUlang(); },
  'saring-tipe': v => { S.saring.tipe = v; S.saring.kategori = ''; gambarUlang(); },
  'saring-kategori': v => { S.saring.kategori = v; gambarUlang(); },
  'saring-dompet': v => { S.saring.dompet = v; gambarUlang(); },
  'saring-semua': (v, d, el) => { S.saring.semua = el.checked; gambarUlang(); },
  dihitung: async (v, d, el) => { try { await simpan('dompet', +d.id, { dihitung: el.checked }); } catch (e) { toast(pesanGalat(e)); } gambarUlang(); $(`[data-ubah=dihitung][data-id="${d.id}"]`)?.focus(); },
  periode: v => { S.periode = v; gambarUlang(); $('[name=periode]:checked').focus(); }
};
document.addEventListener('change', e => { const d = e.target.dataset; if (d.ubah) UBAH[d.ubah](e.target.value, d, e.target); });
document.addEventListener('input', e => {
  const i = e.target;
  if (i.id === 'cari') { S.saring.teks = i.value; S.batas = 100; $('#daftar').innerHTML = daftarTx(); }
  if ('uang' in i.dataset) { // format ribuan sambil menjaga posisi kursor
    const kanan = i.value.slice(i.selectionStart).replace(/\D/g, '').length, n = i.value.replace(/\D/g, '').slice(0, 13);
    i.value = n ? ribuan(+n) : '';
    let p = i.value.length, s = kanan; while (p > 0 && s > 0) if (/\d/.test(i.value[--p])) s--;
    i.setSelectionRange(p, p);
  }
});
document.addEventListener('paste', e => { // "Rp1.500.000,00" -> 1.500.000
  const i = e.target; if (!i.dataset || !('uang' in i.dataset)) return;
  e.preventDefault(); const n = angkaDari(e.clipboardData.getData('text').trim().replace(/[.,]\d{1,2}$/, '')); i.value = n ? ribuan(n) : '';
});
dlg.addEventListener('click', e => { if (e.target === dlg && !$('input,select', dlg)) dlg.close(); });
window.addEventListener('hashchange', () => { if (!S.data.profil) return; S.batas = 100; gambarUlang(); scrollTo(0, 0); $('#isi').focus({ preventScroll: true }); });

/* ---------- 7. MASUK / DAFTAR ---------- */
const SRV = { siap: false, undangan: false, info: '' };
const isianSandi = (n, label, ac, min = 1) => `<label class="f">${label}<span class="sandi"><input type="password" name="${n}" autocomplete="${ac}" required minlength="${min}" maxlength="100"><button type="button" class="ikon" data-act="mata" aria-label="Tampilkan kata sandi" aria-pressed="false">${ikon('eye')}</button></span>${min > 1 ? `<span class="bantu">Minimal ${min} karakter.</span>` : ''}</label>`;
const isianUser = (bantu = '') => `<label class="f">Username<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="30" pattern="[A-Za-z0-9._]+" title="Huruf, angka, titik, atau garis bawah">${bantu ? `<span class="bantu">${bantu}</span>` : ''}</label>`;
const LAYAR = {
  masuk: { judul: 'Masuk ke Money+', isi: () => isianUser() + isianSandi('sandi', 'Kata sandi', 'current-password'), tombol: 'Masuk', kaki: `<button class="tautan" data-act="layar" data-ke="lupa">Lupa kata sandi?</button><p>Belum punya akun? <button class="tautan" data-act="layar" data-ke="daftar">Daftar</button></p>`,
    kirim: async o => { await api('POST', 'masuk', { username: o.username, kunci: await olahSandi(o.username, o.sandi) }); await masuk(); } },
  daftar: { judul: 'Buat akun', isi: () => `<label class="f">Nama<input name="nama" autocomplete="name" required maxlength="80"></label>` + isianUser('3 sampai 30 karakter: huruf, angka, titik, atau garis bawah.') + isianSandi('sandi', 'Kata sandi', 'new-password', 8) + (SRV.undangan ? F.teks('undangan', 'Kode undangan', '', 'required') : ''), tombol: 'Daftar', kaki: `<p>Sudah punya akun? <button class="tautan" data-act="layar" data-ke="masuk">Masuk</button></p>`,
    kirim: async o => { const d = await api('POST', 'daftar', { username: o.username, nama: o.nama, undangan: o.undangan, kunci: await olahSandi(o.username, o.sandi) }); layarKode(d.kode, masuk); } },
  lupa: { judul: 'Lupa kata sandi', isi: () => isianUser() + F.teks('kode', 'Kode pemulihan', '', 'required placeholder="XXXXX-XXXXX-XXXXX-XXXXX" autocapitalize="characters" spellcheck="false"') + isianSandi('sandi', 'Kata sandi baru', 'new-password', 8), tombol: 'Ganti kata sandi', kaki: `<p class="redup kecil">Kode pemulihan muncul saat kamu mendaftar. Kalau hilang, hubungi pengelola website.</p><button class="tautan" data-act="layar" data-ke="masuk">Kembali ke halaman masuk</button>`,
    kirim: async o => { const d = await api('POST', 'pulihkan', { username: o.username, kode: o.kode, kunci: await olahSandi(o.username, o.sandi) }); layarKode(d.kode, masuk); } }
};
const bingkai = isi => { $('#app').innerHTML = `<div class="masuk"><div class="kiri"><div class="kotak"><span class="merek"><svg><use href="#i-logo"/></svg>Money+</span>${isi}</div></div>
    <div class="kanan">${GAMBAR}<h2>Tahu ke mana uangmu pergi.</h2><p>Catat pemasukan, pengeluaran, tabungan, dana darurat, hutang, dan piutang di satu tempat.</p></div></div>`; };
function layarMasuk(k = 'masuk', info = '') {
  const L = LAYAR[k];
  document.title = `${L.judul.replace(' ke Money+', '')} | Money+`;
  bingkai(`<h1>${L.judul}</h1>${SRV.siap ? '' : `<div class="info">${esc(SRV.info)}</div>${btn('demo', 'Coba dengan data contoh', '', 'utama', '')}`}
    ${info ? `<div class="info" role="status">${esc(info)}</div>` : ''}
    <form class="isian"><fieldset ${SRV.siap ? '' : 'disabled'} class="isian" style="border:0;margin:0;padding:0">${L.isi()}<p class="galat" role="alert" hidden></p><button class="btn utama">${L.tombol}</button></fieldset></form>
    <div class="isian" style="gap:6px;justify-items:start">${L.kaki}</div>`);
  const f = $('form'), g = $('.galat', f);
  f.onsubmit = async e => {
    e.preventDefault(); const b = $('.btn.utama', f), o = Object.fromEntries(new FormData(f)); if (b.disabled) return;
    g.hidden = true; b.disabled = true; b.textContent = 'Sebentar…';
    try { await L.kirim(o); } catch (err) { g.textContent = pesanGalat(err); g.hidden = false; }
    b.disabled = false; b.textContent = L.tombol;
  };
}
// Kode pemulihan hanya ditampilkan sekali, jadi pengguna harus menyatakan sudah menyimpannya.
function layarKode(kode, lanjut) {
  document.title = 'Kode pemulihan | Money+';
  bingkai(`<h1>Simpan kode pemulihanmu</h1><p>Kode ini satu-satunya cara mengganti kata sandi kalau kamu lupa. Kode hanya muncul sekali, jadi catat atau simpan tangkapan layarnya sekarang.</p>
    <div class="kode">${esc(kode)}</div>${btn('salin', 'Salin kode', `data-teks="${esc(kode)}"`, '', 'copy')}
    <form class="isian"><label class="cek"><input type="checkbox" required>Kodenya sudah saya simpan</label><button class="btn utama">Lanjut</button></form>`);
  $('form').onsubmit = e => { e.preventDefault(); lanjut(); };
}

/* ---------- 8. MULAI ---------- */
async function masuk() {
  const saya = S.user = {}; S.demo = false; S.data = kosongkan();
  $('#app').innerHTML = '<p class="memuat">Memuat catatanmu…</p>';
  try {
    const d = await dbAwan.muat();
    if (S.user !== saya) return; // keburu keluar
    S.data = d; kerangka();
  } catch (e) {
    if (S.user !== saya || e.kode === 'SESI') return;
    $('#app').innerHTML = `<div class="memuat"><p class="galat" style="display:inline-block">${esc(pesanGalat(e))}</p><p style="margin-top:16px">${btn('ulang', 'Coba lagi', '', 'utama', '')} ${btn('keluar', 'Keluar', '', '', '')}</p></div>`;
  }
}
function selesai(info) {
  Object.assign(S, { user: null, demo: false, data: kosongkan(), bulan: hariIni().slice(0, 7), saring: saringAwal(), periode: 'bulan', dompetTerakhir: null });
  if (dlg.open) dlg.close();
  try { history.replaceState(null, '', location.pathname); } catch { /* pratinjau */ }
  layarMasuk('masuk', info);
}
async function mulaiDemo() { S.demo = true; S.user = {}; S.data = await dbDemo.muat(); kerangka(); }

(async function mulai() {
  if (window.MONEYPLUS_PRATINJAU) { SRV.info = 'Ini pratinjau tampilan. Masuk dan daftar baru aktif setelah Money+ dipasang di Cloudflare.'; return mulaiDemo(); }
  if (location.protocol === 'file:') SRV.info = 'Masuk dan daftar baru aktif setelah website ini dipasang di Cloudflare. Sementara itu, coba tampilannya dengan data contoh.';
  else try {
    const d = await api('GET', 'saya');
    SRV.siap = true; SRV.undangan = d.undangan;
    if (d.masuk) return masuk();
  } catch (e) { SRV.info = e.kode === 'DB' ? pesanGalat(e) : e.kode ? 'Masuk dan daftar hanya berfungsi di alamat Cloudflare, bukan di GitHub Pages.' : pesanGalat(e) + ' Muat ulang halaman untuk mencoba lagi.'; }
  layarMasuk();
})();

const dbFirebase = require('../config/firebase');

const kirimStatusRealtime = async ({
  kodePerangkat,
  nilaiSuhu,
  nilaiKelembaban,
  nilaiAsap,
  statusGerak,
  waktuBaca,
  statusSuhu,
  statusKelembaban,
  statusAsap,
  statusGerakLabel,
  pirNonaktifSampai,
  notifikasiTerakhir
}) => {
  const ref = dbFirebase.ref(`monitoring/${kodePerangkat}`);

  await ref.set({
    data_terkini: {
      nilai_suhu: Number(nilaiSuhu),
      nilai_kelembaban: Number(nilaiKelembaban),
      nilai_asap: Number(nilaiAsap),
      status_gerak: Number(statusGerak),
      waktu_baca: waktuBaca
    },
    status_sensor: {
      suhu: statusSuhu,
      kelembaban: statusKelembaban,
      asap: statusAsap,
      gerak: statusGerakLabel
    },
    status_runtime: {
      pir_nonaktif_sampai: pirNonaktifSampai || null
    },
    notifikasi_terakhir: notifikasiTerakhir || null
  });
};

module.exports = {
  kirimStatusRealtime
};
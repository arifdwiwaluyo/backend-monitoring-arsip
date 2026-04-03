const db = require("../config/db");

const simpanDataRfid = async (req, res) => {
  try {
    const { kode_perangkat, kode_pembaca, uid_kartu, waktu_tap } = req.body;

    if (!kode_perangkat || !kode_pembaca || !uid_kartu || !waktu_tap) {
      return res.status(400).json({
        status: "gagal",
        pesan: "Data RFID tidak lengkap",
      });
    }

    const [perangkatRows] = await db.execute(
      "SELECT id_perangkat FROM perangkat WHERE kode_perangkat = ? LIMIT 1",
      [kode_perangkat],
    );

    if (perangkatRows.length === 0) {
      return res.status(404).json({
        status: "gagal",
        pesan: "Perangkat tidak ditemukan",
      });
    }

    const [pembacaRows] = await db.execute(
      "SELECT id_pembaca, jenis_pembaca FROM pembaca_rfid WHERE kode_pembaca = ? LIMIT 1",
      [kode_pembaca],
    );

    if (pembacaRows.length === 0) {
      return res.status(404).json({
        status: "gagal",
        pesan: "Pembaca RFID tidak ditemukan",
      });
    }

    const [kartuRows] = await db.execute(
      "SELECT nama_pemilik, status_aktif FROM kartu_rfid WHERE uid_kartu = ? LIMIT 1",
      [uid_kartu],
    );

    const idPerangkat = perangkatRows[0].id_perangkat;
    const idPembaca = pembacaRows[0].id_pembaca;
    const jenisPembaca = pembacaRows[0].jenis_pembaca;

    let statusValid = 0;
    let namaPemilik = null;
    let keterangan = "Kartu tidak terdaftar atau tidak aktif";

    if (kartuRows.length > 0 && Number(kartuRows[0].status_aktif) === 1) {
      statusValid = 1;
      namaPemilik = kartuRows[0].nama_pemilik;
      keterangan = "Tap RFID valid";
    }

    await db.execute(
      `INSERT INTO log_rfid
      (id_perangkat, id_pembaca, uid_kartu, nama_pemilik, status_valid, waktu_tap, keterangan)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        idPerangkat,
        idPembaca,
        uid_kartu,
        namaPemilik,
        statusValid,
        waktu_tap,
        keterangan,
      ],
    );

    if (statusValid === 1) {
      if (jenisPembaca === "MASUK") {
        const [sesiTerbuka] = await db.execute(
          `SELECT id_sesi FROM sesi_akses
           WHERE uid_kartu = ? AND status_sesi = 'TERBUKA'
           ORDER BY id_sesi DESC
           LIMIT 1`,
          [uid_kartu],
        );

        if (sesiTerbuka.length === 0) {
          await db.execute(
            `INSERT INTO sesi_akses
            (uid_kartu, nama_pemilik, id_pembaca_masuk, waktu_masuk, status_sesi)
            VALUES (?, ?, ?, ?, 'TERBUKA')`,
            [uid_kartu, namaPemilik, idPembaca, waktu_tap],
          );
          keterangan = "Sesi masuk berhasil dibuat";
        } else {
          keterangan = "Masih ada sesi akses yang terbuka";
        }
      }

      if (jenisPembaca === "KELUAR") {
        const [sesiRows] = await db.execute(
          `SELECT id_sesi, waktu_masuk FROM sesi_akses
           WHERE uid_kartu = ? AND status_sesi = 'TERBUKA'
           ORDER BY id_sesi DESC
           LIMIT 1`,
          [uid_kartu],
        );

        if (sesiRows.length > 0) {
          const idSesi = sesiRows[0].id_sesi;

          await db.execute(
            `UPDATE sesi_akses
             SET
               id_pembaca_keluar = ?,
               waktu_keluar = ?,
               durasi_detik = TIMESTAMPDIFF(SECOND, waktu_masuk, ?),
               status_sesi = 'SELESAI'
             WHERE id_sesi = ?`,
            [idPembaca, waktu_tap, waktu_tap, idSesi],
          );

          keterangan = "Sesi keluar berhasil ditutup";
        } else {
          keterangan = "Tidak ada sesi terbuka untuk proses keluar";
        }
      }

      const [pengaturanRows] = await db.execute(
        `SELECT durasi_nonaktif_pir_setelah_rfid
         FROM pengaturan_sistem
         ORDER BY id_pengaturan DESC
         LIMIT 1`,
      );

      const durasiNonaktif =
        pengaturanRows.length > 0
          ? Number(pengaturanRows[0].durasi_nonaktif_pir_setelah_rfid)
          : 30;

      await db.execute(
        `UPDATE status_runtime_perangkat
         SET pir_nonaktif_sampai = DATE_ADD(?, INTERVAL ? SECOND)
         WHERE id_perangkat = ?`,
        [waktu_tap, durasiNonaktif, idPerangkat],
      );
    }

    return res.status(201).json({
      status: "berhasil",
      pesan: "Data RFID berhasil diproses",
      data: {
        uid_kartu,
        nama_pemilik: namaPemilik,
        status_valid: statusValid,
        jenis_pembaca: jenisPembaca,
        keterangan,
      },
    });
  } catch (error) {
    console.error("Error simpanDataRfid:", error);
    return res.status(500).json({
      status: "gagal",
      pesan: "Terjadi kesalahan pada server",
    });
  }
};

const getHistoryRfid = async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT
        uid_kartu,
        nama_pemilik,
        waktu_masuk,
        waktu_keluar,
        durasi_detik,
        status_sesi
      FROM sesi_akses
      ORDER BY waktu_masuk DESC
      LIMIT 50
    `);

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

module.exports = {
  simpanDataRfid,
  getHistoryRfid,
};

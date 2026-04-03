const db = require("../config/db");
const { kirimStatusRealtime } = require("../services/firebaseService");

const simpanDataSensor = async (req, res) => {
  try {
    const {
      kode_perangkat,
      nilai_suhu,
      nilai_kelembaban,
      nilai_asap,
      status_gerak,
      waktu_baca,
    } = req.body;

    if (
      !kode_perangkat ||
      nilai_suhu === undefined ||
      nilai_kelembaban === undefined ||
      nilai_asap === undefined ||
      status_gerak === undefined ||
      !waktu_baca
    ) {
      return res.status(400).json({
        status: "gagal",
        pesan: "Data sensor tidak lengkap",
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

    const idPerangkat = perangkatRows[0].id_perangkat;

    await db.execute(
      `INSERT INTO pembacaan_sensor
      (id_perangkat, nilai_suhu, nilai_kelembaban, nilai_asap, status_gerak, waktu_baca)
      VALUES (?, ?, ?, ?, ?, ?)`,
      [
        idPerangkat,
        nilai_suhu,
        nilai_kelembaban,
        nilai_asap,
        status_gerak,
        waktu_baca,
      ],
    );

    await db.execute(
      `UPDATE perangkat
       SET terakhir_aktif = ?
       WHERE id_perangkat = ?`,
      [waktu_baca, idPerangkat],
    );

    const [pengaturanRows] = await db.execute(
      `SELECT *
       FROM pengaturan_sistem
       ORDER BY id_pengaturan DESC
       LIMIT 1`,
    );

    if (pengaturanRows.length === 0) {
      return res.status(201).json({
        status: "berhasil",
        pesan:
          "Data sensor berhasil disimpan, tetapi pengaturan sistem belum tersedia",
      });
    }

    const pengaturan = pengaturanRows[0];

    const [runtimeRows] = await db.execute(
      `SELECT *
       FROM status_runtime_perangkat
       WHERE id_perangkat = ?
       LIMIT 1`,
      [idPerangkat],
    );

    const runtime = runtimeRows.length > 0 ? runtimeRows[0] : null;
    const notifikasiDibuat = [];

    const sudahLewatCooldown = (waktuTerakhir, jedaDetik) => {
      if (!waktuTerakhir) return true;
      const lastTime = new Date(waktuTerakhir).getTime();
      const nowTime = new Date(waktu_baca).getTime();
      return nowTime - lastTime >= jedaDetik * 1000;
    };

    if (
      Number(nilai_suhu) < Number(pengaturan.suhu_minimal) ||
      Number(nilai_suhu) > Number(pengaturan.suhu_maksimal)
    ) {
      const bolehKirim = sudahLewatCooldown(
        runtime?.notifikasi_suhu_terakhir,
        Number(pengaturan.jeda_notifikasi_suhu),
      );

      if (bolehKirim) {
        await db.execute(
          `INSERT INTO notifikasi_peringatan
          (id_perangkat, jenis_peringatan, tingkat_peringatan, judul_peringatan, isi_peringatan, nilai_pemicu, waktu_peringatan, status_peringatan)
          VALUES (?, 'SUHU', 'WASPADA', ?, ?, ?, ?, 'AKTIF')`,
          [
            idPerangkat,
            "Peringatan Suhu",
            `Nilai suhu ${nilai_suhu}°C berada di luar batas aman`,
            String(nilai_suhu),
            waktu_baca,
          ],
        );

        await db.execute(
          `UPDATE status_runtime_perangkat
           SET notifikasi_suhu_terakhir = ?
           WHERE id_perangkat = ?`,
          [waktu_baca, idPerangkat],
        );

        notifikasiDibuat.push("SUHU");
      }
    }

    if (
      Number(nilai_kelembaban) < Number(pengaturan.kelembaban_minimal) ||
      Number(nilai_kelembaban) > Number(pengaturan.kelembaban_maksimal)
    ) {
      const bolehKirim = sudahLewatCooldown(
        runtime?.notifikasi_kelembaban_terakhir,
        Number(pengaturan.jeda_notifikasi_kelembaban),
      );

      if (bolehKirim) {
        await db.execute(
          `INSERT INTO notifikasi_peringatan
          (id_perangkat, jenis_peringatan, tingkat_peringatan, judul_peringatan, isi_peringatan, nilai_pemicu, waktu_peringatan, status_peringatan)
          VALUES (?, 'KELEMBABAN', 'WASPADA', ?, ?, ?, ?, 'AKTIF')`,
          [
            idPerangkat,
            "Peringatan Kelembaban",
            `Nilai kelembaban ${nilai_kelembaban}% berada di luar batas aman`,
            String(nilai_kelembaban),
            waktu_baca,
          ],
        );

        await db.execute(
          `UPDATE status_runtime_perangkat
           SET notifikasi_kelembaban_terakhir = ?
           WHERE id_perangkat = ?`,
          [waktu_baca, idPerangkat],
        );

        notifikasiDibuat.push("KELEMBABAN");
      }
    }

    if (Number(nilai_asap) > Number(pengaturan.asap_maksimal)) {
      const bolehKirim = sudahLewatCooldown(
        runtime?.notifikasi_asap_terakhir,
        Number(pengaturan.jeda_notifikasi_asap),
      );

      if (bolehKirim) {
        await db.execute(
          `INSERT INTO notifikasi_peringatan
          (id_perangkat, jenis_peringatan, tingkat_peringatan, judul_peringatan, isi_peringatan, nilai_pemicu, waktu_peringatan, status_peringatan)
          VALUES (?, 'ASAP', 'BAHAYA', ?, ?, ?, ?, 'AKTIF')`,
          [
            idPerangkat,
            "Bahaya Asap",
            `Nilai asap ${nilai_asap} melebihi ambang aman`,
            String(nilai_asap),
            waktu_baca,
          ],
        );

        await db.execute(
          `UPDATE status_runtime_perangkat
           SET notifikasi_asap_terakhir = ?
           WHERE id_perangkat = ?`,
          [waktu_baca, idPerangkat],
        );

        notifikasiDibuat.push("ASAP");
      }
    }

    if (Number(status_gerak) === 1) {
      const pirNonaktifSampai = runtime?.pir_nonaktif_sampai
        ? new Date(runtime.pir_nonaktif_sampai).getTime()
        : null;
      const waktuSekarang = new Date(waktu_baca).getTime();

      const gerakSah =
        pirNonaktifSampai !== null && waktuSekarang <= pirNonaktifSampai;

      await db.execute(
        `INSERT INTO log_gerak
        (id_perangkat, waktu_gerak, batas_nonaktif_pir_sampai, status_gerak, keterangan)
        VALUES (?, ?, ?, ?, ?)`,
        [
          idPerangkat,
          waktu_baca,
          runtime?.pir_nonaktif_sampai || null,
          gerakSah ? "SAH" : "TIDAK_SAH",
          gerakSah
            ? "Gerakan terjadi saat PIR masih dinonaktifkan"
            : "Gerakan terjadi saat PIR aktif",
        ],
      );

      if (!gerakSah) {
        const bolehKirim = sudahLewatCooldown(
          runtime?.notifikasi_gerak_terakhir,
          Number(pengaturan.jeda_notifikasi_gerak),
        );

        if (bolehKirim) {
          await db.execute(
            `INSERT INTO notifikasi_peringatan
            (id_perangkat, jenis_peringatan, tingkat_peringatan, judul_peringatan, isi_peringatan, nilai_pemicu, waktu_peringatan, status_peringatan)
            VALUES (?, 'GERAK', 'WASPADA', ?, ?, ?, ?, 'AKTIF')`,
            [
              idPerangkat,
              "Peringatan Gerakan",
              "Terdeteksi gerakan saat PIR dalam kondisi aktif",
              "1",
              waktu_baca,
            ],
          );

          await db.execute(
            `UPDATE status_runtime_perangkat
             SET notifikasi_gerak_terakhir = ?
             WHERE id_perangkat = ?`,
            [waktu_baca, idPerangkat],
          );

          notifikasiDibuat.push("GERAK");
        }
      }
    }

    const statusSuhu =
      Number(nilai_suhu) < Number(pengaturan.suhu_minimal) ||
      Number(nilai_suhu) > Number(pengaturan.suhu_maksimal)
        ? "BAHAYA"
        : "AMAN";

    const statusKelembaban =
      Number(nilai_kelembaban) < Number(pengaturan.kelembaban_minimal) ||
      Number(nilai_kelembaban) > Number(pengaturan.kelembaban_maksimal)
        ? "BAHAYA"
        : "AMAN";

    const statusAsap =
      Number(nilai_asap) > Number(pengaturan.asap_maksimal) ? "BAHAYA" : "AMAN";

    const statusGerakLabel = Number(status_gerak) === 1 ? "TERDETEKSI" : "AMAN";

    let notifikasiTerakhir = null;
    if (notifikasiDibuat.length > 0) {
      const [notifRows] = await db.execute(
        `SELECT jenis_peringatan, judul_peringatan, isi_peringatan, waktu_peringatan
         FROM notifikasi_peringatan
         WHERE id_perangkat = ?
         ORDER BY id_notifikasi DESC
         LIMIT 1`,
        [idPerangkat],
      );

      if (notifRows.length > 0) {
        notifikasiTerakhir = {
          jenis: notifRows[0].jenis_peringatan,
          judul: notifRows[0].judul_peringatan,
          isi: notifRows[0].isi_peringatan,
          waktu: notifRows[0].waktu_peringatan,
        };
      }
    }

    const [runtimeBaruRows] = await db.execute(
      `SELECT pir_nonaktif_sampai
       FROM status_runtime_perangkat
       WHERE id_perangkat = ?
       LIMIT 1`,
      [idPerangkat],
    );

    const pirNonaktifSampai =
      runtimeBaruRows.length > 0
        ? runtimeBaruRows[0].pir_nonaktif_sampai
        : null;

    await kirimStatusRealtime({
      kodePerangkat: kode_perangkat,
      nilaiSuhu: nilai_suhu,
      nilaiKelembaban: nilai_kelembaban,
      nilaiAsap: nilai_asap,
      statusGerak: status_gerak,
      waktuBaca: waktu_baca,
      statusSuhu,
      statusKelembaban,
      statusAsap,
      statusGerakLabel,
      pirNonaktifSampai,
      notifikasiTerakhir,
    });

    return res.status(201).json({
      status: "berhasil",
      pesan: "Data sensor berhasil disimpan",
      notifikasi_dibuat: notifikasiDibuat,
    });
  } catch (error) {
    console.error("Error simpanDataSensor:", error);
    return res.status(500).json({
      status: "gagal",
      pesan: "Terjadi kesalahan pada server",
    });
  }
};

const getHistorySuhu = async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT nilai_suhu, waktu_baca
      FROM pembacaan_sensor
      ORDER BY waktu_baca DESC
      LIMIT 50
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

const getHistoryKelembaban = async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT nilai_kelembaban, waktu_baca
      FROM pembacaan_sensor
      ORDER BY waktu_baca DESC
      LIMIT 50
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

const getHistoryAsap = async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT nilai_asap, waktu_baca
      FROM pembacaan_sensor
      ORDER BY waktu_baca DESC
      LIMIT 50
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

const getHistoryGerak = async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT status_gerak, waktu_baca
      FROM pembacaan_sensor
      ORDER BY waktu_baca DESC
      LIMIT 50
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

module.exports = {
  simpanDataSensor,
  getHistorySuhu,
  getHistoryKelembaban,
  getHistoryAsap,
  getHistoryGerak,
};

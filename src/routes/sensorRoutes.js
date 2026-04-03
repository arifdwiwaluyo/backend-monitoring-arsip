const express = require("express");
const router = express.Router();
const sensorController = require("../controllers/sensorController");

router.post("/", sensorController.simpanDataSensor);
router.get("/history/suhu", sensorController.getHistorySuhu);
router.get("/history/kelembaban", sensorController.getHistoryKelembaban);
router.get("/history/asap", sensorController.getHistoryAsap);
router.get("/history/gerak", sensorController.getHistoryGerak);

module.exports = router;

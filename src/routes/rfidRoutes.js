const express = require("express");
const router = express.Router();
const rfidController = require("../controllers/rfidController");

router.post("/", rfidController.simpanDataRfid);
router.get("/history", rfidController.getHistoryRfid);

module.exports = router;

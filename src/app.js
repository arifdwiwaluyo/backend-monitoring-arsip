const express = require("express");
const cors = require("cors");

const sensorRoutes = require("./routes/sensorRoutes");
const rfidRoutes = require("./routes/rfidRoutes");

const app = express();
app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    status: "berhasil",
    pesan: "API Monitoring Arsip aktif",
  });
});

app.use("/api/sensor", sensorRoutes);
app.use("/api/rfid", rfidRoutes);

module.exports = app;



const admin = require("firebase-admin");

const kirimNotifKeToken = async ({ token, title, body, data = {} }) => {
  const message = {
    token,
    notification: {
      title,
      body,
    },
    data: Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, String(v)]),
    ),
  };

  return await admin.messaging().send(message);
};

module.exports = {
  kirimNotifKeToken,
};

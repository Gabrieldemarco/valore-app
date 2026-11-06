const nodemailer = require("nodemailer");
const t = nodemailer.createTransport({
  service: "gmail",
  auth: { user: "velsoie09@gmail.com", pass: "amekbgfulmqlxfcr" }
});
t.verify((err, ok) => {
  console.log(err ? "SMTP FAIL: " + err.message : "SMTP OK: " + ok);
  process.exit(err ? 1 : 0);
});

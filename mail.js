const nodemailer = require("nodemailer");

// ----- CHANGE THESE 3 LINES -----
const MAIL_USER = "";     // the Gmail that sends the email
const MAIL_PASS = "";          // the 16 letter App Password
const ADMIN_EMAIL = "";       // who receives the alert
// --------------------------------

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: MAIL_USER, pass: MAIL_PASS },
  // Needed on some university networks that use their own certificate
  tls: { rejectUnauthorized: false }
});

async function sendRequestEmail(request, availableUnits) {
  const urgent = request.urgent ? "URGENT: " : "";
  const subject = urgent + "Blood request: " + request.quantity + " unit(s) of " + request.bloodGroup;

  const text =
    "A new blood request was received.\n\n" +
    "Priority: " + (request.urgent ? "URGENT" : "Normal") + "\n" +
    "Hospital: " + request.hospital + "\n" +
    "Blood group: " + request.bloodGroup + "\n" +
    "Quantity: " + request.quantity + "\n" +
    "Time: " + request.createdAt.toLocaleString() + "\n\n" +
    "Units of " + request.bloodGroup + " available now: " + availableUnits + "\n" +
    (availableUnits < request.quantity ? "WARNING: Not enough stock for this request.\n" : "") +
    "\nOpen the dashboard to approve and issue the blood.";

  await transporter.sendMail({
    from: '"Blood Bank System" <' + MAIL_USER + ">",
    to: ADMIN_EMAIL,
    subject: subject,
    text: text,
    priority: request.urgent ? "high" : "normal"
  });
}

module.exports = { sendRequestEmail };
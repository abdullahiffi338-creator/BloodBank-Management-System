const { connectDB, client } = require("./db");

const groups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const cities = ["Lahore", "Karachi", "Islamabad", "Faisalabad", "Multan", "Peshawar"];
const firstNames = ["Ali", "Ahmed", "Usman", "Bilal", "Hamza", "Sara", "Ayesha", "Fatima", "Zainab", "Hina"];
const lastNames = ["Khan", "Malik", "Butt", "Sheikh", "Raza", "Iqbal", "Chaudhry", "Mirza"];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

async function main() {
  const db = await connectDB();

  // 10,000 donors
  const donors = [];
  for (let i = 0; i < 10000; i++) {
    donors.push({
      name: pick(firstNames) + " " + pick(lastNames),
      bloodGroup: pick(groups),
      age: 18 + Math.floor(Math.random() * 48),
      phone: "0300" + (1000000 + i),
      city: pick(cities)
    });
  }
  await db.collection("donors").insertMany(donors);

  // 10,000 blood units (one for each donor)
  const allDonors = await db.collection("donors").find().toArray();
  const units = allDonors.map((d) => ({
    donorId: d._id,
    bloodGroup: d.bloodGroup,
    status: Math.random() < 0.9 ? "available" : "issued",
    expiryDate: new Date(Date.now() + Math.random() * 42 * 24 * 60 * 60 * 1000)
  }));
  await db.collection("bloodUnits").insertMany(units);

  // Users for access control
  await db.collection("users").insertMany([
    { username: "admin", password: "admin123", role: "admin" },
    { username: "staff", password: "staff123", role: "staff" }
  ]);

  console.log("Seeded 10000 donors and 10000 blood units");
  await client.close();
}

main();
const express = require("express");
const { ObjectId } = require("mongodb");
const { connectDB, client } = require("./db");
const { sendRequestEmail } = require("./mail");

const app = express();
app.use(express.json());
app.use(express.static("public"));

let db;

// Wraps a route so an error sends a message instead of crashing the server
function safe(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  };
}

// ---------- Access control (Feature 7) ----------
const requireLogin = safe(async (req, res, next) => {
  const username = req.headers["username"];
  const user = username ? await db.collection("users").findOne({ username: username }) : null;
  if (!user) return res.status(401).json({ error: "Please login first" });
  req.user = user;
  next();
});

const requireAdmin = safe(async (req, res, next) => {
  const username = req.headers["username"];
  const user = username ? await db.collection("users").findOne({ username: username }) : null;
  if (!user || user.role !== "admin") {
    return res.status(403).json({ error: "DENIED: only admin can do this" });
  }
  req.user = user;
  next();
});

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------- Login ----------
app.post("/api/login", safe(async (req, res) => {
  const user = await db.collection("users").findOne({
    username: req.body.username,
    password: req.body.password
  });
  if (!user) return res.status(401).json({ error: "Wrong username or password" });
  res.json({ username: user.username, role: user.role });
}));

// ---------- Dashboard ----------
app.get("/api/summary", requireLogin, safe(async (req, res) => {
  const units = db.collection("bloodUnits");
  res.json({
    donors: await db.collection("donors").countDocuments(),
    available: await units.countDocuments({ status: "available" }),
    reserved: await units.countDocuments({ status: "reserved" }),
    issued: await units.countDocuments({ status: "issued" }),
    requests: await db.collection("requests").countDocuments()
  });
}));

// Feature 4: aggregation
app.get("/api/stock", requireLogin, safe(async (req, res) => {
  const result = await db.collection("bloodUnits").aggregate([
    { $match: { status: "available" } },
    { $group: { _id: "$bloodGroup", totalUnits: { $sum: 1 } } },
    { $sort: { totalUnits: -1 } }
  ]).toArray();
  res.json(result);
}));

// ---------- Donors ----------
// Feature 8: pagination + projection (+ search and filters)
app.get("/api/donors", requireLogin, safe(async (req, res) => {
  const page = Number(req.query.page) || 1;
  const limit = 10;
  const filter = {};
  if (req.query.bloodGroup) filter.bloodGroup = req.query.bloodGroup;
  if (req.query.city) filter.city = req.query.city;
  if (req.query.search) filter.name = { $regex: escapeRegex(req.query.search), $options: "i" };

  const total = await db.collection("donors").countDocuments(filter);
  const donors = await db.collection("donors")
    .find(filter, { projection: { name: 1, bloodGroup: 1, age: 1, city: 1, phone: 1 } })
    .sort({ _id: 1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .toArray();

  res.json({ donors: donors, total: total, page: page, totalPages: Math.ceil(total / limit) });
}));

// Feature 1: validation errors are shown here
app.post("/api/donors", requireLogin, async (req, res) => {
  try {
    await db.collection("donors").insertOne(req.body);
    res.json({ message: "Donor added" });
  } catch (err) {
    if (err.code === 121) {
      return res.status(400).json({ error: "Validation failed: all fields are required, blood group must be valid, age must be 18-65" });
    }
    if (err.code === 11000) {
      return res.status(400).json({ error: "This phone number already exists (unique index)" });
    }
    res.status(500).json({ error: err.message });
  }
});

// Feature 7: only admin can delete
app.delete("/api/donors/:id", requireAdmin, safe(async (req, res) => {
  await db.collection("donors").deleteOne({ _id: new ObjectId(req.params.id) });
  res.json({ message: "Donor deleted" });
}));

// ---------- Blood units ----------
app.get("/api/units", requireLogin, safe(async (req, res) => {
  const page = Number(req.query.page) || 1;
  const limit = 10;
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.bloodGroup) filter.bloodGroup = req.query.bloodGroup;

  const total = await db.collection("bloodUnits").countDocuments(filter);
  const units = await db.collection("bloodUnits")
    .find(filter, { projection: { donorId: 0 } })
    .sort({ _id: 1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .toArray();

  res.json({ units: units, total: total, page: page, totalPages: Math.ceil(total / limit) });
}));

// Feature 6: concurrency (the filter checks status in the same step)
app.post("/api/reserve/:id", requireLogin, safe(async (req, res) => {
  const user = (req.body || {}).user || req.user.username;
  const result = await db.collection("bloodUnits").updateOne(
    { _id: new ObjectId(req.params.id), status: "available" },
    { $set: { status: "reserved", reservedBy: user } }
  );
  if (result.modifiedCount === 1) {
    res.json({ message: "Reserved by " + user });
  } else {
    res.status(409).json({ error: "Already taken by someone else" });
  }
}));

// ---------- Requests and issuing blood ----------
app.get("/api/requests", requireLogin, safe(async (req, res) => {
  const list = await db.collection("requests").find().sort({ _id: -1 }).limit(10).toArray();
  res.json(list);
}));

// Feature 5: transaction
app.post("/api/issue", requireLogin, safe(async (req, res) => {
  const hospital = req.body.hospital;
  const bloodGroup = req.body.bloodGroup;
  const quantity = Number(req.body.quantity);
  const fail = req.body.fail;

  if (!hospital || !bloodGroup || !(quantity >= 1)) {
    return res.status(400).json({ message: "Enter hospital, blood group and quantity" });
  }

  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const units = await db.collection("bloodUnits")
        .find({ bloodGroup: bloodGroup, status: "available" }, { session })
        .limit(quantity)
        .toArray();

      if (units.length < quantity) {
        throw new Error("Not enough units available");
      }
      const ids = units.map((u) => u._id);

      await db.collection("bloodUnits").updateMany(
        { _id: { $in: ids } },
        { $set: { status: "issued" } },
        { session }
      );
      await db.collection("requests").insertOne(
        { hospital, bloodGroup, quantity, status: "approved", createdAt: new Date() },
        { session }
      );
      await db.collection("issues").insertOne(
        { hospital, unitIds: ids, issuedAt: new Date() },
        { session }
      );

      // Used to demonstrate a rollback
      if (fail) throw new Error("Simulated failure");
    });
    res.json({ message: "COMMITTED: " + quantity + " units of " + bloodGroup + " issued to " + hospital });
  } catch (err) {
    res.status(400).json({ message: "ROLLED BACK", error: err.message });
  } finally {
    await session.endSession();
  }
}));

// ---------- Performance (Features 2 and 3) ----------
app.get("/api/explain", requireLogin, safe(async (req, res) => {
  const info = await db.collection("bloodUnits")
    .find({ bloodGroup: "O+", status: "available" })
    .explain("executionStats");
  const usedIndex = JSON.stringify(info.queryPlanner.winningPlan).includes("IXSCAN");
  res.json({
    docsExamined: info.executionStats.totalDocsExamined,
    returned: info.executionStats.nReturned,
    timeMs: info.executionStats.executionTimeMillis,
    usedIndex: usedIndex
  });
}));

app.post("/api/index/create", requireLogin, safe(async (req, res) => {
  await db.collection("bloodUnits").createIndex({ bloodGroup: 1, status: 1 });
  res.json({ message: "Index created on bloodGroup + status" });
}));

app.post("/api/index/drop", requireLogin, safe(async (req, res) => {
  try {
    await db.collection("bloodUnits").dropIndex("bloodGroup_1_status_1");
    res.json({ message: "Index dropped" });
  } catch (err) {
    res.status(400).json({ error: "Index does not exist" });
  }
}));

// ---------- Bonus: natural language search (rule-based) ----------
app.get("/api/ai-search", requireLogin, safe(async (req, res) => {
  const text = (req.query.q || "").toUpperCase();
  const filter = {};

  // Blood group, e.g. "O+", "AB negative"
  const bg = text.match(/\b(AB|A|B|O)\s*(\+|-|POSITIVE|NEGATIVE)/);
  if (bg) {
    const sign = (bg[2] === "+" || bg[2] === "POSITIVE") ? "+" : "-";
    filter.bloodGroup = bg[1] + sign;
  }

  // City
  const cities = ["Lahore", "Karachi", "Islamabad", "Faisalabad", "Multan", "Peshawar"];
  cities.forEach((city) => {
    if (text.includes(city.toUpperCase())) filter.city = city;
  });

  // Age
  const older = text.match(/(OLDER THAN|OVER|ABOVE|GREATER THAN)\s*(\d+)/);
  const younger = text.match(/(YOUNGER THAN|UNDER|BELOW|LESS THAN)\s*(\d+)/);
  if (older) filter.age = { $gt: Number(older[2]) };
  if (younger) filter.age = Object.assign(filter.age || {}, { $lt: Number(younger[2]) });

  const donors = await db.collection("donors")
    .find(filter, { projection: { name: 1, bloodGroup: 1, age: 1, city: 1, phone: 1 } })
    .limit(20)
    .toArray();

  res.json({ filter: filter, donors: donors });
}));

// ---------- Public routes for the home page (no login) ----------
app.get("/api/public/stats", safe(async (req, res) => {
  const stock = await db.collection("bloodUnits").aggregate([
    { $match: { status: "available" } },
    { $group: { _id: "$bloodGroup", totalUnits: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]).toArray();
  const donors = await db.collection("donors").countDocuments();
  res.json({ donors: donors, stock: stock });
}));

app.post("/api/public/donor", async (req, res) => {
  try {
    const b = req.body;
    await db.collection("donors").insertOne({
      name: b.name, bloodGroup: b.bloodGroup, age: Number(b.age), phone: b.phone, city: b.city
    });
    res.json({ message: "Thank you! You are registered as a donor." });
  } catch (err) {
    if (err.code === 121) return res.status(400).json({ error: "Check your details: all fields are required and age must be 18-65" });
    if (err.code === 11000) return res.status(400).json({ error: "This phone number is already registered" });
    res.status(500).json({ error: err.message });
  }
});

// Blood request from the home page + email to the admin
app.post("/api/public/request", safe(async (req, res) => {
  const b = req.body;
  if (!b.hospital || !b.bloodGroup || !(Number(b.quantity) >= 1)) {
    return res.status(400).json({ error: "Please fill all fields" });
  }

  const request = {
    hospital: b.hospital,
    bloodGroup: b.bloodGroup,
    quantity: Number(b.quantity),
    urgent: b.urgent === true,
    status: "pending",
    createdAt: new Date()
  };

  // 1. Save the request in MongoDB
  await db.collection("requests").insertOne(request);

  // 2. Count the stock for this blood group
  const available = await db.collection("bloodUnits").countDocuments({
    bloodGroup: request.bloodGroup,
    status: "available"
  });

  // 3. Email the admin (the request stays saved even if the email fails)
  try {
    await sendRequestEmail(request, available);
    res.json({ message: "Request sent. The admin has been emailed." });
  } catch (err) {
    console.log("Email failed:", err.message);
    res.json({ message: "Request saved, but the email could not be sent." });
  }
}));

async function start() {
  db = await connectDB();
  app.listen(3000, () => console.log("Server running at http://localhost:3000"));
}

start();
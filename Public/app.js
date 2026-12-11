const GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const CITIES = ["Lahore", "Karachi", "Islamabad", "Faisalabad", "Multan", "Peshawar"];
const SECTIONS = ["dashboard", "donors", "units", "issue", "performance", "ai"];

let currentUser = null;
let donorPage = 1;
let unitPage = 1;

// ---------- Helper functions ----------
function val(id) {
  return document.getElementById(id).value.trim();
}

// Stops text from being treated as HTML
function esc(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function toast(message, type) {
  const box = document.getElementById("toast");
  box.textContent = message;
  box.className = "show " + (type || "ok");
  setTimeout(() => { box.className = ""; }, 3500);
}

// Sends a request to the backend API
async function api(url, method, body) {
  const options = { method: method || "GET", headers: { "Content-Type": "application/json" } };
  if (currentUser) options.headers["username"] = currentUser.username;
  if (body) options.body = JSON.stringify(body);

  try {
    const res = await fetch(url, options);
    const data = await res.json();
    return { ok: res.ok, data: data };
  } catch (err) {
    return { ok: false, data: { error: "Cannot reach the server" } };
  }
}

function fillOptions(id, list, firstText) {
  const select = document.getElementById(id);
  select.innerHTML = firstText ? '<option value="">' + firstText + "</option>" : "";
  list.forEach((item) => {
    select.innerHTML += '<option value="' + item + '">' + item + "</option>";
  });
}

function setPager(prefix, page, totalPages, total) {
  document.getElementById(prefix + "Info").textContent =
    "Page " + page + " of " + (totalPages || 1) + " (" + total + " records)";
  document.getElementById(prefix + "Prev").disabled = page <= 1;
  document.getElementById(prefix + "Next").disabled = page >= totalPages;
}

function formatDate(value) {
  return new Date(value).toLocaleDateString();
}

// ---------- Start ----------
fillOptions("dGroup", GROUPS);
fillOptions("fGroup", GROUPS, "All blood groups");
fillOptions("fCity", CITIES, "All cities");
fillOptions("uGroup", GROUPS, "All blood groups");
fillOptions("iGroup", GROUPS);

// ---------- Login ----------
async function login() {
  const result = await api("/api/login", "POST", {
    username: val("loginUser"),
    password: document.getElementById("loginPass").value
  });

  if (!result.ok) {
    document.getElementById("loginError").textContent = result.data.error;
    return;
  }

  currentUser = result.data;
  document.getElementById("loginError").textContent = "";
  document.getElementById("loginView").classList.add("hidden");
  document.getElementById("appView").classList.remove("hidden");
  document.getElementById("userInfo").textContent =
    "Logged in: " + currentUser.username + " (" + currentUser.role + ")";
  showSection("dashboard");
}

function logout() {
  currentUser = null;
  document.getElementById("appView").classList.add("hidden");
  document.getElementById("loginView").classList.remove("hidden");
}

// ---------- Pages ----------
function showSection(name) {
  SECTIONS.forEach((s) => {
    document.getElementById("sec-" + s).classList.toggle("hidden", s !== name);
    document.getElementById("nav-" + s).classList.toggle("active", s === name);
  });

  if (name === "dashboard") loadDashboard();
  if (name === "donors") loadDonors(1);
  if (name === "units") loadUnits(1);
  if (name === "issue") loadRequests();
}

// ---------- Dashboard ----------
function card(label, number) {
  return '<div class="card"><div class="num">' + number + '</div><div class="label">' + label + "</div></div>";
}

async function loadDashboard() {
  const summary = await api("/api/summary");
  if (summary.ok) {
    const d = summary.data;
    document.getElementById("summaryCards").innerHTML =
      card("Total donors", d.donors) +
      card("Available units", d.available) +
      card("Reserved units", d.reserved) +
      card("Issued units", d.issued) +
      card("Requests", d.requests);
  }

  const stock = await api("/api/stock");
  if (stock.ok) {
    const max = stock.data.length > 0 ? stock.data[0].totalUnits : 1;
    let html = "";
    stock.data.forEach((row) => {
      const width = Math.round((row.totalUnits / max) * 100);
      html += '<div class="bar-row"><span class="bar-label">' + esc(row._id) + "</span>" +
        '<div class="bar"><div class="bar-fill" style="width:' + width + '%"></div></div>' +
        "<span>" + row.totalUnits + "</span></div>";
    });
    document.getElementById("stockBars").innerHTML = html;
  }
}

// ---------- Donors ----------
async function loadDonors(page) {
  donorPage = page;
  const query =
    "page=" + page +
    "&search=" + encodeURIComponent(val("fSearch")) +
    "&bloodGroup=" + encodeURIComponent(val("fGroup")) +
    "&city=" + encodeURIComponent(val("fCity"));

  const result = await api("/api/donors?" + query);
  if (!result.ok) {
    toast(result.data.error, "error");
    return;
  }

  let html = "";
  result.data.donors.forEach((d) => {
    html += "<tr><td>" + esc(d.name) + "</td><td>" + esc(d.bloodGroup) + "</td><td>" + d.age +
      "</td><td>" + esc(d.city) + "</td><td>" + esc(d.phone) + "</td>" +
      '<td><button class="btn small danger" onclick="deleteDonor(\'' + d._id + '\')">Delete</button></td></tr>';
  });
  document.getElementById("donorRows").innerHTML = html || '<tr><td colspan="6">No donors found</td></tr>';
  setPager("donor", result.data.page, result.data.totalPages, result.data.total);
}

async function addDonor() {
  const result = await api("/api/donors", "POST", {
    name: val("dName"),
    bloodGroup: val("dGroup"),
    age: Number(val("dAge")),
    phone: val("dPhone"),
    city: val("dCity")
  });

  if (result.ok) {
    toast("Donor added");
    ["dName", "dAge", "dPhone", "dCity"].forEach((id) => { document.getElementById(id).value = ""; });
    loadDonors(1);
  } else {
    toast(result.data.error, "error");
  }
}

async function deleteDonor(id) {
  if (!confirm("Delete this donor?")) return;
  const result = await api("/api/donors/" + id, "DELETE");
  if (result.ok) {
    toast("Donor deleted");
    loadDonors(donorPage);
  } else {
    toast(result.data.error, "error");
  }
}

// ---------- Blood units ----------
async function loadUnits(page) {
  unitPage = page;
  const query =
    "page=" + page +
    "&status=" + encodeURIComponent(val("uStatus")) +
    "&bloodGroup=" + encodeURIComponent(val("uGroup"));

  const result = await api("/api/units?" + query);
  if (!result.ok) {
    toast(result.data.error, "error");
    return;
  }

  let html = "";
  result.data.units.forEach((u) => {
    const button = u.status === "available"
      ? '<button class="btn small" onclick="reserveUnit(\'' + u._id + '\')">Reserve</button>'
      : "-";
    html += "<tr><td>..." + String(u._id).slice(-6) + "</td><td>" + esc(u.bloodGroup) +
      '</td><td><span class="tag ' + u.status + '">' + u.status + "</span></td><td>" +
      formatDate(u.expiryDate) + "</td><td>" + esc(u.reservedBy || "-") + "</td><td>" + button + "</td></tr>";
  });
  document.getElementById("unitRows").innerHTML = html || '<tr><td colspan="6">No units found</td></tr>';
  setPager("unit", result.data.page, result.data.totalPages, result.data.total);
}

async function reserveUnit(id) {
  const result = await api("/api/reserve/" + id, "POST", { user: currentUser.username });
  if (result.ok) {
    toast(result.data.message);
  } else {
    toast(result.data.error, "error");
  }
  loadUnits(unitPage);
}

// Two users try to reserve the same unit at the same time
async function concurrencyTest() {
  const list = await api("/api/units?status=available&page=1");
  if (!list.ok || list.data.units.length === 0) {
    toast("No available units", "error");
    return;
  }

  const id = list.data.units[0]._id;
  const results = await Promise.all([
    api("/api/reserve/" + id, "POST", { user: "User A" }),
    api("/api/reserve/" + id, "POST", { user: "User B" })
  ]);

  const a = results[0].data.message || results[0].data.error;
  const b = results[1].data.message || results[1].data.error;
  document.getElementById("concResult").innerHTML =
    "<b>User A:</b> " + esc(a) + "<br><b>User B:</b> " + esc(b);
  loadUnits(unitPage);
}

// ---------- Issue blood (transaction) ----------
async function issueBlood() {
  const result = await api("/api/issue", "POST", {
    hospital: val("iHospital"),
    bloodGroup: val("iGroup"),
    quantity: Number(val("iQty")),
    fail: document.getElementById("iFail").checked
  });

  let message = result.data.message || result.data.error;
  if (result.data.error && result.data.message) message += " - " + result.data.error;
  document.getElementById("issueResult").textContent = message;
  toast(message, result.ok ? "ok" : "error");
  loadRequests();
}

async function loadRequests() {
  const result = await api("/api/requests");
  if (!result.ok) return;

  let html = "";
  result.data.forEach((r) => {
    html += "<tr><td>" + esc(r.hospital) + "</td><td>" + esc(r.bloodGroup) + "</td><td>" +
      r.quantity + "</td><td>" + esc(r.status) + "</td><td>" +
      (r.createdAt ? formatDate(r.createdAt) : "-") + "</td></tr>";
  });
  document.getElementById("requestRows").innerHTML = html || '<tr><td colspan="5">No requests yet</td></tr>';
}

// ---------- Performance ----------
async function runExplain() {
  const result = await api("/api/explain");
  if (!result.ok) {
    toast(result.data.error, "error");
    return;
  }

  const d = result.data;
  const scan = d.usedIndex ? "Index scan (IXSCAN)" : "Collection scan (COLLSCAN)";
  const row = "<tr><td>" + new Date().toLocaleTimeString() + "</td><td>" + d.docsExamined +
    "</td><td>" + d.returned + "</td><td>" + d.timeMs + "</td><td>" + scan + "</td></tr>";
  document.getElementById("explainRows").innerHTML = row + document.getElementById("explainRows").innerHTML;
}

async function createIndex() {
  const result = await api("/api/index/create", "POST", {});
  toast(result.data.message || result.data.error, result.ok ? "ok" : "error");
}

async function dropIndex() {
  const result = await api("/api/index/drop", "POST", {});
  toast(result.data.message || result.data.error, result.ok ? "ok" : "error");
}

// ---------- Smart search ----------
async function aiSearch() {
  const result = await api("/api/ai-search?q=" + encodeURIComponent(val("aiText")));
  if (!result.ok) {
    toast(result.data.error, "error");
    return;
  }

  document.getElementById("aiFilter").textContent =
    "db.donors.find(" + JSON.stringify(result.data.filter) + ")";

  let html = "";
  result.data.donors.forEach((d) => {
    html += "<tr><td>" + esc(d.name) + "</td><td>" + esc(d.bloodGroup) + "</td><td>" + d.age +
      "</td><td>" + esc(d.city) + "</td><td>" + esc(d.phone) + "</td></tr>";
  });
  document.getElementById("aiRows").innerHTML = html || '<tr><td colspan="5">No donors found</td></tr>';
}
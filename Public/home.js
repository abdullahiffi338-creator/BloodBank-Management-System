const GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

function fillGroups(id) {
  document.getElementById(id).innerHTML = GROUPS.map((g) => "<option>" + g + "</option>").join("");
}
fillGroups("dGroup");
fillGroups("rGroup");

function openModal(id) { document.getElementById(id).classList.add("open"); }
function closeModal(id) { document.getElementById(id).classList.remove("open"); }

function val(id) { return document.getElementById(id).value.trim(); }

// Sends a POST request and shows the reply message
async function post(url, body, msgId) {
  const box = document.getElementById(msgId);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    box.textContent = data.message || data.error;
    box.className = "msg " + (res.ok ? "ok" : "bad");
    return res.ok;
  } catch (err) {
    box.textContent = "Cannot reach the server";
    box.className = "msg bad";
    return false;
  }
}

async function submitDonor() {
  const ok = await post("/api/public/donor", {
    name: val("dName"), bloodGroup: val("dGroup"), age: val("dAge"),
    phone: val("dPhone"), city: val("dCity")
  }, "dMsg");
  if (ok) loadStats();
}

async function submitRequest() {
  await post("/api/public/request", {
    hospital: val("rHospital"),
    bloodGroup: val("rGroup"),
    quantity: val("rQty"),
    urgent: document.getElementById("rUrgent").checked
  }, "rMsg");
}

// Live numbers from the database
async function loadStats() {
  try {
    const res = await fetch("/api/public/stats");
    const data = await res.json();
    document.getElementById("phoneDonors").textContent = data.donors + " registered donors";
    let tiles = "";
    let mini = "";
    data.stock.forEach((s) => {
      tiles += '<div class="tile"><div class="num">' + s.totalUnits + "</div><div>" + s._id + "</div></div>";
      mini += "<span>" + s._id + ": " + s.totalUnits + "</span>";
    });
    document.getElementById("tiles").innerHTML = tiles;
    document.getElementById("phoneStock").innerHTML = mini;
  } catch (err) {
    console.log(err);
  }
}

loadStats();
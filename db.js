const { MongoClient } = require("mongodb");

const client = new MongoClient("mongodb://localhost:27017/?replicaSet=rs0");

async function connectDB() {
  await client.connect();
  return client.db("bloodbank");
}

module.exports = { connectDB, client };
const { MongoClient } = require("mongodb");

async function main() {
  const client = new MongoClient("mongodb://localhost:27017/?directConnection=true");
  await client.connect();
  const result = await client.db("admin").command({
    replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: "localhost:27017" }] }
  });
  console.log(result);
  await client.close();
}

main();
const { connectDB, client } = require("./db");

async function main() {
  const db = await connectDB();

  // Start fresh each time
  await db.dropDatabase();

  // Feature 1: validation
  await db.createCollection("donors", {
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["name", "bloodGroup", "age", "phone", "city"],
        properties: {
          name: { bsonType: "string" },
          bloodGroup: { enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
          age: { bsonType: "number", minimum: 18, maximum: 65 },
          phone: { bsonType: "string" },
          city: { bsonType: "string" }
        }
      }
    }
  });

  await db.createCollection("bloodUnits", {
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["bloodGroup", "status", "expiryDate"],
        properties: {
          bloodGroup: { enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
          status: { enum: ["available", "reserved", "issued"] },
          expiryDate: { bsonType: "date" }
        }
      }
    }
  });

  await db.createCollection("requests");
  await db.createCollection("issues");
  await db.createCollection("users");

  // Feature 2: indexes
  await db.collection("donors").createIndex({ bloodGroup: 1 });
  await db.collection("donors").createIndex({ phone: 1 }, { unique: true });

  console.log("Setup done");
  await client.close();
}

main();
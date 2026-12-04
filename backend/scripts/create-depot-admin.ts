import "dotenv/config";
import { createDepot, createDepotAdmin } from "../src/services/depots.js";

const email = process.argv[2]?.trim().toLowerCase();
const password = process.argv[3];
const name = process.argv[4]?.trim() || "Depot Admin";

if (!email || !password || password.length < 6) {
  console.error('Usage: npm run create:depot-admin -- you@email.com "your password" "Depot Admin"');
  process.exit(1);
}

const stamp = Date.now().toString(36).toUpperCase();
const depot = await createDepot({
  depotName: "Depot A",
  depotCode: `DEP-${stamp}`,
  state: "Telangana",
  district: "Hyderabad",
  mandal: "Local",
  address: "Depot office",
  contactPerson: name,
  contactNumber: "9000000000",
  officialEmail: email,
  status: "active",
});

await createDepotAdmin(depot.id, { name, email, password });
console.log(`Depot login created for ${email}. Sign in at http://localhost:8080/login`);

import "dotenv/config";
import { getDb } from "../src/config/firestore.js";
import { assignShops } from "../src/services/depots.js";

const depotArg = process.argv[2]?.trim();
const shopIds = process.argv.slice(3).map((id) => id.trim()).filter(Boolean);

if (!depotArg || shopIds.length === 0) {
  console.error("Usage: npm run assign-shop -- <depotId-or-code> <shopId> [moreShopIds]");
  process.exit(1);
}

const direct = await getDb().collection("depots").doc(depotArg).get();
const match = direct.exists
  ? direct
  : (await getDb().collection("depots").where("depotCode", "==", depotArg.toUpperCase()).limit(1).get()).docs[0];

if (!match?.exists) {
  console.error(`No depot found for ${depotArg}`);
  process.exit(1);
}

const result = await assignShops(match.id, shopIds);
console.log(`Assigned ${result.assigned.join(", ")} to depot ${match.id}.`);

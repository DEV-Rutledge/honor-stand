/**
 * Applies pending schema migrations. Used by `npm run db:migrate`.
 * The app also migrates automatically on the first database request.
 */
import { getDb } from "../src/db/index";

const db = await getDb();
await db.query("select 1");
console.log("Database is ready and migrations are applied.");

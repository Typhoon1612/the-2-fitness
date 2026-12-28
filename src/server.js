import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";
import { deleteUnusedPhotos } from "./routes/photos.js";

const config = loadConfig();
const db = await openDatabase(config);
await deleteUnusedPhotos(db);

const server = createApp(db, config).listen(config.port, config.host, (error) => {
  if (error) {
    console.error(`Could not start on port ${config.port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`Our Fitness is running at http://localhost:${config.port}`);
  console.log(`Database: ${config.databaseUrl ? "PostgreSQL server" : `${config.dataDir} folder`}`);
  if (!config.signupCode) console.log("SIGNUP_CODE is not set, so accounts cannot be created yet. See README.md.");
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server.close();
  server.closeAllConnections();
  await db.close();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

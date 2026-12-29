// Local-only dev server: serves web/ and runs the API in-process against the in-memory sample wedding.
// No Supabase, no network, nothing to install. Stop with Ctrl+C.
import { createNodeServer } from "../server/node-server.mjs";
import { createApp } from "../worker/src/app.ts";
import { MemoryStore, sampleFixture, TOKENS } from "../worker/src/memory-store.ts";

const PORT = Number(process.env.PORT ?? 8787);
const ORIGIN = `http://localhost:${PORT}`;
const app = createApp({ store: new MemoryStore(sampleFixture()), env: { ALLOWED_ORIGINS: `${ORIGIN},http://127.0.0.1:${PORT}` }, databaseConfigured: false });

createNodeServer({ app, offline: Boolean(process.env.OFFLINE) }).listen(PORT, () => {
  console.log(`pelliverse dev server on ${ORIGIN} (in-memory sample data)`);
  console.log(`  sample invitation: ${ORIGIN}/`);
  console.log(`  make your own:     ${ORIGIN}/make.html`);
  for (const [name, tok] of Object.entries(TOKENS)) console.log(`  guest (${name}):  ${ORIGIN}/?i=${tok}`);
});

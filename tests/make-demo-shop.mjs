// Rebuilds assets/demo/shop.json from the demo SQL. Run after changing schema.sql, starter.sql or demo.sql.
import { readFileSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { join } from 'node:path';
const { PGlite } = await import(pathToFileURL(join(process.env.PGLITE_DIR, 'node_modules/@electric-sql/pglite/dist/index.js')));
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'); const db = new PGlite();
await db.exec(['assets/js/demo-auth.sql', 'supabase/schema.sql', 'supabase/starter.sql', 'supabase/demo.sql'].map(read).join('\n'));
writeFileSync(new URL('../assets/demo/shop.json', import.meta.url), JSON.stringify((await db.query('select shop_data() r')).rows[0].r));

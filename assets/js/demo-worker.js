import { PGlite } from './pglite/index.js';
import { worker } from './pglite/worker/index.js';

const read = async (path) => {
  const r = await fetch(new URL(path, import.meta.url));
  if (!r.ok) throw new Error('demo file missing: ' + path);
  return r.text();
};

worker({
  async init({ dataDir }) {
    const db = new PGlite(dataDir, { relaxedDurability: true });
    const { rows } = await db.query(`select to_regclass('public.ad_spend') is not null as ready`);
    if (!rows[0].ready) {
      const parts = await Promise.all(['demo-auth.sql', '../../supabase/schema.sql', '../../supabase/starter.sql', '../../supabase/demo.sql'].map(read));
      await db.exec(`begin; ${parts.join('\n')};
        insert into profiles values ('00000000-0000-0000-0000-000000000001','owner','Agence'), ('00000000-0000-0000-0000-000000000002','client','Boutique'); commit;`);
    }
    return db;
  },
});

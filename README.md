# Tandif House Kamar

Cash-on-delivery shop (Arabic and French), household pack calculator, monthly packs, and a dashboard for the shop and the agency. Static files, no build step, hosted on GitHub Pages.

| Page | For |
|---|---|
| `index.html` | Customers |
| `gestion.html` | Shop team: orders, subscriptions, stock, products, returns, customers |
| `agence.html` | Agency: the same, plus results, ads, templates and settings. A shop account is refused here |

**It is in demo mode** until `assets/js/config.js` is filled in: products, prices and history are invented, and the whole database runs inside the visitor's browser. No order reaches anyone.

## Run it locally

`python -m http.server 8080`, then open http://localhost:8080

## Go live

1. Create a Supabase project. In SQL Editor run `supabase/schema.sql`, then `starter.sql`, then `storage.sql`. Never run `demo.sql` there.
2. In Authentication, turn off public sign-ups and add two users: the shop and the agency.
3. Give each one a role in SQL Editor:
   ```sql
   insert into profiles (user_id, role, name) select id, 'owner', 'Agence' from auth.users where email = 'AGENCY EMAIL';
   insert into profiles (user_id, role, name) select id, 'client', 'Boutique' from auth.users where email = 'SHOP EMAIL';
   ```
4. Put the project URL and the **publishable** key in `assets/js/config.js`. Never a secret or service key.
5. Sign in on `agence.html`, add or import the real products, create the packs, set the delivery fee.
6. Place one test order, take it through to delivered, then cancel its subscription.
7. Remove the `robots` line from `index.html` and push.

Check the Supabase plan limits and backups before relying on it.

## Tests

They need `@electric-sql/pglite` 0.3.7 installed in some folder:

```
PGLITE_DIR=<that folder> node --test tests/db.test.mjs
node --test tests/plan.test.mjs
```

After changing any file in `supabase/`, run `PGLITE_DIR=<that folder> node tests/make-demo-shop.mjs` and raise `VERSION` in `assets/js/api.js` so browsers rebuild the demo.

`assets/js/pglite/` is PGlite (Apache 2.0), used only by the demo. Fonts are under the SIL Open Font License.

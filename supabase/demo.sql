-- DEMO ONLY. Invented generic products, prices, orders and ad spend. Never run this on the real shop.
update settings set demo = true;
insert into products (slug, category_id, name_fr, name_ar, desc_fr, desc_ar, size, image, price, cost, low_stock, usage_key, uses_per_unit) values
 ('lessive-liquide-2l','linge','Lessive liquide','سائل غسيل الملابس','Pour le linge blanc et de couleur. En machine ou à la main.','للملابس البيضاء والملونة، في الغسالة أو باليد.','2 L','jug-blue',45,31,8,'laundry',26),
 ('lessive-liquide-5l','linge','Lessive liquide, grand format','سائل غسيل الملابس، حجم كبير','Le grand format pour les familles qui lavent souvent.','الحجم الكبير للعائلات اللي كتغسل بزاف.','5 L','jug-navy',95,68,6,'laundry',66),
 ('adoucissant-2l','linge','Adoucissant','منعم الملابس','À ajouter au dernier rinçage.','يضاف في آخر شطف.','2 L','jug-cyan',38,26,8,'softener',50),
 ('liquide-vaisselle-1l','vaisselle','Liquide vaisselle','سائل غسيل المواعن','Pour la vaisselle à la main.','لغسيل المواعن باليد.','1 L','bottle-cyan',18,11,10,'dish',60),
 ('eponges-x4','vaisselle','Éponges','إسفنج','Une face douce, une face qui gratte.','وجه رطب ووجه كيحك.','× 4','sponge',12,6,10,'sponge',4),
 ('nettoyant-sol-1l','sols','Nettoyant sol','منظف الأرضية','À diluer dans un seau d''eau.','يخفف في سطل ديال الما.','1 L','bottle-blue',22,14,8,'floor',20),
 ('spray-cuisine-750','sols','Spray dégraissant cuisine','بخاخ مزيل الدهون','Vaporiser, laisser agir puis essuyer.','رشوه، خليوه شوية ومسحوه.','750 ml','spray-blue',25,16,6,'kitchen',30),
 ('spray-vitres-500','sols','Spray vitres','بخاخ الزجاج','Pour les vitres et les miroirs.','للزجاج والمرايات.','500 ml','spray-cyan',17,10,6,'',0),
 ('gel-wc-750','salle-de-bain','Gel WC','جل منظف المرحاض','Appliquer sous le rebord, laisser agir puis brosser.','ديروه تحت الحافة، خليوه شوية وحكوا بالفرشاة.','750 ml','wc',19,12,6,'bathroom',15),
 ('sacs-poubelle-x30','accessoires','Sacs poubelle','أكياس الزبل','Rouleau de 30 sacs.','رولو فيه 30 كيس.','30 × 30 L','bags',20,12,10,'bags',30),
 ('savon-mains-500','hygiene','Savon liquide mains','صابون سائل لليدين','Flacon avec pompe.','قارورة بمضخة.','500 ml','pump',16,9,8,'hands',300),
 ('chiffons-x3','accessoires','Chiffons microfibre','فوط ميكروفيبر','Lavables et réutilisables.','كيتغسلو وكيتعاودو يتستعملو.','× 3','cloth',24,14,5,'',0);
insert into products (slug, kind, category_id, name_fr, name_ar, desc_fr, desc_ar, size, image, price) values
 ('pack-couple','pack',null,'Pack essentiel','الباك الأساسي','L''essentiel du mois pour un petit foyer.','الأساسي ديال الشهر لدار صغيرة.','','pack',95),
 ('pack-famille','pack',null,'Pack famille','باك العائلة','Linge, vaisselle, sols et salle de bain pour un mois.','الغسيل، المواعن، الأرضية والحمام لمدة شهر.','','pack',129),
 ('pack-grande-famille','pack',null,'Pack grande famille','باك العائلة الكبيرة','Les grands formats pour un foyer nombreux.','الأحجام الكبيرة لدار عامرة.','','pack',229);
insert into pack_items select k.id, c.id, v.qty from (values
 ('pack-couple','lessive-liquide-2l',1),('pack-couple','liquide-vaisselle-1l',1),('pack-couple','nettoyant-sol-1l',1),('pack-couple','gel-wc-750',1),
 ('pack-famille','lessive-liquide-2l',1),('pack-famille','liquide-vaisselle-1l',2),('pack-famille','nettoyant-sol-1l',1),('pack-famille','gel-wc-750',1),('pack-famille','sacs-poubelle-x30',1),
 ('pack-grande-famille','lessive-liquide-5l',1),('pack-grande-famille','liquide-vaisselle-1l',3),('pack-grande-famille','nettoyant-sol-1l',2),('pack-grande-famille','gel-wc-750',2),('pack-grande-famille','sacs-poubelle-x30',1)
) v(p, i, qty) join products k on k.slug = v.p join products c on c.slug = v.i;
select move_stock(id, case slug when 'gel-wc-750' then 24 when 'chiffons-x3' then 4 else 60 end, 'delivery', 'Stock de démo') from products where kind = 'product';

-- 24 days of invented activity so both dashboards have something to show.
do $$
declare n int; o bigint; t numeric; prod bigint; st text; src text[];
begin
  for n in 1..24 loop
    src := (array[array['facebook','Demo pack famille'], array['instagram','Demo quiz'], array['','']])[1 + n % 3 : 1 + n % 3];
    insert into orders (request_key, name, phone, city, address, lang, subtotal, source, campaign, created_at)
      values (gen_random_uuid(), 'Client démo ' || (1 + n % 15), '06000000' || lpad((1 + n % 15)::text, 2, '0'), 'Casablanca', 'Adresse de démonstration', 'fr', 0,
        src[1][1], src[1][2], now() - make_interval(days => 25 - n)) returning id into o;
    select id into prod from products where slug = (array['pack-famille','lessive-liquide-2l','pack-couple','liquide-vaisselle-1l'])[1 + n % 4];
    t := add_items(o, jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1), jsonb_build_object('product_id', (select id from products where slug = 'eponges-x4'), 'qty', 1)));
    st := case when n > 21 then 'new' when n > 19 then 'confirmed' when n > 17 then 'shipped' when n % 7 = 0 then 'refused' else 'delivered' end;
    update orders set subtotal = t, status = st, delivered_at = case when st = 'delivered' then created_at + interval '2 days' end where id = o;
  end loop;
end $$;
insert into subscriptions (name, phone, city, address, lang, items, next_date)
  select 'Client démo ' || g, '06000000' || lpad(g::text, 2, '0'), 'Casablanca', 'Adresse de démonstration', case when g = 2 then 'ar' else 'fr' end,
    jsonb_build_array(jsonb_build_object('product_id', (select id from products where slug = 'pack-famille'), 'qty', 1, 'every', 1)), current_date + (g * 3 - 4)
  from generate_series(1, 4) g;
insert into ad_spend (day, platform, campaign, amount)
  select current_date - g, case when g % 2 = 0 then 'facebook' else 'instagram' end, case when g % 2 = 0 then 'Demo pack famille' else 'Demo quiz' end, 30 + (g * 7) % 25 from generate_series(1, 20) g;

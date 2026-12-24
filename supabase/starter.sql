-- Categories and product templates. Run after schema.sql. Contains no demo data.
insert into categories (id, name_fr, name_ar, sort) values
  ('linge', 'Linge', 'الغسيل', 1),
  ('vaisselle', 'Vaisselle', 'المواعن', 2),
  ('sols', 'Sols & surfaces', 'الأرضية والأسطح', 3),
  ('salle-de-bain', 'Salle de bain', 'الحمام', 4),
  ('accessoires', 'Accessoires', 'اللوازم', 5),
  ('hygiene', 'Hygiène & beauté', 'النظافة والجمال', 6);

insert into templates (name, data) values
  ('Lessive liquide', '{"category_id":"linge","usage_key":"laundry","uses_per_unit":40,"low_stock":8,"name_fr":"Lessive liquide","name_ar":"سائل غسيل الملابس","desc_fr":"Pour le linge blanc et de couleur. En machine ou à la main.","desc_ar":"للملابس البيضاء والملونة، في الغسالة أو باليد."}'),
  ('Adoucissant', '{"category_id":"linge","usage_key":"softener","uses_per_unit":40,"low_stock":8,"name_fr":"Adoucissant","name_ar":"منعم الملابس","desc_fr":"À ajouter au dernier rinçage.","desc_ar":"يضاف في آخر شطف."}'),
  ('Liquide vaisselle', '{"category_id":"vaisselle","usage_key":"dish","uses_per_unit":60,"low_stock":10,"name_fr":"Liquide vaisselle","name_ar":"سائل غسيل المواعن","desc_fr":"Pour la vaisselle à la main.","desc_ar":"لغسيل المواعن باليد."}'),
  ('Nettoyant sol', '{"category_id":"sols","usage_key":"floor","uses_per_unit":20,"low_stock":8,"name_fr":"Nettoyant sol","name_ar":"منظف الأرضية","desc_fr":"À diluer dans un seau d''eau.","desc_ar":"يخفف في سطل ديال الما."}'),
  ('Spray cuisine / vitres', '{"category_id":"sols","usage_key":"kitchen","uses_per_unit":30,"low_stock":6,"name_fr":"Spray cuisine","name_ar":"بخاخ المطبخ","desc_fr":"Vaporiser, laisser agir puis essuyer.","desc_ar":"رشوه، خليوه شوية ومسحوه."}'),
  ('Nettoyant WC', '{"category_id":"salle-de-bain","usage_key":"bathroom","uses_per_unit":15,"low_stock":6,"name_fr":"Gel WC","name_ar":"جل منظف المرحاض","desc_fr":"Appliquer sous le rebord, laisser agir puis brosser.","desc_ar":"ديروه تحت الحافة، خليوه شوية وحكوا بالفرشاة."}'),
  ('Accessoire', '{"category_id":"accessoires","usage_key":"","uses_per_unit":0,"low_stock":10}'),
  ('Cosmétique', '{"category_id":"hygiene","usage_key":"","uses_per_unit":0,"low_stock":5}');

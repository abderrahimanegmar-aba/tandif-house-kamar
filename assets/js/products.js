/*
 * TANDIF HOUSE KAMAR — catalogue data
 * ------------------------------------------------------------------
 * This is the ONLY file to edit when products or prices change.
 *
 * price: a number in dirhams (e.g. 59) — or null to show "السعر عند الطلب".
 *        When every item in the basket has a price, the basket shows a total.
 *
 * Product text below only describes what is visible on the product photos
 * (brand, product line, items shown). Do not add ingredients, sizes, benefits
 * or stock levels unless the client confirms them.
 */
window.THK_STORE = {
  currency: 'درهم',
  contact: {
    phoneDisplay: '06 89 38 02 26',
    phoneHref: 'tel:+212689380226',
    whatsapp: '212689380226',
    instagram: 'tandifhousekamar',
    address: 'شارع تيزي أوسلي، قرب نادي كوزيمار، عين السبع، الدار البيضاء',
    mapUrl: 'https://maps.app.goo.gl/1zoLrCGSGkCeCWhS9'
  },

  categories: [
    { id: 'hair',  name: 'العناية بالشعر', group: 'Cosmétiques' },
    { id: 'body',  name: 'العناية بالجسم', group: 'Cosmétiques' },
    { id: 'shoes', name: 'العناية بالأحذية', group: 'Maison' }
  ],

  products: [
    {
      id: 'girkon-moisten-care',
      name: 'مرمم الشعر المتكامل',
      brand: 'Girkon Cosmetics',
      line: 'Moisten Care',
      category: 'hair',
      price: null,
      image: 'girkon-moisten-care',
      summary: 'شامبو، ماسك وسيروم للشعر',
      description: 'مجموعة Moisten Care من Girkon Cosmetics كما تظهر في الصورة: شامبو، ماسك للشعر وسيروم للشعر.'
    },
    {
      id: 'garnier-ultra-doux',
      name: 'مغذي الشعر السحري',
      brand: 'Garnier',
      line: 'Ultra Doux — Hair Food',
      category: 'hair',
      price: null,
      image: 'garnier-ultra-doux',
      summary: 'أقنعة Hair Food بعدة أنواع',
      description: 'أقنعة الشعر Hair Food من Garnier Ultra Doux. تظهر في الصورة عدة أنواع: الموز، الصبار، البابايا والكاكاو.'
    },
    {
      id: 'cottage-douche-gommage',
      name: 'رحيق الطبيعة للاستحمام',
      brand: 'Cottage',
      line: 'Douche Gommage',
      category: 'body',
      price: null,
      image: 'cottage-douche-gommage',
      summary: 'جل استحمام مقشّر بثلاث روائح',
      description: 'جل الاستحمام المقشّر Douche Gommage من Cottage. تظهر في الصورة ثلاث روائح: Tendre Caramel، Sucre de Violette، Délicieuse Vanille.'
    },
    {
      id: 'blink-brush-clean',
      name: 'مجدد الأحذية',
      brand: 'Blink Sport',
      line: 'Brush & Clean',
      category: 'shoes',
      price: null,
      image: 'blink-brush-clean',
      summary: 'منظف للأحذية مع فرشاة',
      description: 'علبة Brush & Clean من Blink Sport لتنظيف الأحذية، وتضم عبوة منظف وفرشاة كما تظهر في الصورة.'
    },
    {
      id: 'blink-power-protector',
      name: 'مُديم اللمعان والحماية',
      brand: 'Blink',
      line: 'Power Protector',
      category: 'shoes',
      price: null,
      image: 'blink-power-protector',
      summary: 'بخاخ حماية للأحذية',
      description: 'بخاخ Power Protector من Blink لحماية الأحذية.'
    },
    {
      id: 'blink-fresh-up',
      name: 'مُنعِش الأحذية الفوري',
      brand: 'Blink Sport',
      line: 'Fresh Up',
      category: 'shoes',
      price: null,
      image: 'blink-fresh-up',
      summary: 'بخاخ منعش للأحذية',
      description: 'بخاخ Fresh Up من Blink Sport لإنعاش الأحذية.'
    }
  ]
};

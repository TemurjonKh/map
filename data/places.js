// Categories + demo bookable venues. Real places come from data/places.json (OpenStreetMap, see scripts/import-osm.js).
// Demo venues (demo:true) are invented sample businesses — replace with real booking partners.
// oh = OSM opening_hours syntax.
// Order = order of the "Nearby" icons. color = map dot colour. poi: shown on the map without picking a category.
export const categories = {
  food: { icon: '🍽️', color: '#e53935', poi: 1, uz: 'Restoranlar', ru: 'Рестораны', en: 'Restaurants', ko: '음식점' },
  cafe: { icon: '☕', color: '#8d6e63', poi: 1, uz: 'Kafelar', ru: 'Кафе', en: 'Cafés', ko: '카페' },
  hotel: { icon: '🏨', color: '#3949ab', poi: 1, uz: 'Mehmonxonalar', ru: 'Отели', en: 'Hotels', ko: '숙박' },
  bank: { icon: '🏦', color: '#00897b', uz: 'Bank / bankomat', ru: 'Банки / банкоматы', en: 'Banks / ATMs', ko: '은행 / ATM' },
  mart: { icon: '🏪', color: '#fb8c00', uz: "Do'konlar", ru: 'Магазины', en: 'Stores', ko: '편의점·마트' },
  parking: { icon: '🅿️', color: '#1565c0', uz: 'Avtoturargoh', ru: 'Парковки', en: 'Parking', ko: '주차장' },
  fuel: { icon: '⛽', color: '#c62828', uz: 'Yoqilgʻi quyish', ru: 'АЗС', en: 'Gas stations', ko: '주유소' },
  ev: { icon: '🔌', color: '#2e7d32', uz: 'Elektr zaryad', ru: 'Электрозарядки', en: 'EV charging', ko: '전기차 충전' },
  pharmacy: { icon: '💊', color: '#43a047', uz: 'Dorixonalar', ru: 'Аптеки', en: 'Pharmacies', ko: '약국' },
  health: { icon: '🏥', color: '#d32f2f', poi: 1, uz: 'Klinikalar', ru: 'Клиники', en: 'Clinics', ko: '병원' },
  sight: { icon: '🏛️', color: '#5e35b1', poi: 1, uz: 'Diqqatga sazovor', ru: 'Достопримечательности', en: 'Sights', ko: '명소' },
  shop: { icon: '🛍️', color: '#ef6c00', poi: 1, uz: 'Savdo markazlari', ru: 'ТЦ и рынки', en: 'Malls & markets', ko: '쇼핑몰·시장' },
  park: { icon: '🌳', color: '#388e3c', poi: 1, uz: "Bog'lar", ru: 'Парки', en: 'Parks', ko: '공원' },
  beauty: { icon: '💇', color: '#d81b60', uz: "Go'zallik", ru: 'Красота', en: 'Beauty', ko: '미용' },
  fun: { icon: '🎭', color: '#1e88e5', poi: 1, uz: "Ko'ngilochar", ru: 'Развлечения', en: 'Fun', ko: '놀거리' },
  office: { icon: '🏢', color: '#455a64', uz: 'Kompaniyalar', ru: 'Компании', en: 'Companies', ko: '회사' },
  edu: { icon: '🎓', color: '#9e9d24', uz: "Ta'lim", ru: 'Образование', en: 'Education', ko: '교육' },
  toilets: { icon: '🚻', color: '#607d8b', uz: 'Hojatxonalar', ru: 'Туалеты', en: 'Toilets', ko: '화장실' },
};

const L = (uz, ru, en) => ({ uz, ru, en });

export const demoPlaces = [
  // --- Demo bookable venues (invented) ---
  { id: 'd_oshxona', demo: true, cat: 'food', name: 'Oqsaroy Oshxona', lat: 41.3128, lon: 69.2830, oh: 'Mo-Su 11:00-23:00',
    booking: { slotMin: 60, capacity: 10, partyMax: 12 },
    menu: [['Osh', 45000], ['Manti (5)', 38000], ['Shashlik', 30000], ['Choy', 8000]],
    desc: L("Milliy taomlar, oilaviy zallar.", 'Национальная кухня, семейные залы.', 'Uzbek cuisine with family rooms.') },
  { id: 'd_lagman', demo: true, cat: 'food', name: 'Chilonzor Lagmonxona', lat: 41.2745, lon: 69.2050, oh: 'Mo-Su 10:00-22:00',
    booking: { slotMin: 60, capacity: 6, partyMax: 8 },
    menu: [["Lag'mon", 35000], ['Chuchvara', 32000], ['Somsa', 9000]],
    desc: L("Qo'lda cho'zilgan lag'mon.", 'Лагман ручной тяги.', 'Hand-pulled lagman noodles.') },
  { id: 'd_cafe', demo: true, cat: 'cafe', name: 'Anhor Coffee', lat: 41.3300, lon: 69.2760, oh: 'Mo-Su 08:00-00:00',
    booking: { slotMin: 30, capacity: 8, partyMax: 6 },
    menu: [['Cappuccino', 28000], ['Latte', 30000], ['Cheesecake', 35000]],
    desc: L("Anhor bo'yidagi qahvaxona.", 'Кофейня у канала Анхор.', 'Coffee shop by the Ankhor canal.') },
  { id: 'd_cafe2', demo: true, cat: 'cafe', name: 'Yunusobod Bakery', lat: 41.3600, lon: 69.2880, oh: 'Mo-Su 07:00-21:00',
    booking: { slotMin: 30, capacity: 5, partyMax: 4 },
    menu: [['Croissant', 18000], ['Americano', 20000]],
    desc: L('Yangi pishgan non va shirinliklar.', 'Свежая выпечка и десерты.', 'Fresh pastries and desserts.') },
  { id: 'd_barber', demo: true, cat: 'beauty', name: 'Usta Barbershop', lat: 41.3180, lon: 69.2500, oh: 'Mo-Su 10:00-21:00',
    booking: { slotMin: 30, capacity: 3, partyMax: 1 },
    menu: [['Soch olish / Haircut', 80000], ['Soqol / Beard', 50000]],
    desc: L('Erkaklar sartaroshxonasi.', 'Мужской барбершоп.', "Men's barbershop.") },
  { id: 'd_salon', demo: true, cat: 'beauty', name: 'Gulnora Beauty', lat: 41.3380, lon: 69.2850, oh: 'Mo-Su 09:00-20:00; Su off',
    booking: { slotMin: 60, capacity: 4, partyMax: 1 },
    menu: [['Manikyur', 120000], ['Soch turmagi', 200000]],
    desc: L("Go'zallik saloni.", 'Салон красоты.', 'Beauty salon.') },
  { id: 'd_dentist', demo: true, cat: 'health', name: 'Tabassum Dental', lat: 41.2990, lon: 69.2760, oh: 'Mo-Su 09:00-18:00; Su off',
    booking: { slotMin: 30, capacity: 2, partyMax: 1 },
    menu: [["Ko'rik / Checkup", 100000], ['Tozalash / Cleaning', 300000]],
    desc: L('Stomatologiya klinikasi.', 'Стоматологическая клиника.', 'Dental clinic.') },
  { id: 'd_karaoke', demo: true, cat: 'fun', name: 'Navo Karaoke', lat: 41.3060, lon: 69.2600, oh: 'Mo-Su 18:00-04:00',
    booking: { slotMin: 60, capacity: 5, partyMax: 15 },
    menu: [['Xona 1 soat / Room 1h', 250000]],
    desc: L('Xususiy karaoke xonalari.', 'Приватные караоке-комнаты.', 'Private karaoke rooms.') },
];

// ============================================================
// GIVORA — NON-REPEATING EGYPTIAN CUSTOMER NAME ENGINE
// Generates 31,500+ distinct realistic Egyptian customer names
// with full-period modular coprime permutation persisted in
// localStorage so a shown name NEVER repeats across sessions.
// ============================================================

const FEMALE_FIRST_NAMES: Array<[string, string]> = [
  ['مريم', 'Mariam'], ['سارة', 'Sara'], ['نورهان', 'Nourhan'], ['ياسمين', 'Yasmine'],
  ['ندى', 'Nada'], ['سلمى', 'Salma'], ['دينا', 'Dina'], ['آية', 'Aya'],
  ['روان', 'Rawan'], ['منة', 'Menna'], ['هاجر', 'Hagar'], ['إيمان', 'Eman'],
  ['أسماء', 'Asmaa'], ['فاطمة', 'Fatma'], ['زينب', 'Zeinab'], ['حبيبة', 'Habiba'],
  ['ملك', 'Malak'], ['جنة', 'Ganna'], ['ريم', 'Reem'], ['هبة', 'Heba'],
  ['أميرة', 'Amira'], ['مي', 'Mai'], ['رنا', 'Rana'], ['شيماء', 'Shaimaa'],
  ['إسراء', 'Esraa'], ['دعاء', 'Doaa'], ['نهى', 'Noha'], ['رشا', 'Rasha'],
  ['علياء', 'Aliaa'], ['يارا', 'Yara'], ['لينا', 'Lina'], ['تالا', 'Tala'],
  ['فريدة', 'Farida'], ['هنا', 'Hana'], ['كنزي', 'Kenzy'], ['تقى', 'Toqa'],
  ['بسملة', 'Basmala'], ['أروى', 'Arwa'], ['شدوى', 'Shadwa'], ['رغدة', 'Raghda'],
  ['رضوى', 'Radwa'], ['رحمة', 'Rahma'], ['سما', 'Sama'], ['سندس', 'Sondos'],
  ['شروق', 'Shorouk'], ['نسمة', 'Nesma'], ['هند', 'Hend'], ['غادة', 'Ghada'],
  ['عبير', 'Abeer'], ['نجلاء', 'Naglaa'], ['مروة', 'Marwa'], ['صفاء', 'Safaa'],
  ['سمر', 'Samar'], ['سحر', 'Sahar'], ['رانيا', 'Rania'], ['نيفين', 'Nermine'],
  ['نانسي', 'Nancy'], ['نادية', 'Nadia'], ['هالة', 'Hala'], ['نرمين', 'Nermeen'],
  ['إنجي', 'Engy'], ['جهاد', 'Gihad'], ['وفاء', 'Wafaa'], ['ولاء', 'Walaa'],
  ['هدى', 'Hoda'], ['منال', 'Manal'], ['أمل', 'Amal'], ['لبنى', 'Lobna'],
  ['بسمة', 'Basma'], ['داليا', 'Dalia'], ['سها', 'Soha'], ['رباب', 'Rabab'],
  ['شاهيناز', 'Shahinaz'], ['لمياء', 'Lamiaa'], ['إيناس', 'Enas'], ['وسام', 'Wessam'],
  ['آلاء', 'Alaa'], ['خلود', 'Kholoud'], ['ميادة', 'Mayada'], ['نسرين', 'Nisreen'],
  ['ريهام', 'Reham'], ['سلوى', 'Salwa'], ['نجوى', 'Nagwa'], ['أمينة', 'Amina'],
  ['سميرة', 'Samira'], ['كريمة', 'Karima'], ['عفاف', 'Afaf'], ['سعاد', 'Soad'],
  ['نوال', 'Nawal'], ['منى', 'Mona'], ['زهرة', 'Zahra'], ['حنين', 'Haneen'],
  ['لوجين', 'Logain'], ['جودي', 'Judy'], ['كارما', 'Karma'], ['ليلى', 'Laila'],
  ['تاليا', 'Talia'], ['ريماس', 'Remas'], ['جنى', 'Jana'], ['ميار', 'Mayar'],
  ['نور', 'Nour'], ['مرام', 'Maram'], ['بتول', 'Batoul'], ['إيثار', 'Ethar'],
  ['ريتاج', 'Retaj'], ['رودينا', 'Rodina'], ['سيرين', 'Celine'], ['ميرنا', 'Mirna'],
  ['مارينا', 'Marina'], ['دانا', 'Dana'],
];

const MALE_FIRST_NAMES: Array<[string, string]> = [
  ['أحمد', 'Ahmed'], ['محمد', 'Mohamed'], ['محمود', 'Mahmoud'], ['مصطفى', 'Mostafa'],
  ['يوسف', 'Youssef'], ['عمر', 'Omar'], ['كريم', 'Karim'], ['طارق', 'Tarek'],
  ['خالد', 'Khaled'], ['علي', 'Ali'], ['حسن', 'Hassan'], ['حسين', 'Hussein'],
  ['إبراهيم', 'Ibrahim'], ['إسلام', 'Islam'], ['عمرو', 'Amr'], ['شريف', 'Sherif'],
  ['تامر', 'Tamer'], ['وليد', 'Walid'], ['رامي', 'Ramy'], ['هاني', 'Hany'],
  ['ياسر', 'Yasser'], ['أيمن', 'Ayman'], ['وائل', 'Wael'], ['سامح', 'Sameh'],
  ['حسام', 'Hossam'], ['أدهم', 'Adham'], ['زياد', 'Ziad'], ['مروان', 'Marwan'],
  ['سيف', 'Seif'], ['مازن', 'Mazen'], ['آدم', 'Adam'], ['بلال', 'Belal'],
  ['أنس', 'Anas'], ['حمزة', 'Hamza'], ['يحيى', 'Yehia'], ['عبدالرحمن', 'Abdelrahman'],
  ['عبدالله', 'Abdullah'], ['معتز', 'Moataz'], ['مهند', 'Mohanad'], ['معاذ', 'Moaz'],
  ['أمير', 'Amir'], ['باسل', 'Basel'], ['فادي', 'Fady'], ['شادي', 'Shady'],
  ['حازم', 'Hazem'], ['باسم', 'Bassem'], ['هشام', 'Hesham'], ['ماجد', 'Maged'],
  ['مجدي', 'Magdy'], ['سمير', 'Samir'], ['أشرف', 'Ashraf'], ['علاء', 'Alaa'],
  ['عادل', 'Adel'], ['نبيل', 'Nabil'], ['نادر', 'Nader'], ['إيهاب', 'Ehab'],
  ['عصام', 'Essam'], ['عماد', 'Emad'], ['جمال', 'Gamal'], ['جلال', 'Galal'],
  ['كمال', 'Kamal'], ['صبري', 'Sabry'], ['شوقي', 'Shawky'], ['رمزي', 'Ramzy'],
  ['فتحي', 'Fathy'], ['فوزي', 'Fawzy'], ['رشدي', 'Roshdy'], ['رضا', 'Reda'],
  ['رجب', 'Ragab'], ['شعبان', 'Shaaban'], ['رمضان', 'Ramadan'], ['سامي', 'Samy'],
  ['سيد', 'Sayed'], ['سعد', 'Saad'], ['سعيد', 'Saeed'], ['صلاح', 'Salah'],
  ['صابر', 'Saber'], ['يونس', 'Younes'], ['سليمان', 'Soliman'], ['إسماعيل', 'Ismail'],
  ['داود', 'Dawoud'], ['زكريا', 'Zakaria'], ['عاصم', 'Assem'], ['عمار', 'Ammar'],
  ['مالك', 'Malek'], ['ريان', 'Rayan'], ['تميم', 'Tamim'], ['بدر', 'Badr'],
  ['زين', 'Zein'], ['لؤي', 'Loai'], ['سليم', 'Selim'], ['منير', 'Mounir'],
  ['مراد', 'Mourad'], ['بهاء', 'Bahaa'], ['ضياء', 'Diaa'], ['حاتم', 'Hatem'],
  ['مدحت', 'Medhat'], ['محسن', 'Mohsen'], ['ممدوح', 'Mamdouh'], ['منصور', 'Mansour'],
  ['مينا', 'Mina'], ['بيشوي', 'Bishoy'], ['كيرلس', 'Kyrillos'], ['جورج', 'George'],
  ['بيتر', 'Peter'], ['أكرم', 'Akram'], ['أيوب', 'Ayoub'], ['جاسر', 'Gasser'],
  ['سراج', 'Serag'], ['فارس', 'Fares'],
];

const LAST_NAMES: Array<[string, string]> = [
  ['محمد', 'Mohamed'], ['أحمد', 'Ahmed'], ['محمود', 'Mahmoud'], ['علي', 'Ali'],
  ['حسن', 'Hassan'], ['حسين', 'Hussein'], ['إبراهيم', 'Ibrahim'], ['السيد', 'Elsayed'],
  ['مصطفى', 'Mostafa'], ['طارق', 'Tarek'], ['خالد', 'Khaled'], ['عمر', 'Omar'],
  ['سعيد', 'Saeed'], ['سعد', 'Saad'], ['صالح', 'Saleh'], ['صلاح', 'Salah'],
  ['صابر', 'Saber'], ['سمير', 'Samir'], ['سامي', 'Samy'], ['عادل', 'Adel'],
  ['علاء', 'Alaa'], ['أشرف', 'Ashraf'], ['أيمن', 'Ayman'], ['وائل', 'Wael'],
  ['هاني', 'Hany'], ['ياسر', 'Yasser'], ['تامر', 'Tamer'], ['شريف', 'Sherif'],
  ['كريم', 'Karim'], ['هشام', 'Hesham'], ['ماجد', 'Maged'], ['مجدي', 'Magdy'],
  ['نبيل', 'Nabil'], ['نادر', 'Nader'], ['إيهاب', 'Ehab'], ['عصام', 'Essam'],
  ['عماد', 'Emad'], ['جمال', 'Gamal'], ['كمال', 'Kamal'], ['جلال', 'Galal'],
  ['فتحي', 'Fathy'], ['فوزي', 'Fawzy'], ['رشدي', 'Roshdy'], ['رضا', 'Reda'],
  ['رجب', 'Ragab'], ['شعبان', 'Shaaban'], ['رمضان', 'Ramadan'], ['صبري', 'Sabry'],
  ['شوقي', 'Shawky'], ['رمزي', 'Ramzy'], ['محسن', 'Mohsen'], ['مدحت', 'Medhat'],
  ['ممدوح', 'Mamdouh'], ['منصور', 'Mansour'], ['منير', 'Mounir'], ['مراد', 'Mourad'],
  ['مختار', 'Mokhtar'], ['مسعود', 'Masoud'], ['مبروك', 'Mabrouk'], ['محفوظ', 'Mahfouz'],
  ['مرزوق', 'Marzouk'], ['متولي', 'Metwally'], ['مغربي', 'Maghraby'], ['بدوي', 'Badawy'],
  ['بسيوني', 'Bassiouny'], ['بركات', 'Barakat'], ['بيومي', 'Bayoumi'], ['بهجت', 'Bahgat'],
  ['جابر', 'Gaber'], ['جمعة', 'Gomaa'], ['جاد', 'Gad'], ['جودة', 'Goda'],
  ['حامد', 'Hamed'], ['حمدي', 'Hamdy'], ['حلمي', 'Helmy'], ['حافظ', 'Hafez'],
  ['حجاج', 'Haggag'], ['حنفي', 'Hanafy'], ['خليفة', 'Khalifa'], ['خطاب', 'Khattab'],
  ['خليل', 'Khalil'], ['دسوقي', 'Desouky'], ['دياب', 'Diab'], ['راشد', 'Rashed'],
  ['رشوان', 'Rashwan'], ['رفاعي', 'Refaey'], ['زكي', 'Zaki'], ['زهران', 'Zahran'],
  ['زيدان', 'Zidan'], ['سالم', 'Salem'], ['سليم', 'Selim'], ['سليمان', 'Soliman'],
  ['سلامة', 'Salama'], ['سرحان', 'Sarhan'], ['سويلم', 'Sweilam'], ['شاهين', 'Shaheen'],
  ['شحاتة', 'Shehata'], ['شلبي', 'Shalaby'], ['شعلان', 'Shaalan'], ['شكري', 'Shokry'],
  ['شرف', 'Sharaf'], ['صادق', 'Sadek'], ['صقر', 'Sakr'], ['طه', 'Taha'],
  ['طلعت', 'Talaat'], ['طايع', 'Tayea'], ['عامر', 'Amer'], ['عاشور', 'Ashour'],
  ['عاطف', 'Atef'], ['عباس', 'Abbas'], ['عبدالحميد', 'Abdelhamid'], ['عبدالعزيز', 'Abdelaziz'],
  ['عبدالفتاح', 'Abdelfattah'], ['عبدالغني', 'Abdelghany'], ['عبداللطيف', 'Abdellatif'], ['عبدالمنعم', 'Abdelmonem'],
  ['عبدالناصر', 'Abdelnasser'], ['عبدالسلام', 'Abdelsalam'], ['عبدالعال', 'Abdelaal'], ['عبدالوهاب', 'Abdelwahab'],
  ['عثمان', 'Osman'], ['عزت', 'Ezzat'], ['عزمي', 'Azmy'], ['عفيفي', 'Afify'],
  ['علام', 'Allam'], ['عيسى', 'Eissa'], ['غانم', 'Ghanem'], ['غريب', 'Gharib'],
  ['فؤاد', 'Fouad'], ['فاروق', 'Farouk'], ['فراج', 'Farag'], ['فرحات', 'Farhat'],
  ['فرج', 'Farag'], ['فريد', 'Farid'], ['قاسم', 'Kassem'], ['قنديل', 'Kandil'],
  ['كامل', 'Kamel'], ['لاشين', 'Lasheen'], ['لطفي', 'Lotfy'], ['ماهر', 'Maher'],
  ['نصار', 'Nassar'], ['نصر', 'Nasr'], ['نعيم', 'Naeem'], ['هلال', 'Helal'],
];

const EGYPT_CITIES: Array<[string, string]> = [
  ['القاهرة', 'Cairo'],
  ['الجيزة', 'Giza'],
  ['الإسكندرية', 'Alexandria'],
  ['المنصورة', 'Mansoura'],
  ['طنطا', 'Tanta'],
  ['الزقازيق', 'Zagazig'],
  ['أسيوط', 'Assiut'],
  ['سوهاج', 'Sohag'],
  ['المنيا', 'Minya'],
  ['الفيوم', 'Fayoum'],
  ['بني سويف', 'Beni Suef'],
  ['الإسماعيلية', 'Ismailia'],
  ['بورسعيد', 'Port Said'],
  ['السويس', 'Suez'],
  ['دمياط', 'Damietta'],
  ['كفر الشيخ', 'Kafr El-Sheikh'],
  ['شبين الكوم', 'Shebin El-Kom'],
  ['بنها', 'Benha'],
  ['دمنهور', 'Damanhour'],
  ['قنا', 'Qena'],
  ['الأقصر', 'Luxor'],
  ['أسوان', 'Aswan'],
  ['الغردقة', 'Hurghada'],
  ['شرم الشيخ', 'Sharm El-Sheikh'],
  ['6 أكتوبر', '6th of October'],
  ['الشيخ زايد', 'Sheikh Zayed'],
  ['التجمع الخامس', 'New Cairo'],
  ['المعادي', 'Maadi'],
  ['مدينة نصر', 'Nasr City'],
  ['مصر الجديدة', 'Heliopolis'],
  ['المهندسين', 'Mohandessin'],
  ['الدقي', 'Dokki'],
  ['العاشر من رمضان', '10th of Ramadan'],
  ['العبور', 'Obour City'],
  ['الشروق', 'El-Shorouk'],
  ['مرسى مطروح', 'Marsa Matrouh'],
];

const TIME_AGO_LABELS: Array<[string, string]> = [
  ['منذ لحظات', 'Just now'],
  ['منذ دقيقة', '1 min ago'],
  ['منذ دقيقتين', '2 mins ago'],
  ['منذ 3 دقائق', '3 mins ago'],
  ['منذ 4 دقائق', '4 mins ago'],
  ['منذ 5 دقائق', '5 mins ago'],
  ['منذ 7 دقائق', '7 mins ago'],
  ['منذ 9 دقائق', '9 mins ago'],
  ['منذ 12 دقيقة', '12 mins ago'],
  ['منذ 15 دقيقة', '15 mins ago'],
];

const STORAGE_KEY = 'givora_sp_perm_v1';

// Total name space: (110 female + 110 male) * 144 last names = 31,680 unique combinations
const ALL_FIRST_COUNT = FEMALE_FIRST_NAMES.length + MALE_FIRST_NAMES.length;
const LAST_COUNT = LAST_NAMES.length;
const TOTAL_NAMES = ALL_FIRST_COUNT * LAST_COUNT;

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function pickCoprimeStride(modulus: number): number {
  // Large prime-like stride that jumps across genders, first names, and last names naturally
  let candidate = Math.floor(Math.random() * (modulus - 1000)) + 503;
  if (candidate % 2 === 0) candidate += 1;
  while (gcd(candidate, modulus) !== 1) {
    candidate += 2;
    if (candidate >= modulus) candidate = 503;
  }
  return candidate;
}

interface PermState {
  seed: number;
  stride: number;
  cursor: number;
}

function loadOrInitPerm(): PermState {
  const fresh = (): PermState => ({
    seed: Math.floor(Math.random() * TOTAL_NAMES),
    stride: pickCoprimeStride(TOTAL_NAMES),
    cursor: 0,
  });

  if (typeof window === 'undefined') return fresh();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        typeof parsed?.seed === 'number' &&
        typeof parsed?.stride === 'number' &&
        typeof parsed?.cursor === 'number' &&
        parsed.stride > 0 &&
        gcd(parsed.stride, TOTAL_NAMES) === 1
      ) {
        return parsed;
      }
    }
  } catch {}
  return fresh();
}

function savePerm(state: PermState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export interface SocialProofCustomer {
  nameAr: string;
  nameEn: string;
  gender: 'female' | 'male';
  cityAr: string;
  cityEn: string;
  timeAgoAr: string;
  timeAgoEn: string;
}

/**
 * Returns the next guaranteed-unique Egyptian customer full name + city.
 * Visits all 31,500+ unique combinations once before ever cycling, persisted in localStorage.
 */
export function getNextUniqueSocialProofCustomer(): SocialProofCustomer {
  const state = loadOrInitPerm();

  for (let tries = 0; tries < 20; tries++) {
    const idx = (state.seed + state.cursor * state.stride) % TOTAL_NAMES;
    state.cursor += 1;
    // If somehow a user exhausts all 31,680 unique names, reshuffle with a new coprime stride
    if (state.cursor >= TOTAL_NAMES) {
      state.seed = Math.floor(Math.random() * TOTAL_NAMES);
      state.stride = pickCoprimeStride(TOTAL_NAMES);
      state.cursor = 0;
    }

    const firstIdx = Math.floor(idx / LAST_COUNT);
    const lastIdx = idx % LAST_COUNT;

    const isFemale = firstIdx < FEMALE_FIRST_NAMES.length;
    const [firstAr, firstEn] = isFemale
      ? FEMALE_FIRST_NAMES[firstIdx]
      : MALE_FIRST_NAMES[firstIdx - FEMALE_FIRST_NAMES.length];
    const [lastAr, lastEn] = LAST_NAMES[lastIdx];

    // Skip identical first & last name pairs (e.g. "أحمد أحمد")
    if (firstAr === lastAr) continue;

    savePerm(state);

    const [cityAr, cityEn] = EGYPT_CITIES[Math.floor(Math.random() * EGYPT_CITIES.length)];
    const [timeAgoAr, timeAgoEn] = TIME_AGO_LABELS[Math.floor(Math.random() * TIME_AGO_LABELS.length)];

    return {
      nameAr: `${firstAr} ${lastAr}`,
      nameEn: `${firstEn} ${lastEn.charAt(0)}.`,
      gender: isFemale ? 'female' : 'male',
      cityAr,
      cityEn,
      timeAgoAr,
      timeAgoEn,
    };
  }

  savePerm(state);
  const [cityAr, cityEn] = EGYPT_CITIES[0];
  return {
    nameAr: 'مريم محمد',
    nameEn: 'Mariam M.',
    gender: 'female',
    cityAr,
    cityEn,
    timeAgoAr: 'منذ دقيقتين',
    timeAgoEn: '2 mins ago',
  };
}

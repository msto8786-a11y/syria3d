export type GovernorateId =
  | 'damascus'
  | 'rif-dimashq'
  | 'aleppo'
  | 'homs'
  | 'hama'
  | 'idlib'
  | 'tartus'
  | 'latakia';

export type HouseStyle = 'damascene' | 'aleppine' | 'coastal' | 'modern';
export type VipUpgradeId = 'goldenGlow' | 'pool' | 'vipCar' | 'garden';
export type AvatarOutfit = 'traditional-male' | 'casual-male' | 'hijab-female' | 'casual-female';
export type BusinessCategory = 'restaurant' | 'cafe' | 'shop' | 'hotel';
export type TimeOfDay = 'day' | 'sunset' | 'night';

export interface AvatarConfig {
  outfit: AvatarOutfit;
  skinColor: string;
  clothesColor: string;
}

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  outfit: 'traditional-male',
  skinColor: '#e5c298',
  clothesColor: '#d97706',
};

export const AVATAR_OUTFIT_LABELS: Record<AvatarOutfit, string> = {
  'traditional-male': 'شروال وقمباز شامي',
  'casual-male': 'كاجوال شباب',
  'hijab-female': 'عباية وحجاب',
  'casual-female': 'كاجوال بنات',
};

export const AVATAR_SKIN_TONES = [
  { id: 'light', label: 'فاتح', hex: '#f3d6b6' },
  { id: 'warm', label: 'حنطي', hex: '#e5c298' },
  { id: 'olive', label: 'قمحي', hex: '#c69568' },
  { id: 'deep', label: 'أسمر', hex: '#8d5d3c' },
];

export const AVATAR_CLOTHES_COLORS = [
  '#d97706',
  '#0f766e',
  '#1d4ed8',
  '#b91c1c',
  '#6d28d9',
  '#15803d',
  '#1e293b',
  '#f5f2eb',
];

export const VIP_UPGRADE_LABELS: Record<VipUpgradeId, string> = {
  goldenGlow: 'قبة وإضاءة ذهبية',
  pool: 'مسبح ونافورة',
  vipCar: 'سيارة فخمة أمام البيت',
  garden: 'حديقة ياسمين ونخيل',
};

export function getDamascusBattleRoundId(now = new Date()): string {
  const damascusMs = now.getTime() + 3 * 60 * 60 * 1000;
  const d = new Date(damascusMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMsUntilNextDamascusRound(now = new Date()): number {
  const damascusMs = now.getTime() + 3 * 60 * 60 * 1000;
  const dayMs = 24 * 60 * 60 * 1000;
  return dayMs - (damascusMs % dayMs);
}

export interface NeighborhoodDef {
  id: string;
  name: string;
  tagline: string;
  biome: 'old-city' | 'modern-boulevard' | 'coastal-corniche' | 'river-oasis' | 'citadel-district';
}

export interface GovernorateDef {
  id: GovernorateId;
  name: string;
  subtitle: string;
  mapPos: [number, number]; // x, z on Syria 3D map
  accentColor: string;
  landmarkType:
    | 'umayyad'
    | 'qalamoun'
    | 'citadel'
    | 'clocktower'
    | 'noria'
    | 'olive-arch'
    | 'island'
    | 'lighthouse';
  landmarkName: string;
  neighborhoods: NeighborhoodDef[];
}

export interface HouseRecord {
  id: string;
  ownerUid: string;
  instagramHandle: string;
  governorateId: GovernorateId;
  neighborhoodId: string;
  style: HouseStyle;
  accentColor: string;
  floors: number;
  plotIndex: number;
  welcomeNote?: string;
  vipUpgrades?: VipUpgradeId[];
  followerConfirmed: boolean;
  isPublic: boolean;
  isSeed?: boolean;
}

export interface BusinessRecord {
  id: string;
  ownerUid: string;
  name: string;
  category: BusinessCategory;
  governorateId: GovernorateId;
  neighborhoodId: string;
  instagramHandle: string;
  whatsapp: string;
  description: string;
  logoDataUrl?: string;
  photoDataUrl?: string;
  accentColor: string;
  plotIndex: number;
  planAmountUsd: number;
  isActive: boolean;
  isPublic: boolean;
  isSeed?: boolean;
}

export interface BusinessOrderRecord {
  id: string;
  businessId: string;
  ownerUid: string;
  contactPhone: string;
  amountUsd: number;
  paymentMethod: 'card' | 'shamcash' | 'zaincash';
  cardLast4?: string;
  status: 'paid';
}

export type AdTrackMetric = 'view' | 'enter3d' | 'whatsapp' | 'instagram';

export interface AdStatsRecord {
  businessId: string;
  viewsCount: number;
  entriesCount: number;
  whatsappClicks: number;
  instagramClicks: number;
}

export interface SiteConfig {
  siteTitle: string;
  mapBannerText: string;
  announcementText: string;
  officialInstagram: string;
  adContactWhatsapp: string;
  adPackagePriceUsd: number;
  defaultTimeOfDay: TimeOfDay;
  hiddenSeedIds: string[];
  governorateSubtitles: Partial<Record<GovernorateId, string>>;
  neighborhoodNames: Record<string, string>;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  siteTitle: 'سوريا 3D',
  mapBannerText: 'اختر محافظتك على الخريطة واستكشف أشهر المعالم والأحياء السورية',
  announcementText: '',
  officialInstagram: '@Syria3d.sy',
  adPackagePriceUsd: 25,
  adContactWhatsapp: '+963944112233',
  defaultTimeOfDay: 'day',
  hiddenSeedIds: [],
  governorateSubtitles: {},
  neighborhoodNames: {},
};

export const GOVERNORATES: GovernorateDef[] = [
  {
    id: 'damascus',
    name: 'دمشق',
    subtitle: 'الجامع الأموي وسوق الحميدية وقاسيون',
    mapPos: [-8.8, 9.6],
    accentColor: '#e2a84b',
    landmarkType: 'umayyad',
    landmarkName: 'الجامع الأموي',
    neighborhoods: [
      { id: 'damascus-bab-touma', name: 'باب توما', tagline: 'حارات دمشق القديمة والحجر الأبلق والياسمين', biome: 'old-city' },
      { id: 'damascus-hamidiyah', name: 'سوق الحميدية', tagline: 'الأسواق المسقوفة ومحيط الجامع الأموي العريق', biome: 'old-city' },
      { id: 'damascus-malki', name: 'المالكي', tagline: 'شوارع راقية ومقاهي هادئة وحدائق خضراء', biome: 'modern-boulevard' },
      { id: 'damascus-mezzeh', name: 'المزة', tagline: 'أوتوستراد حيوي ومطاعم وأبراج حديثة', biome: 'modern-boulevard' },
      { id: 'damascus-shaalan', name: 'الشعلان', tagline: 'قلب الأسواق والمقاهي الشبابية الدمشقية', biome: 'modern-boulevard' },
    ],
  },
  {
    id: 'rif-dimashq',
    name: 'ريف دمشق',
    subtitle: 'بلودان ومعلولا والزبداني والغوطة',
    mapPos: [-4.4, 12.6],
    accentColor: '#10b981',
    landmarkType: 'qalamoun',
    landmarkName: 'صخور معلولا وجبل بلودان',
    neighborhoods: [
      { id: 'rif-bloudan', name: 'بلودان', tagline: 'مصيف الجبل العالي والمطاعم المطلة على السهل', biome: 'river-oasis' },
      { id: 'rif-maaloula', name: 'معلولا', tagline: 'الفج الصخري والبيوت المتدرجة التراثية', biome: 'old-city' },
      { id: 'rif-zabadani', name: 'الزبداني', tagline: 'البساتين الخضراء والينابيع العذبة', biome: 'river-oasis' },
      { id: 'rif-jaramana', name: 'جرمانا', tagline: 'أسواق حيوية ومقاهي ومطاعم عامرة', biome: 'modern-boulevard' },
      { id: 'rif-sayyida-zaynab', name: 'السيدة زينب', tagline: 'حركة تجارية نشطة وفنادق وضيافة', biome: 'modern-boulevard' },
    ],
  },
  {
    id: 'aleppo',
    name: 'حلب',
    subtitle: 'قلعة حلب الشهباء والأسواق القديمة',
    mapPos: [-2.0, -10.2],
    accentColor: '#d97b43',
    landmarkType: 'citadel',
    landmarkName: 'قلعة حلب',
    neighborhoods: [
      { id: 'aleppo-citadel', name: 'محيط قلعة حلب', tagline: 'إطلالة مباشرة على القلعة والمدرج العريق', biome: 'citadel-district' },
      { id: 'aleppo-aziziyeh', name: 'العزيزية', tagline: 'عمارة حلبية وكافيهات عريقة', biome: 'modern-boulevard' },
      { id: 'aleppo-jamiliyah', name: 'الجميلية', tagline: 'مركز تجاري وأسواق نابضة بالحياة', biome: 'modern-boulevard' },
      { id: 'aleppo-furqan', name: 'الفرقان', tagline: 'حي جامعي ومطاعم عصرية حديثة', biome: 'modern-boulevard' },
      { id: 'aleppo-shahbaa', name: 'الشهباء الجديدة', tagline: 'أبراج حديثة وحدائق وشوارع واسعة', biome: 'modern-boulevard' },
    ],
  },
  {
    id: 'homs',
    name: 'حمص',
    subtitle: 'ساعة حمص القديمة وجامع خالد بن الوليد',
    mapPos: [-5.2, 2.8],
    accentColor: '#4fa8a0',
    landmarkType: 'clocktower',
    landmarkName: 'ساعة حمص',
    neighborhoods: [
      { id: 'homs-clock-square', name: 'ساحة الساعة', tagline: 'قلب حمص النابض بساعتها وأسواقها القديمة', biome: 'old-city' },
      { id: 'homs-waer', name: 'الوعر', tagline: 'حي حديث بمساحات خضراء ومطاعم راقية', biome: 'modern-boulevard' },
      { id: 'homs-hamra', name: 'الحمراء', tagline: 'أشهر شوارع التسوق والمحلات التجارية', biome: 'modern-boulevard' },
      { id: 'homs-akrama', name: 'عكرمة', tagline: 'مقاهي طلابية وأسواق حيوية', biome: 'modern-boulevard' },
      { id: 'homs-khalidiyah', name: 'محيط جامع خالد', tagline: 'أقواس الحجر الأسود وروح حمص الأصيلة', biome: 'old-city' },
    ],
  },
  {
    id: 'hama',
    name: 'حماة',
    subtitle: 'النواعير الدوارة على نهر العاصي',
    mapPos: [-6.0, -2.5],
    accentColor: '#69b578',
    landmarkType: 'noria',
    landmarkName: 'نواعير حماة',
    neighborhoods: [
      { id: 'hama-noria', name: 'حي النواعير', tagline: 'على ضفاف العاصي وصوت النواعير التاريخية', biome: 'river-oasis' },
      { id: 'hama-hader', name: 'الحاضر', tagline: 'تراث حموي أصيل وحلويات وأسواق تقليدية', biome: 'old-city' },
      { id: 'hama-dabbagha', name: 'الدباغة', tagline: 'حارات تاريخية وجسور حجرية فوق النهر', biome: 'river-oasis' },
      { id: 'hama-qusour', name: 'القصور', tagline: 'بيوت مرتفعة وإطلالات واسعة', biome: 'modern-boulevard' },
      { id: 'hama-alamain', name: 'ساحة العاصي', tagline: 'قلب المدينة العصري والمطاعم الشهيرة', biome: 'modern-boulevard' },
    ],
  },
  {
    id: 'idlib',
    name: 'إدلب',
    subtitle: 'المدن المنسية وبساتين الزيتون وساعة إدلب',
    mapPos: [-7.5, -8.2],
    accentColor: '#84cc16',
    landmarkType: 'olive-arch',
    landmarkName: 'أقواس المدن المنسية والزيتون',
    neighborhoods: [
      { id: 'idlib-clock', name: 'ساحة الساعة', tagline: 'مركز مدينة إدلب والأسواق التجارية النشطة', biome: 'modern-boulevard' },
      { id: 'idlib-kourniche', name: 'الكورنيش الغربي', tagline: 'بساتين الزيتون الخضراء والمقاهي الهادئة', biome: 'river-oasis' },
      { id: 'idlib-university', name: 'الحي الجامعي', tagline: 'حي شبابي بمطاعم ومتاجر حديثة', biome: 'modern-boulevard' },
      { id: 'idlib-dabeet', name: 'حي الضبيط', tagline: 'أحياء سكنية منظمة وبيوت عائلية', biome: 'modern-boulevard' },
      { id: 'idlib-qalaa', name: 'المدن المنسية وحارم', tagline: 'آثار حجرية قديمة وقلاع تاريخية شامخة', biome: 'citadel-district' },
    ],
  },
  {
    id: 'latakia',
    name: 'اللاذقية',
    subtitle: 'منارة المتوسط والكورنيش الغربي وأوغاريت',
    mapPos: [-12.4, -5.0],
    accentColor: '#3d9be9',
    landmarkType: 'lighthouse',
    landmarkName: 'منارة اللاذقية',
    neighborhoods: [
      { id: 'latakia-corniche', name: 'الكورنيش الغربي', tagline: 'إطلالة مباشرة على أمواج البحر المتوسط', biome: 'coastal-corniche' },
      { id: 'latakia-ziraa', name: 'الزراعة', tagline: 'شارع الكافيهات والمطاعم العصرية الأشهر', biome: 'modern-boulevard' },
      { id: 'latakia-american-st', name: 'شارع 8 آذار والأميركان', tagline: 'قلب الأسواق والمحلات والماركات', biome: 'modern-boulevard' },
      { id: 'latakia-project7', name: 'المشروع السابع', tagline: 'حي عصري منظم ومجمعات تجارية', biome: 'modern-boulevard' },
      { id: 'latakia-slenfeh', name: 'صلنفة والشاطئ الأزرق', tagline: 'بين غابات الجبل وزرقة الساحل', biome: 'coastal-corniche' },
    ],
  },
  {
    id: 'tartus',
    name: 'طرطوس',
    subtitle: 'جزيرة أرواد والكورنيش البحري ومشتى الحلو',
    mapPos: [-12.0, 1.6],
    accentColor: '#38bdf8',
    landmarkType: 'island',
    landmarkName: 'قلعة جزيرة أرواد',
    neighborhoods: [
      { id: 'tartus-corniche', name: 'كورنيش طرطوس', tagline: 'ممشى بحري ونخيل على المتوسط', biome: 'coastal-corniche' },
      { id: 'tartus-arwad-view', name: 'إطلالة جزيرة أرواد', tagline: 'مقابل القلعة البحرية التاريخية', biome: 'coastal-corniche' },
      { id: 'tartus-mina', name: 'الميناء القديم', tagline: 'قوارب صيد ومطاعم مأكولات بحرية', biome: 'coastal-corniche' },
      { id: 'tartus-hamrat', name: 'الحمرات', tagline: 'حي سكني هادئ ومنازل جميلة', biome: 'modern-boulevard' },
      { id: 'tartus-mashta', name: 'مشتى الحلو والدريكيش', tagline: 'تلال خضراء وينابيع جبلية صافية', biome: 'river-oasis' },
    ],
  },
];

export const CATEGORY_LABELS: Record<BusinessCategory, string> = {
  restaurant: 'مطعم',
  cafe: 'كافيه',
  shop: 'متجر',
  hotel: 'فندق وضيافة',
};

export const HOUSE_STYLE_LABELS: Record<HouseStyle, string> = {
  damascene: 'بيت دمشقي (حجر أبلق)',
  aleppine: 'طراز حلبي أصيل',
  coastal: 'واجهة ساحلية بيضاء',
  modern: 'فيلا عصرية حديثة',
};

export const SEED_HOUSES: HouseRecord[] = [];

export const SEED_BUSINESSES: BusinessRecord[] = [];

export function getGovernorateById(id: GovernorateId): GovernorateDef {
  return GOVERNORATES.find((g) => g.id === id) ?? GOVERNORATES[0];
}

export function getNeighborhoodById(govId: GovernorateId, neighborhoodId: string): NeighborhoodDef {
  const gov = getGovernorateById(govId);
  return gov.neighborhoods.find((n) => n.id === neighborhoodId) ?? gov.neighborhoods[0];
}

/** Steam store regions: [country, currency, Steam country code]. The first one is the default. */
export const REGIONS: [string, string, string][] = [
	['الهند', 'INR', 'in'], ['السعودية', 'SAR', 'sa'], ['الإمارات', 'AED', 'ae'], ['الكويت', 'KWD', 'kw'], ['قطر', 'QAR', 'qa'],
	['تركيا', 'USD', 'tr'], ['الأرجنتين', 'USD', 'ar'], ['مصر والشرق الأوسط (دولار)', 'USD', 'eg'], ['أمريكا', 'USD', 'us'],
	['أوروبا', 'EUR', 'de'], ['بريطانيا', 'GBP', 'gb'], ['أوكرانيا', 'UAH', 'ua'], ['كازاخستان', 'KZT', 'kz'], ['روسيا', 'RUB', 'ru'],
	['البرازيل', 'BRL', 'br'], ['الصين', 'CNY', 'cn'], ['اليابان', 'JPY', 'jp'], ['كوريا الجنوبية', 'KRW', 'kr'], ['إندونيسيا', 'IDR', 'id'],
	['ماليزيا', 'MYR', 'my'], ['الفلبين', 'PHP', 'ph'], ['سنغافورة', 'SGD', 'sg'], ['تايلاند', 'THB', 'th'], ['فيتنام', 'VND', 'vn'],
	['هونغ كونغ', 'HKD', 'hk'], ['تايوان', 'TWD', 'tw'], ['بولندا', 'PLN', 'pl'], ['سويسرا', 'CHF', 'ch'], ['النرويج', 'NOK', 'no'],
	['كندا', 'CAD', 'ca'], ['أستراليا', 'AUD', 'au'], ['نيوزيلندا', 'NZD', 'nz'], ['المكسيك', 'MXN', 'mx'], ['تشيلي', 'CLP', 'cl'],
	['كولومبيا', 'COP', 'co'], ['بيرو', 'PEN', 'pe'], ['أوروغواي', 'UYU', 'uy'], ['كوستاريكا', 'CRC', 'cr'], ['جنوب أفريقيا', 'ZAR', 'za'],
];

/** Currencies to show: code -> [country, short label]. */
export const TARGETS: Record<string, [string, string]> = {
	SAR: ['السعودية', 'ر.س'], AED: ['الإمارات', 'د.إ'], KWD: ['الكويت', 'د.ك'], QAR: ['قطر', 'ر.ق'],
	BHD: ['البحرين', 'د.ب'], OMR: ['عُمان', 'ر.ع'], EGP: ['مصر', 'ج.م'], JOD: ['الأردن', 'د.أ'],
	IQD: ['العراق', 'د.ع'], YER: ['اليمن', 'ر.ي'], SYP: ['سوريا', 'ل.س'], LBP: ['لبنان', 'ل.ل'],
	MAD: ['المغرب', 'د.م'], DZD: ['الجزائر', 'د.ج'], TND: ['تونس', 'د.ت'], LYD: ['ليبيا', 'د.ل'],
	SDG: ['السودان', 'ج.س'], TRY: ['تركيا', '₺'], USD: ['أمريكا', '$'], EUR: ['أوروبا', '€'],
	GBP: ['بريطانيا', '£'], INR: ['الهند', '₹'], PKR: ['باكستان', 'Rs'],
};

/** What Steam prints next to a price -> currency. */
export const SYMBOLS: Record<string, string> = {
	'₹': 'INR', '€': 'EUR', '£': 'GBP', '₴': 'UAH', '₸': 'KZT', '₺': 'TRY', TL: 'TRY', '₽': 'RUB', 'руб': 'RUB',
	'zł': 'PLN', kr: 'NOK', CHF: 'CHF', '₩': 'KRW', '฿': 'THB', '₫': 'VND', '₱': 'PHP', '₡': 'CRC', '¥': 'JPY',
	Rp: 'IDR', RM: 'MYR', 'S/.': 'PEN', SR: 'SAR', AED: 'AED', QR: 'QAR', KD: 'KWD',
	'CDN$': 'CAD', 'A$': 'AUD', 'NZ$': 'NZD', 'S$': 'SGD', 'HK$': 'HKD', 'NT$': 'TWD', 'Mex$': 'MXN',
	'CLP$': 'CLP', 'COL$': 'COP', '$U': 'UYU', 'R$': 'BRL', 'US$': 'USD', USD: 'USD', $: 'USD',
};

// src/utils/arabicMessaging.js
// Centralized Arabic gender & role-aware WhatsApp messaging engine (0 Emojis)

import { normalizeArabicSearchText } from './arabicSearch.js';
import { resolvePrimaryContactPhone } from './contactLinks.js';

const CHURCH_SIGNATURE = 'كنيسة الأنبا برسوم العريان بطهنشا';

// Honorific prefixes that should not be treated as the person's given first name
const HONORIFIC_PREFIXES = new Set([
    'استاذ', 'استاذه', 'الاستاذ', 'الاستاذه',
    'مستر', 'مس', 'مدام', 'تاسوني',
    'دكتور', 'دكتوره', 'د', 'م', 'ا',
    'ابونا', 'القس', 'القمص', 'الشماس', 'المهندس', 'المهندسه',
]);

const FEMALE_HONORIFICS = new Set(['استاذه', 'الاستاذه', 'مس', 'مدام', 'تاسوني', 'دكتوره', 'المهندسه']);
const MALE_HONORIFICS = new Set(['استاذ', 'الاستاذ', 'مستر', 'ابونا', 'القس', 'القمص', 'الشماس', 'المهندس']);

const EXPLICIT_FEMALE_VALUES = new Set([
    'female', 'f', 'girl', 'woman', 'بنت', 'انثي', 'خادمه', 'امينه', 'سيده', 'فتاه',
]);

const EXPLICIT_MALE_VALUES = new Set([
    'male', 'm', 'boy', 'man', 'ولد', 'ذكر', 'خادم', 'امين', 'شاب',
]);

// Coptic & Egyptian male first names (normalized via normalizeArabicSearchText)
// Includes male exceptions ending in ة / ه / ا / ى so they are never misclassified as female.
const MALE_FIRST_NAMES = new Set([
    'شنوده', 'بولا', 'مينا', 'لوقا', 'متي', 'يوحنا', 'ايليا', 'زكريا', 'عيسي', 'موسي',
    'اسامه', 'حمزه', 'طلعت', 'رافت', 'بهجت', 'نشات', 'ثروت', 'مدحت', 'صفوت', 'عزت',
    'ابانوب', 'بيشوي', 'كيرلس', 'بيتر', 'جرجس', 'مارك', 'باترك', 'مكاري', 'فادي', 'يوسف',
    'مايكل', 'ديفيد', 'اندرو', 'مارتن', 'جورج', 'توني', 'رامي', 'هاني', 'ميشيل', 'مجدي',
    'عماد', 'روماني', 'نبيل', 'ماهر', 'اشرف', 'عادل', 'ايمن', 'سامح', 'باسم', 'طارق',
    'كريم', 'جاستن', 'بافلي', 'ارسانيوس', 'ارساني', 'كارلوس', 'دوماديوس', 'مارتيروس', 'فيلوباتير',
    'بطرس', 'بولس', 'مرقس', 'ملاك', 'رفيق', 'شريف', 'امير', 'ماجد', 'عاطف', 'عصام',
    'وجيه', 'فوزي', 'سمير', 'منير', 'ناجي', 'صموئيل', 'صمويل', 'دانيال', 'روفائيل', 'روفايل',
    'ميخائيل', 'ميخايل', 'غبريال', 'ابرام', 'ابراهيم', 'اسحق', 'اسحاق', 'يعقوب', 'تادرس',
    'انطونيوس', 'انطون', 'انطونيو', 'كيفن', 'ستيفن', 'جوزيف', 'جورجي', 'جوناثان', 'يوساب',
    'بنيامين', 'توما', 'توماس', 'حنا', 'مكرم', 'نادر', 'وايل', 'وائل', 'خالد', 'عمرو',
    'عمر', 'علي', 'احمد', 'محمد', 'مصطفي', 'يحيي', 'عطيه', 'سلامه', 'شحاته', 'فرج',
    'ناشد', 'حبيب', 'ميلاد', 'اسعد', 'نصحي', 'يسي', 'عبده', 'طه', 'جمعه', 'خليفه',
    'طلبه', 'هلال', 'منصور', 'موريس', 'كمال', 'جمال', 'جلال', 'عزيز', 'فايز', 'فخري',
    'صبري', 'رمزي', 'يسري', 'فكري', 'سعد', 'سعيد', 'وديع', 'لمعي', 'زكي', 'شاكر',
    'مكاريوس', 'اثناسيوس', 'بقطر', 'برسوم', 'تواضروس', 'ديسقورس', 'فليمون', 'فيكتور',
    'ماركو', 'ماریو', 'ماريو', 'ايلاريون', 'كيرو', 'بشوي', 'سيف', 'ادم', 'ايهاب', 'معتز',
    'هشام', 'وليد', 'تامر', 'ياسر', 'عمرو', 'حاتم', 'حسام', 'علاء', 'بهاء', 'ضياء',
].map((n) => normalizeArabicSearchText(n)));

// Coptic & Egyptian female first names (normalized via normalizeArabicSearchText)
const FEMALE_FIRST_NAMES = new Set([
    'مريم', 'مارينا', 'مارتينا', 'مارسيليا', 'ميرنا', 'مونيكا', 'فيرينا', 'كاترين', 'كارين',
    'كلارا', 'ساره', 'ناردين', 'ميرفت', 'نرمين', 'ايريني', 'ايرين', 'دميانه', 'برباره',
    'يوستينا', 'جوستينا', 'ماري', 'ماريان', 'ماريام', 'نانسي', 'نيفين', 'رانيا', 'دينا',
    'امل', 'اماني', 'هبه', 'ريم', 'نهي', 'رنا', 'ندي', 'سلمي', 'نورا', 'نورهان',
    'فيفيان', 'ساندرا', 'فيرونيكا', 'ليديا', 'تريزا', 'تريز', 'انجي', 'ماجي', 'جيهان',
    'منال', 'عبير', 'اميره', 'شيرين', 'كريستين', 'كريستينا', 'سالي', 'جولي', 'جوليا',
    'كيرمينا', 'هايدي', 'كارول', 'كارولين', 'ريتا', 'سيلفيا', 'سيمون', 'مارلين', 'تاسوني',
    'ياسمين', 'بسنت', 'فرح', 'لوجين', 'جومانا', 'روفيدا', 'ناديه', 'حنان', 'سوزان',
    'ماجده', 'ساميه', 'نوال', 'هدي', 'وفاء', 'سهام', 'مادلين', 'فيبي', 'راشيل', 'استير',
    'مرثا', 'سوسنه', 'كلير', 'باتريسيا', 'بولين', 'باولا', 'جيسيكا', 'جيسي', 'داليا',
    'تينا', 'ميري', 'ميريام', 'رشا', 'مها', 'مي', 'منار', 'منه', 'سمر', 'اسراء', 'ايه',
    'رحمه', 'حبيبه', 'جني', 'لارا', 'تالا', 'يارا', 'مايا', 'تقي', 'شروق', 'شيماء',
    'دعاء', 'ولاء', 'نجلاء', 'سلوي', 'هاله', 'غاده', 'عزه', 'نسمه', 'بسمه', 'رحاب',
    'ايمان', 'اسماء', 'الاء', 'سما', 'لينا', 'ريهام', 'مروه', 'نهال', 'نيره', 'نورين',
    'سيلين', 'سيلينا', 'ميرا', 'ميراي', 'كارما', 'مكاريه', 'اناستاسيا', 'انجيلا',
    'مارفي', 'مارولا', 'مارتيريا', 'فيوليت', 'بوسي', 'شيري', 'ايفون', 'مارجريت',
    'هيلين', 'هيلانه', 'رفقه', 'راحيل', 'اليصابات', 'حنه', 'مهراييل', 'مهرائيل',
    'مادلينا', 'ريناد', 'ريتاج', 'ميار', 'لميس', 'دولاجي', 'تكل', 'تكلا', 'يوليا',
    'يوليانا', 'لوسي', 'لوسيندا', 'ساندي', 'سيلين', 'نتالي', 'ناتالي', 'كلاريسا',
    'مادلين', 'انجيل', 'ايفي', 'مارسيل', 'ماريز', 'ماريسا', 'كاتيا', 'كاريمان', 'شيري',
].map((n) => normalizeArabicSearchText(n)));

const FEMALE_CONTEXT_TOKENS = [
    'بنات', 'فتيات', 'خادمات', 'سيدات', 'خادمه', 'امينه', 'تاسوني', 'مكرسه',
];

const MALE_CONTEXT_TOKENS = [
    'ولاد', 'اولاد', 'بنين', 'شبان', 'شمامسه', 'شماس', 'ابونا',
];

function stripDiacriticsOnly(value = '') {
    return String(value || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').trim();
}

/**
 * Extracts a clean display name and first name, skipping optional honorific prefixes.
 */
export function extractPersonNameParts(personOrName = '') {
    const rawName =
        typeof personOrName === 'string'
            ? personOrName
            : (personOrName?.name || personOrName?.childName || personOrName?.servantName || '');
    const cleaned = String(rawName || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) {
        return { fullName: '', firstName: '', rawFirstToken: '', honorificGender: 'unknown' };
    }

    const parts = cleaned.split(' ').filter(Boolean);
    let idx = 0;
    let honorificGender = 'unknown';

    while (idx < parts.length - 1) {
        const normToken = normalizeArabicSearchText(parts[idx]).replace(/[./:-]/g, '');
        if (!HONORIFIC_PREFIXES.has(normToken)) break;
        if (FEMALE_HONORIFICS.has(normToken)) honorificGender = 'female';
        else if (MALE_HONORIFICS.has(normToken)) honorificGender = 'male';
        idx += 1;
    }

    const firstToken = parts[idx] || parts[0];
    // Handle compound Arabic names starting with "عبد" (e.g., "عبد المسيح" -> keep "عبد المسيح")
    const normFirst = normalizeArabicSearchText(firstToken);
    const displayFirstName =
        normFirst === 'عبد' && parts[idx + 1]
            ? `${firstToken} ${parts[idx + 1]}`
            : firstToken;

    return {
        fullName: cleaned,
        firstName: displayFirstName,
        rawFirstToken: firstToken,
        honorificGender,
    };
}

/**
 * Smart 3-priority Arabic gender inference:
 * 1) Explicit `gender` / `sex` field
 * 2) Unambiguous single-gender class/service/role context or honorific
 * 3) Coptic & Egyptian Arabic first-name classifier + safe feminine `ة` heuristic
 *
 * Returns `'male' | 'female' | 'unknown'`.
 */
export function inferArabicGender(person = {}, options = {}) {
    const p = typeof person === 'string' ? { name: person } : (person || {});

    // Priority 1: Explicit gender / sex field
    const explicitRaw = options.gender ?? p.gender ?? p.sex ?? '';
    const explicitNorm = normalizeArabicSearchText(explicitRaw);
    if (explicitNorm) {
        if (EXPLICIT_FEMALE_VALUES.has(explicitNorm)) return 'female';
        if (EXPLICIT_MALE_VALUES.has(explicitNorm)) return 'male';
    }

    // Priority 2: Explicit single-gender role/class/service context (never misclassifies mixed classes)
    const contextFields = [
        options.role,
        p.role,
        options.className,
        p.className,
        p.osraName,
        p.assignedOsra,
        options.serviceName,
        p.serviceName,
        p.syncKey,
    ]
        .filter(Boolean)
        .map((v) => normalizeArabicSearchText(v));

    const contextTokens = new Set(
        contextFields
            .join(' ')
            .split(/[\s/()_-]+/)
            .filter(Boolean)
    );

    const hasFemaleContext = FEMALE_CONTEXT_TOKENS.some((tok) => contextTokens.has(tok));
    const hasMaleContext = MALE_CONTEXT_TOKENS.some((tok) => contextTokens.has(tok));

    // Only apply class/role context if it points unambiguously to one gender
    if (hasFemaleContext && !hasMaleContext) return 'female';
    if (hasMaleContext && !hasFemaleContext) return 'male';

    // Priority 3: Honorific + Smart Coptic & Egyptian Arabic First-Name Classifier
    const { rawFirstToken, honorificGender } = extractPersonNameParts(p);
    if (honorificGender !== 'unknown') return honorificGender;

    if (rawFirstToken) {
        const normFirst = normalizeArabicSearchText(rawFirstToken);
        if (normFirst === 'عبد') return 'male';
        if (MALE_FIRST_NAMES.has(normFirst)) return 'male';
        if (FEMALE_FIRST_NAMES.has(normFirst)) return 'female';

        // Safe feminine ending heuristic: raw token ends with تاء مربوطة (ة) and is NOT a male exception
        const rawNoTashkeel = stripDiacriticsOnly(rawFirstToken);
        if (rawNoTashkeel.endsWith('ة') && !MALE_FIRST_NAMES.has(normFirst)) {
            return 'female';
        }
    }

    return 'unknown';
}

/**
 * Builds exact Egyptian Coptic church salutations and grammatical tokens based on
 * recipient type (`child` | `parent` | `servant`), contact owner (`father` | `mother` | `child` | `unknown`),
 * and inferred gender (`male` | `female` | `unknown`).
 */
export function buildRecipientPhrasing({
    person = {},
    recipientType = 'child',
    contactOwner = '',
    className = '',
    serviceName = '',
    role = '',
} = {}) {
    const p = typeof person === 'string' ? { name: person } : (person || {});
    const { fullName, firstName } = extractPersonNameParts(p);
    const displayFirst = firstName || fullName || 'أحباؤنا';
    const displayFull = fullName || displayFirst;

    const gender = inferArabicGender(p, { className, serviceName, role });
    const resolvedOwner =
        contactOwner ||
        (recipientType === 'servant'
            ? 'servant'
            : resolvePrimaryContactPhone(p).contactOwner);

    // 1. Servant recipient
    if (recipientType === 'servant') {
        if (gender === 'female') {
            return {
                recipientType: 'servant',
                contactOwner: 'servant',
                gender: 'female',
                firstName: displayFirst,
                fullName: displayFull,
                salutation: `سلام ونعمة يا أختنا الخادمة الغالية ${displayFirst}`,
                servantRoleWord: 'خادمة',
                approvalVerb: 'تم اعتمادك كخادمة',
                welcomePhrase: 'نرحب بكِ',
                pronounYou: 'أنتِ',
                kindAdj: 'طيبة',
                blessVerb: 'ربنا يبارك خدمتك ويعوض تعب محبتك',
                isDirectToChild: false,
                isParentTarget: false,
            };
        }
        if (gender === 'male') {
            return {
                recipientType: 'servant',
                contactOwner: 'servant',
                gender: 'male',
                firstName: displayFirst,
                fullName: displayFull,
                salutation: `سلام ونعمة يا أخونا الخادم الحبيب ${displayFirst}`,
                servantRoleWord: 'خادم',
                approvalVerb: 'تم اعتمادك كخادم',
                welcomePhrase: 'نرحب بك',
                pronounYou: 'أنت',
                kindAdj: 'طيب',
                blessVerb: 'ربنا يبارك خدمتك ويعوض تعب محبتك',
                isDirectToChild: false,
                isParentTarget: false,
            };
        }
        return {
            recipientType: 'servant',
            contactOwner: 'servant',
            gender: 'unknown',
            firstName: displayFirst,
            fullName: displayFull,
            salutation: `سلام ونعمة لحضرتك يا ${displayFull}`,
            servantRoleWord: 'خادم',
            approvalVerb: 'تم اعتماد حسابك في الخدمة',
            welcomePhrase: 'نرحب بك',
            pronounYou: 'حضرتك',
            kindAdj: 'بخير',
            blessVerb: 'ربنا يبارك خدمتك ويعوض تعب محبتك',
            isDirectToChild: false,
            isParentTarget: false,
        };
    }

    // 2. Child Direct (child owns the phone number)
    const isDirectToChild = recipientType === 'child' && resolvedOwner === 'child';
    if (isDirectToChild) {
        if (gender === 'female') {
            return {
                recipientType: 'child',
                contactOwner: 'child',
                gender: 'female',
                firstName: displayFirst,
                fullName: displayFull,
                salutation: `سلام ونعمة يا حبيبتنا ${displayFirst}`,
                subjectNoun: displayFirst,
                pronounYou: 'أنتِ',
                missedVerb: 'وحشتينا',
                waitingVerb: 'مستنيينك',
                kindAdj: 'طيبة',
                heroTitle: 'بطلتنا',
                blessVerb: 'ربنا يباركك ويفرح قلبك',
                isDirectToChild: true,
                isParentTarget: false,
            };
        }
        if (gender === 'male') {
            return {
                recipientType: 'child',
                contactOwner: 'child',
                gender: 'male',
                firstName: displayFirst,
                fullName: displayFull,
                salutation: `سلام ونعمة يا حبيبنا ${displayFirst}`,
                subjectNoun: displayFirst,
                pronounYou: 'أنت',
                missedVerb: 'وحشتنا',
                waitingVerb: 'مستنيينك',
                kindAdj: 'طيب',
                heroTitle: 'بطلنا',
                blessVerb: 'ربنا يباركك ويفرح قلبك',
                isDirectToChild: true,
                isParentTarget: false,
            };
        }
        return {
            recipientType: 'child',
            contactOwner: 'child',
            gender: 'unknown',
            firstName: displayFirst,
            fullName: displayFull,
            salutation: `سلام ونعمة لحضرتك يا ${displayFull}`,
            subjectNoun: displayFirst,
            pronounYou: 'حضرتك',
            missedVerb: 'وحشتنا',
            waitingVerb: 'مستنيينك',
            kindAdj: 'بخير',
            heroTitle: 'أحباؤنا',
            blessVerb: 'ربنا يباركك ويفرح قلبك',
            isDirectToChild: true,
            isParentTarget: false,
        };
    }

    // 3. Parent / Family of a Child (fatherPhone / motherPhone / unknown)
    const childLabel =
        gender === 'female'
            ? `ابنتنا الغالية ${displayFirst}`
            : gender === 'male'
                ? `ابننا الحبيب ${displayFirst}`
                : displayFull;

    const childShortRef =
        gender === 'female'
            ? `ابنتنا ${displayFirst}`
            : gender === 'male'
                ? `ابننا ${displayFirst}`
                : displayFirst;

    let salutation = `سلام ونعمة يا أسرة ${childLabel}`;
    if (resolvedOwner === 'father') {
        salutation = `سلام ونعمة يا والد ${childLabel}`;
    } else if (resolvedOwner === 'mother') {
        salutation = `سلام ونعمة يا والدة ${childLabel}`;
    }

    if (gender === 'female') {
        return {
            recipientType: 'parent',
            contactOwner: resolvedOwner,
            gender: 'female',
            firstName: displayFirst,
            fullName: displayFull,
            salutation,
            childLabel,
            subjectNoun: childShortRef,
            pronounYou: 'حضرتك',
            missedVerb: 'وحشتنا',
            wasAbsentPhrase: 'كانت مفتقدة',
            waitingVerb: 'مستنيينها',
            kindAdj: 'طيبة',
            heroTitle: 'بطلتنا',
            blessVerb: 'ربنا يباركها ويحفظها',
            isDirectToChild: false,
            isParentTarget: true,
        };
    }

    if (gender === 'male') {
        return {
            recipientType: 'parent',
            contactOwner: resolvedOwner,
            gender: 'male',
            firstName: displayFirst,
            fullName: displayFull,
            salutation,
            childLabel,
            subjectNoun: childShortRef,
            pronounYou: 'حضرتك',
            missedVerb: 'وحشنا',
            wasAbsentPhrase: 'كان مفتقد',
            waitingVerb: 'مستنيينه',
            kindAdj: 'طيب',
            heroTitle: 'بطلنا',
            blessVerb: 'ربنا يباركه ويحفظه',
            isDirectToChild: false,
            isParentTarget: true,
        };
    }

    return {
        recipientType: 'parent',
        contactOwner: resolvedOwner,
        gender: 'unknown',
        firstName: displayFirst,
        fullName: displayFull,
        salutation,
        childLabel,
        subjectNoun: displayFull,
        pronounYou: 'حضرتك',
        missedVerb: 'مفتقدينكم',
        wasAbsentPhrase: 'مفتقدين وجودكم',
        waitingVerb: 'في انتظاركم',
        kindAdj: 'بخير',
        heroTitle: '',
        blessVerb: 'ربنا يبارككم ويحفظ أسرتكم',
        isDirectToChild: false,
        isParentTarget: true,
    };
}

/**
 * Unified zero-emoji Arabic WhatsApp message generator supporting:
 * - 'quick_contact'
 * - 'visitation' / 'absence_alert'
 * - 'birthday'
 * - 'servant_approval'
 * - 'broadcast'
 */
export function buildSmartWhatsAppMessage(templateType = 'quick_contact', params = {}) {
    const {
        person = {},
        recipientType = templateType === 'servant_approval' ? 'servant' : 'child',
        contactOwner = '',
        className = '',
        serviceName = '',
        role = '',
        sessionLabel = '',
        missedWeeks = 0,
        alertType = 'ABSENCE',
        customBody = '',
        roleLabel = '',
        loginPhone = '',
        uniqueOsraKey = '',
        servantAppUrl = '',
        includeFullNameHeader = false,
    } = params;

    const phrasing = buildRecipientPhrasing({
        person,
        recipientType,
        contactOwner,
        className: className || person?.osraName || person?.className || '',
        serviceName: serviceName || person?.serviceName || '',
        role: role || person?.role || '',
    });

    const cleanClass = String(className || person?.osraName || person?.className || '').trim();
    const classClause = cleanClass ? ` في ${cleanClass}` : ' في الخدمة';

    // 1. QUICK CONTACT (Directory / MasterDashboard / Profile)
    if (templateType === 'quick_contact') {
        if (phrasing.recipientType === 'servant') {
            return `${phrasing.salutation}، نطمئن على حضرتك ونتمنى لك كل خير وبركة من ${CHURCH_SIGNATURE}. ${phrasing.blessVerb}.`;
        }
        if (phrasing.isDirectToChild) {
            return `${phrasing.salutation}، بنطمن عليك ونتمنى تكون دايماً بخير وفرح${classClause}. ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
        }
        return `${phrasing.salutation}، بنطمن على حضراتكم وعلى ${phrasing.subjectNoun}، ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
    }

    // 2. VISITATION / ABSENCE ALERT / SPIRITUAL FOLLOW-UP
    if (templateType === 'visitation' || templateType === 'absence_alert') {
        const sessionPhrase = sessionLabel ? ` (${sessionLabel})` : '';
        const weeksPhrase = missedWeeks >= 2 ? ` منذ ${missedWeeks} أسابيع` : '';

        if (alertType === 'BIRTHDAY') {
            return buildSmartWhatsAppMessage('birthday', params);
        }

        if (alertType === 'NO_CONFESSION') {
            if (phrasing.isDirectToChild) {
                return `${phrasing.salutation}، بنطمن عليك وبنشجعك على الانتظام في سر الاعتراف مع أبونا خلال الفترة الجاية. ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
            }
            return `${phrasing.salutation}، بنطمن على ${phrasing.subjectNoun} وبنشجع الأسرة على متابعة سر الاعتراف مع أبونا خلال الفترة الجاية. ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
        }

        if (alertType === 'NO_COMMUNION') {
            if (phrasing.isDirectToChild) {
                return `${phrasing.salutation}، ${phrasing.missedVerb} جداً في القداس الإلهي والتناول، ${phrasing.waitingVerb} تنور الكنيسة الأسبوع الجاي. ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
            }
            return `${phrasing.salutation}، مفتقدين وجود ${phrasing.subjectNoun} في القداس الإلهي والتناول، و${phrasing.waitingVerb} تنور الكنيسة الأسبوع الجاي. ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
        }

        if (phrasing.recipientType === 'servant') {
            return `${phrasing.salutation}، افتقدناك${sessionPhrase}${classClause}${weeksPhrase} وبنطمن على حضرتك، نتمنى تكون بكل خير وصحة. ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
        }

        if (phrasing.isDirectToChild) {
            const missLine = phrasing.gender === 'female'
                ? `${phrasing.missedVerb} جداً${classClause}${sessionPhrase}${weeksPhrase}، وبنطمن عليكِ تكوني بألف خير.`
                : `${phrasing.missedVerb} جداً${classClause}${sessionPhrase}${weeksPhrase}، وبنطمن عليك تكون بألف خير.`;
            const waitLine = phrasing.gender === 'female'
                ? `${phrasing.waitingVerb} تنورينا المرة الجاية يا ${phrasing.heroTitle}!`
                : phrasing.gender === 'male'
                    ? `${phrasing.waitingVerb} تنورنا المرة الجاية يا ${phrasing.heroTitle}!`
                    : `في انتظاركم تنورونا المرة الجاية.`;
            return `${phrasing.salutation}، ${missLine} ${waitLine} ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
        }

        const parentMissLine =
            phrasing.gender === 'female'
                ? `${phrasing.subjectNoun} ${phrasing.missedVerb} جداً و${phrasing.wasAbsentPhrase}${classClause}${sessionPhrase}${weeksPhrase}، وبنطمن عليها وعلى الأسرة الكريمة.`
                : phrasing.gender === 'male'
                    ? `${phrasing.subjectNoun} ${phrasing.missedVerb} جداً و${phrasing.wasAbsentPhrase}${classClause}${sessionPhrase}${weeksPhrase}، وبنطمن عليه وعلى الأسرة الكريمة.`
                    : `مفتقدين وجود ${phrasing.subjectNoun}${classClause}${sessionPhrase}${weeksPhrase}، وبنطمن على الأسرة الكريمة.`;
        const parentWaitLine =
            phrasing.gender === 'female'
                ? `${phrasing.waitingVerb} تنورنا المرة الجاية.`
                : phrasing.gender === 'male'
                    ? `${phrasing.waitingVerb} ينورنا المرة الجاية.`
                    : `في انتظاركم تنورونا المرة الجاية.`;
        return `${phrasing.salutation}، ${parentMissLine} ${parentWaitLine} ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
    }

    // 3. BIRTHDAY GREETING
    if (templateType === 'birthday') {
        if (phrasing.recipientType === 'servant') {
            const wish = phrasing.gender === 'female'
                ? `كل سنة وحضرتك ${phrasing.kindAdj} وبألف خير وسعادة، وعقبال سنين كتير حلوة مع ربنا يسوع المسيح.`
                : phrasing.gender === 'male'
                    ? `كل سنة وحضرتك ${phrasing.kindAdj} وبألف خير وسعادة، وعقبال سنين كتير حلوة مع ربنا يسوع المسيح.`
                    : `كل سنة وحضرتك بألف خير وسعادة، وعقبال سنين كتير حلوة مع ربنا يسوع المسيح.`;
            return `${phrasing.salutation}، ${wish} ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
        }

        if (phrasing.isDirectToChild) {
            const wish = phrasing.gender === 'female'
                ? `كل سنة و${phrasing.pronounYou} ${phrasing.kindAdj} يا ${phrasing.heroTitle}! عيد ميلاد سعيد مليان فرح وبركة مع بابا يسوع، وعقبال سنين كتير حلوة.`
                : phrasing.gender === 'male'
                    ? `كل سنة و${phrasing.pronounYou} ${phrasing.kindAdj} يا ${phrasing.heroTitle}! عيد ميلاد سعيد مليان فرح وبركة مع بابا يسوع، وعقبال سنين كتير حلوة.`
                    : `كل سنة وأنت بألف خير! عيد ميلاد سعيد مليان فرح وبركة مع بابا يسوع، وعقبال سنين كتير حلوة.`;
            return `${phrasing.salutation}، ${wish} ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
        }

        const parentWish =
            phrasing.gender === 'female'
                ? `كل سنة و${phrasing.subjectNoun} ${phrasing.kindAdj} وبألف خير! عيد ميلاد سعيد لها، و${phrasing.blessVerb} ويفرحكم بها دايماً.`
                : phrasing.gender === 'male'
                    ? `كل سنة و${phrasing.subjectNoun} ${phrasing.kindAdj} وبألف خير! عيد ميلاد سعيد له، و${phrasing.blessVerb} ويفرحكم به دايماً.`
                    : `كل سنة و${phrasing.subjectNoun} بألف خير! عيد ميلاد سعيد، و${phrasing.blessVerb}.`;
        return `${phrasing.salutation}، ${parentWish} - ${CHURCH_SIGNATURE}.`;
    }

    // 4. SERVANT APPROVAL / ACTIVATION
    if (templateType === 'servant_approval') {
        const effectiveRoleLabel =
            roleLabel ||
            (phrasing.gender === 'female' ? 'خادمة فصل' : 'خادم فصل');
        const resolvedService = serviceName || 'خدمة مدارس الأحد والتربية الكنسية';
        const resolvedOsra = cleanClass || resolvedService;

        const lines = [];
        if (includeFullNameHeader) {
            lines.push(`سلام ونعمة يا ${phrasing.fullName}،`);
            if (phrasing.gender === 'female') {
                lines.push(`أختنا الخادمة الغالية ${phrasing.firstName}، نرحب بكِ في خدمة ${CHURCH_SIGNATURE}.`);
            } else if (phrasing.gender === 'male') {
                lines.push(`أخونا الخادم الحبيب ${phrasing.firstName}، نرحب بك في خدمة ${CHURCH_SIGNATURE}.`);
            } else {
                lines.push(`نرحب بك في خدمة ${CHURCH_SIGNATURE}.`);
            }
        } else {
            lines.push(`${phrasing.salutation}،`);
            lines.push(`${phrasing.welcomePhrase} في خدمة ${CHURCH_SIGNATURE}.`);
        }

        lines.push(`${phrasing.approvalVerb} والموافقة على طلب انضمامك وتفعيل حسابك بنجاح، وفيما يلي بيانات دخولك:`);
        lines.push('');
        lines.push(`- الخدمة: ${resolvedService}`);
        lines.push(`- الأسرة / الفصل: ${resolvedOsra}`);
        lines.push(`- الصلاحية: ${effectiveRoleLabel}`);
        if (loginPhone) lines.push(`- رقم الدخول المسجل: ${loginPhone}`);
        if (uniqueOsraKey) lines.push(`- مفتاح الأسرة الخاص: ${uniqueOsraKey}`);
        if (servantAppUrl) {
            lines.push('');
            lines.push('يمكنك الآن الدخول إلى تطبيق الخدام لمتابعة الغياب والمنهج والافتقاد من خلال الرابط:');
            lines.push(servantAppUrl);
        }
        lines.push('');
        lines.push(`${phrasing.blessVerb}.`);
        return lines.join('\n');
    }

    // 5. BROADCAST PERSONALIZATION
    if (templateType === 'broadcast') {
        const body = String(customBody || '').trim();
        if (!body) {
            return `${phrasing.salutation}،\n${CHURCH_SIGNATURE}`;
        }

        const hasPlaceholders = body.includes('{الاسم}') || body.includes('{النداء}');
        if (hasPlaceholders) {
            return body
                .replace(/\{النداء\}/g, phrasing.salutation)
                .replace(/\{الاسم\}/g, phrasing.firstName);
        }

        if (body.startsWith('سلام ونعمة')) {
            return body;
        }

        return `${phrasing.salutation}،\n\n${body}`;
    }

    return `${phrasing.salutation}، ${phrasing.blessVerb} - ${CHURCH_SIGNATURE}.`;
}

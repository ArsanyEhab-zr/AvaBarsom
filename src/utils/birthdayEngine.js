// src/utils/birthdayEngine.js
// Rock-solid local-timezone Birthday Engine for Students & Servants (0 Emojis)

import { normalizeArabicSearchText, toWesternDigits } from './arabicSearch.js';
import { buildWhatsAppLink, normalizeContactPhone, resolvePrimaryContactPhone } from './contactLinks.js';
import { buildSmartWhatsAppMessage, inferArabicGender } from './arabicMessaging.js';

const DAILY_NOTIFIED_PREFIX = 'avabarsom_birthday_daily_notified_';
const BELL_SEEN_PREFIX = 'avabarsom_birthday_bell_seen_';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const MONTH_NAME_MAP = {
    'يناير': 1, 'كانون الثاني': 1, 'january': 1, 'jan': 1,
    'فبراير': 2, 'شباط': 2, 'february': 2, 'feb': 2,
    'مارس': 3, 'اذار': 3, 'آذار': 3, 'march': 3, 'mar': 3,
    'ابريل': 4, 'أبريل': 4, 'إبريل': 4, 'نيسان': 4, 'april': 4, 'apr': 4,
    'مايو': 5, 'ايار': 5, 'أيار': 5, 'may': 5,
    'يونيو': 6, 'يونيه': 6, 'حزيران': 6, 'june': 6, 'jun': 6,
    'يوليو': 7, 'يوليه': 7, 'تموز': 7, 'july': 7, 'jul': 7,
    'اغسطس': 8, 'أغسطس': 8, 'اب': 8, 'آب': 8, 'august': 8, 'aug': 8,
    'سبتمبر': 9, 'ايلول': 9, 'أيلول': 9, 'september': 9, 'sep': 9, 'sept': 9,
    'اكتوبر': 10, 'أكتوبر': 10, 'تشرين الاول': 10, 'october': 10, 'oct': 10,
    'نوفمبر': 11, 'تشرين الثاني': 11, 'november': 11, 'nov': 11,
    'ديسمبر': 12, 'كانون الاول': 12, 'december': 12, 'dec': 12,
};

const NORMALIZED_MONTH_ENTRIES = Object.entries(MONTH_NAME_MAP)
    .map(([label, num]) => [normalizeArabicSearchText(label), num])
    .sort((a, b) => b[0].length - a[0].length);

export function isLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns local calendar date string `YYYY-MM-DD` (NEVER UTC).
 */
export function getLocalTodayKey(referenceDate = new Date()) {
    const d = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

/**
 * Parses ALL birthday formats stored across Firestore / Dexie into `{ month, day, year } | null`:
 * - `YYYY-MM-DD`, `YYYY/MM/DD`, ISO timestamps (stripping time so UTC offset never shifts day)
 * - `DD/MM/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`, `DD/MM`
 * - Arabic month names (`1 نوفمبر 2019`, `29 نوفمبر 2018`) & Arabic-Indic digits (`٢٩/١١/٢٠١٩`)
 */
export function parseBirthdayMonthDay(rawBirthDate) {
    if (rawBirthDate === null || rawBirthDate === undefined) return null;

    if (rawBirthDate instanceof Date && !Number.isNaN(rawBirthDate.getTime())) {
        return {
            month: rawBirthDate.getMonth() + 1,
            day: rawBirthDate.getDate(),
            year: rawBirthDate.getFullYear(),
        };
    }

    const western = toWesternDigits(String(rawBirthDate)).trim();
    if (!western) return null;

    // 1. ISO / YYYY-MM-DD / YYYY/MM/DD (strip time component so UTC never shifts local calendar day)
    const isoMatch = western.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
    if (isoMatch) {
        const year = parseInt(isoMatch[1], 10);
        const month = parseInt(isoMatch[2], 10);
        const day = parseInt(isoMatch[3], 10);
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return { month, day, year: year >= 1900 && year <= 2100 ? year : null };
        }
    }

    // 2. Named Arabic or English month strings (e.g. "29 نوفمبر 2018", "1 نوفمبر 2019", "نوفمبر 29, 2018")
    const normText = normalizeArabicSearchText(western);
    for (const [monthToken, monthNum] of NORMALIZED_MONTH_ENTRIES) {
        // Avoid accidental substring hits on tiny Latin/Arabic tokens by checking boundaries
        const tokenRe = new RegExp(`(?:^|[\\s,/\\-])${monthToken}(?:$|[\\s,/\\-])`);
        if (tokenRe.test(normText) || normText === monthToken) {
            const numbers = (western.match(/\d+/g) || []).map((n) => parseInt(n, 10));
            let year = null;
            let day = null;
            for (const num of numbers) {
                if (num >= 1900 && num <= 2100 && year === null) {
                    year = num;
                } else if (num >= 1 && num <= 31 && day === null) {
                    day = num;
                }
            }
            if (day !== null) {
                return { month: monthNum, day, year };
            }
        }
    }

    // 3. DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (or MM/DD/YYYY when second part > 12)
    const dmyMatch = western.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/);
    if (dmyMatch) {
        const p1 = parseInt(dmyMatch[1], 10);
        const p2 = parseInt(dmyMatch[2], 10);
        let year = dmyMatch[3] ? parseInt(dmyMatch[3], 10) : null;
        if (year !== null && year < 100) {
            year += year >= 30 ? 1900 : 2000;
        }
        if (year !== null && (year < 1900 || year > 2100)) {
            year = null;
        }

        // Standard Egyptian format is DD/MM/YYYY
        if (p2 >= 1 && p2 <= 12 && p1 >= 1 && p1 <= 31) {
            return { month: p2, day: p1, year };
        }
        // Fallback for US MM/DD/YYYY when day > 12
        if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) {
            return { month: p1, day: p2, year };
        }
    }

    // 4. Last-resort Date parser
    const parsed = new Date(western);
    if (!Number.isNaN(parsed.getTime())) {
        return {
            month: parsed.getMonth() + 1,
            day: parsed.getDate(),
            year: parsed.getFullYear(),
        };
    }

    return null;
}

function resolveBirthdayDateInYear(year, month, day) {
    // Handle Feb 29 cleanly on non-leap years -> Feb 28
    if (month === 2 && day === 29 && !isLeapYear(year)) {
        return new Date(year, 1, 28);
    }
    const maxDayInMonth = new Date(year, month, 0).getDate();
    const safeDay = Math.min(day, maxDayInMonth);
    return new Date(year, month - 1, safeDay);
}

/**
 * Calculates integer days remaining until the next birthday using LOCAL device date (never UTC).
 * Returns `{ daysUntil, nextBirthdayDate, ageTurning }`.
 */
export function getDaysUntilNextBirthday(parsedBirthday, referenceDate = new Date()) {
    if (!parsedBirthday || !parsedBirthday.month || !parsedBirthday.day) return null;
    const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    const todayLocal = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());

    let targetYear = todayLocal.getFullYear();
    let targetDate = resolveBirthdayDateInYear(targetYear, parsedBirthday.month, parsedBirthday.day);

    if (targetDate.getTime() < todayLocal.getTime()) {
        targetYear += 1;
        targetDate = resolveBirthdayDateInYear(targetYear, parsedBirthday.month, parsedBirthday.day);
    }

    const daysUntil = Math.round((targetDate.getTime() - todayLocal.getTime()) / MS_PER_DAY);
    const ageTurning =
        parsedBirthday.year && targetYear > parsedBirthday.year && targetYear - parsedBirthday.year <= 110
            ? targetYear - parsedBirthday.year
            : null;

    return {
        daysUntil,
        nextBirthdayDate: targetDate,
        ageTurning,
    };
}

function isRecordActive(record) {
    if (!record || typeof record !== 'object') return false;
    if (record.deleted === true || record.isDeleted === true) return false;
    if (record.mergedIntoCode) return false;
    return Boolean(String(record.name || '').trim());
}

/**
 * Finds today's (`daysUntil === 0`) and upcoming (`1..windowDays`) birthdays for both active children & servants.
 */
export function getUpcomingAndTodayBirthdays({
    children = [],
    servants = [],
    referenceDate = new Date(),
    windowDays = 7,
    osraNameMap = null,
} = {}) {
    const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    const todayBirthdays = [];
    const upcomingBirthdays = [];
    const seenKeys = new Set();

    const resolveClassName = (person) => {
        const sk = String(person.syncKey || person.assignedOsra || '').trim();
        if (osraNameMap && typeof osraNameMap.get === 'function' && sk && osraNameMap.has(sk)) {
            const meta = osraNameMap.get(sk);
            return typeof meta === 'string' ? meta : (meta?.name || sk);
        }
        return String(person.osraName || person.className || person.assignedOsra || sk || '').trim();
    };

    const inspectPerson = (person, personType) => {
        if (!isRecordActive(person)) return;

        let parsed = parseBirthdayMonthDay(person.birthDate);
        if (!parsed && person.birthMonth && person.birthDay) {
            const m = Number(person.birthMonth);
            const d = Number(person.birthDay);
            if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                parsed = { month: m, day: d, year: person.birthYear ? Number(person.birthYear) : null };
            }
        }
        if (!parsed) return;

        const calc = getDaysUntilNextBirthday(parsed, ref);
        if (!calc || calc.daysUntil < 0 || calc.daysUntil > windowDays) return;

        const dedupeId = `${personType}:${String(person.id || person.cloudId || normalizeArabicSearchText(person.name)).trim()}`;
        if (seenKeys.has(dedupeId)) return;
        seenKeys.add(dedupeId);

        const className = resolveClassName(person);
        const gender = inferArabicGender(person, { className, role: person.role });

        let contact = null;
        if (personType === 'servant') {
            const norm = normalizeContactPhone(person.phone);
            contact = norm
                ? { ...norm, contactOwner: 'servant', ownerLabel: '' }
                : { hasPhone: false, rawDisplay: '', telHref: '', whatsappHref: '', smsHref: '', contactOwner: 'servant' };
        } else {
            contact = resolvePrimaryContactPhone(person);
        }

        const birthdayMessage = buildSmartWhatsAppMessage('birthday', {
            person,
            recipientType: personType === 'servant' ? 'servant' : 'child',
            contactOwner: contact.contactOwner,
            className,
        });
        const whatsappUrl = contact.hasPhone ? buildWhatsAppLink(contact, birthdayMessage) : '';

        const item = {
            id: `${personType}_${person.id || dedupeId}`,
            personId: person.id || person.cloudId || '',
            personType,
            person,
            name: String(person.name || '').trim(),
            className,
            role: String(person.role || '').trim(),
            gender,
            birthDate: person.birthDate || '',
            month: parsed.month,
            day: parsed.day,
            birthYear: parsed.year,
            daysUntil: calc.daysUntil,
            isToday: calc.daysUntil === 0,
            ageTurning: calc.ageTurning,
            hasPhone: Boolean(contact.hasPhone),
            rawPhone: contact.rawDisplay || '',
            telHref: contact.telHref || '',
            whatsappUrl,
            birthdayMessage,
        };

        if (calc.daysUntil === 0) {
            todayBirthdays.push(item);
        } else {
            upcomingBirthdays.push(item);
        }
    };

    (children || []).forEach((c) => inspectPerson(c, 'child'));
    (servants || []).forEach((s) => inspectPerson(s, 'servant'));

    todayBirthdays.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    upcomingBirthdays.sort((a, b) => {
        if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
        return a.name.localeCompare(b.name, 'ar');
    });

    return {
        todayKey: getLocalTodayKey(ref),
        todayBirthdays,
        upcomingBirthdays,
        allActive: [...todayBirthdays, ...upcomingBirthdays],
    };
}

/**
 * Checks if a single child/person has their birthday TODAY (local timezone).
 */
export function isPersonBirthdayToday(person, referenceDate = new Date()) {
    if (!person) return null;
    const parsed = parseBirthdayMonthDay(person.birthDate || person);
    if (!parsed) return null;
    const calc = getDaysUntilNextBirthday(parsed, referenceDate);
    if (!calc || calc.daysUntil !== 0) return null;
    return { ...parsed, ...calc, isToday: true };
}

function sanitizeScopeKey(scopeKey = 'default') {
    return String(scopeKey || 'default').trim().replace(/\s+/g, '_') || 'default';
}

export function pruneStaleBirthdayKeys(prefix, referenceDate = new Date(), maxAgeDays = 7) {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
        const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
        const todayLocal = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
        const keysToDelete = [];
        for (let i = 0; i < localStorage.length; i += 1) {
            const k = localStorage.key(i);
            if (!k || !k.startsWith(prefix)) continue;
            const datePart = k.slice(prefix.length, prefix.length + 10);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) continue;
            const [y, m, d] = datePart.split('-').map(Number);
            const keyTime = new Date(y, m - 1, d).getTime();
            const ageDays = Math.round((todayLocal - keyTime) / MS_PER_DAY);
            if (ageDays > maxAgeDays || ageDays < -2) {
                keysToDelete.push(k);
            }
        }
        keysToDelete.forEach((k) => localStorage.removeItem(k));
    } catch (_e) {
        // Ignore storage errors
    }
}

export function getDailyBirthdayStorageKey(scopeKey = 'default', referenceDate = new Date()) {
    return `${DAILY_NOTIFIED_PREFIX}${getLocalTodayKey(referenceDate)}_${sanitizeScopeKey(scopeKey)}`;
}

export function hasDailyBirthdayBeenNotified(scopeKey = 'default', referenceDate = new Date()) {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
    try {
        return localStorage.getItem(getDailyBirthdayStorageKey(scopeKey, referenceDate)) === '1';
    } catch (_e) {
        return false;
    }
}

export function markDailyBirthdayNotified(scopeKey = 'default', referenceDate = new Date()) {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
        pruneStaleBirthdayKeys(DAILY_NOTIFIED_PREFIX, referenceDate, 7);
        localStorage.setItem(getDailyBirthdayStorageKey(scopeKey, referenceDate), '1');
    } catch (_e) {
        // Ignore storage errors
    }
}

export function getBirthdayBellSeenStorageKey(scopeKey = 'default', referenceDate = new Date()) {
    return `${BELL_SEEN_PREFIX}${getLocalTodayKey(referenceDate)}_${sanitizeScopeKey(scopeKey)}`;
}

export function hasBirthdayBellBeenSeenToday(scopeKey = 'default', referenceDate = new Date()) {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
    try {
        return localStorage.getItem(getBirthdayBellSeenStorageKey(scopeKey, referenceDate)) === '1';
    } catch (_e) {
        return false;
    }
}

export function markBirthdayBellSeenToday(scopeKey = 'default', referenceDate = new Date()) {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
        pruneStaleBirthdayKeys(BELL_SEEN_PREFIX, referenceDate, 7);
        localStorage.setItem(getBirthdayBellSeenStorageKey(scopeKey, referenceDate), '1');
    } catch (_e) {
        // Ignore storage errors
    }
}

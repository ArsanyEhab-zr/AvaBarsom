// src/utils/arabicSearch.js
// Smart Arabic text & phone normalization + multi-token search helper for Priest/Admin search

export const ARABIC_MONTH_OPTIONS = [
    { value: 1, label: 'يناير' },
    { value: 2, label: 'فبراير' },
    { value: 3, label: 'مارس' },
    { value: 4, label: 'أبريل' },
    { value: 5, label: 'مايو' },
    { value: 6, label: 'يونيو' },
    { value: 7, label: 'يوليو' },
    { value: 8, label: 'أغسطس' },
    { value: 9, label: 'سبتمبر' },
    { value: 10, label: 'أكتوبر' },
    { value: 11, label: 'نوفمبر' },
    { value: 12, label: 'ديسمبر' },
];

const ARABIC_INDIC_DIGIT_MAP = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

const ARABIC_MONTH_NAME_TO_NUM = {
    'يناير': 1, 'فبراير': 2, 'مارس': 3, 'ابريل': 4, 'إبريل': 4, 'أبريل': 4,
    'مايو': 5, 'يونيو': 6, 'يونيه': 6, 'يوليو': 7, 'يوليه': 7,
    'اغسطس': 8, 'أغسطس': 8, 'سبتمبر': 9, 'اكتوبر': 10, 'أكتوبر': 10,
    'نوفمبر': 11, 'ديسمبر': 12,
};

/**
 * Converts Arabic-Indic and Eastern Arabic numerals to Western ASCII digits (0-9).
 */
export function toWesternDigits(value = '') {
    if (value == null) return '';
    return String(value).replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_DIGIT_MAP[ch] ?? ch);
}

/**
 * Normalizes Arabic & Latin text for forgiving search matching:
 * - Converts Arabic-Indic digits -> 0-9
 * - Strips tashkeel/diacritics & tatweel
 * - Unifies أ/إ/آ/ٱ -> ا, ة -> ه, ى/ئ -> ي, ؤ -> و
 * - Lowercases Latin characters and collapses whitespace
 */
export function normalizeArabicSearchText(value = '') {
    if (value == null) return '';
    return toWesternDigits(value)
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/[ىئ]/g, 'ي')
        .replace(/ؤ/g, 'و')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Extracts Western digits only (ideal for forgiving phone/code search).
 */
export function extractSearchDigits(value = '') {
    return toWesternDigits(value).replace(/\D/g, '');
}

/**
 * Parses a birthDate string (YYYY-MM-DD, DD/MM/YYYY, or Arabic month text) into month 1..12 or null.
 */
export function extractBirthMonthNumber(birthDate = '') {
    if (!birthDate) return null;
    const raw = toWesternDigits(String(birthDate).trim());
    if (!raw) return null;

    const normalizedRaw = normalizeArabicSearchText(raw);
    for (const [monthName, num] of Object.entries(ARABIC_MONTH_NAME_TO_NUM)) {
        if (normalizedRaw.includes(normalizeArabicSearchText(monthName))) {
            return num;
        }
    }

    const parts = raw.split(/[-/.\s]+/).filter(Boolean);
    if (parts.length >= 2) {
        if (/^\d{4}$/.test(parts[0])) {
            const m = parseInt(parts[1], 10);
            if (m >= 1 && m <= 12) return m;
        } else if (/^\d{1,2}$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1])) {
            const p1 = parseInt(parts[0], 10);
            const p2 = parseInt(parts[1], 10);
            if (p2 >= 1 && p2 <= 12 && p1 >= 1 && p1 <= 31) return p2;
            if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) return p1;
        }
    }

    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.getMonth() + 1;
    }
    return null;
}

/**
 * Multi-token search matcher:
 * Every space-separated token in `query` must appear somewhere in the normalized `fields`
 * (or in the digits-only concatenation for numeric phone/code tokens).
 */
export function matchesMultiTokenSearch(query = '', fields = []) {
    const normalizedQuery = normalizeArabicSearchText(query);
    if (!normalizedQuery) return true;

    const tokens = normalizedQuery.split(' ').filter(Boolean);
    if (tokens.length === 0) return true;

    const nonEmptyFields = (Array.isArray(fields) ? fields : [fields]).filter(
        (v) => v !== null && v !== undefined && String(v).trim() !== ''
    );
    const textHaystack = nonEmptyFields.map((v) => normalizeArabicSearchText(v)).join(' ');
    const digitsHaystack = nonEmptyFields.map((v) => extractSearchDigits(v)).filter(Boolean).join(' ');

    return tokens.every((token) => {
        if (textHaystack.includes(token)) return true;
        const tokenDigits = extractSearchDigits(token);
        if (tokenDigits.length >= 2 && digitsHaystack.includes(tokenDigits)) return true;
        return false;
    });
}

/**
 * Collects all searchable text & phone fields for a student record.
 */
export function buildChildSearchFields(child = {}, osraMeta = {}) {
    const notesTexts = Array.isArray(child.notes)
        ? child.notes.map((n) => (typeof n === 'string' ? n : n?.text || ''))
        : (typeof child.notes === 'string' ? [child.notes] : []);
    return [
        child.name,
        child.childPhone,
        child.fatherPhone,
        child.motherPhone,
        child.phone,
        child.id,
        child.code,
        child.studentCode,
        child.cloudId,
        child.qrId,
        child.syncKey,
        child.className,
        child.osraName,
        child.serviceName,
        osraMeta.name,
        osraMeta.serviceName,
        child.address,
        child.street,
        child.area,
        child.detailedAddress,
        child.specialNotes,
        child.confessionFather,
        child.fatherConfessor,
        ...notesTexts,
    ];
}

/**
 * Collects all searchable text & phone fields for a servant record.
 */
export function buildServantSearchFields(servant = {}, osraMeta = {}) {
    const notesTexts = Array.isArray(servant.notes)
        ? servant.notes.map((n) => (typeof n === 'string' ? n : n?.text || ''))
        : (typeof servant.notes === 'string' ? [servant.notes] : []);
    return [
        servant.name,
        servant.phone,
        servant.role,
        servant.assignedOsra,
        servant.assignedClassName,
        servant.className,
        servant.osraName,
        servant.serviceName,
        servant.syncKey,
        osraMeta.name,
        osraMeta.serviceName,
        servant.address,
        servant.detailedAddress,
        servant.id,
        ...notesTexts,
    ];
}

/**
 * Finds active students with an exact or strongly similar normalized Arabic name.
 * Never deletes or mutates records; used purely for pre-save duplicate-name confirmation.
 *
 * @param {string} candidateName
 * @param {Array} activeChildren
 * @param {string|null} excludeChildId
 * @param {string} preferredSyncKey
 * @returns {Array<{ child: Object, matchType: 'exact'|'prefix3'|'prefix2', sameClass: boolean }>}
 */
export function findSimilarActiveChildren(candidateName = '', activeChildren = [], excludeChildId = null, preferredSyncKey = '') {
    const normCandidate = normalizeArabicSearchText(candidateName);
    if (!normCandidate) return [];
    const candidateTokens = normCandidate.split(' ').filter(Boolean);
    if (candidateTokens.length < 2) return [];

    const excludeSet = new Set(
        (Array.isArray(excludeChildId) ? excludeChildId : [excludeChildId])
            .filter((v) => v != null && String(v).trim() !== '')
            .map((v) => String(v).trim())
    );
    const prefKey = String(preferredSyncKey || '').trim();
    const results = [];
    const seenIds = new Set();

    for (const child of (Array.isArray(activeChildren) ? activeChildren : [])) {
        if (!child || child.isDeleted === true || child.deleted === true) continue;
        const rawName = String(child.name || '').trim();
        if (!rawName) continue;

        const childIds = [
            child.id,
            child.cloudId,
            ...(Array.isArray(child.aliasIds) ? child.aliasIds : [])
        ].filter((v) => v != null && String(v).trim() !== '').map(String);

        if (excludeSet.size > 0 && childIds.some((cid) => excludeSet.has(cid))) continue;

        const dedupKey = childIds[0] || `${child.syncKey || ''}::${rawName}`;
        if (seenIds.has(dedupKey)) continue;

        const normChild = normalizeArabicSearchText(rawName);
        if (!normChild) continue;
        const childTokens = normChild.split(' ').filter(Boolean);

        let matchType = null;
        if (normChild === normCandidate) {
            matchType = 'exact';
        } else if (
            candidateTokens.length >= 3 &&
            childTokens.length >= 3 &&
            candidateTokens[0] === childTokens[0] &&
            candidateTokens[1] === childTokens[1] &&
            candidateTokens[2] === childTokens[2]
        ) {
            matchType = 'prefix3';
        } else if (
            candidateTokens.length === 2 &&
            childTokens.length >= 2 &&
            candidateTokens[0] === childTokens[0] &&
            candidateTokens[1] === childTokens[1]
        ) {
            matchType = 'prefix2';
        }

        if (matchType) {
            seenIds.add(dedupKey);
            results.push({
                child,
                matchType,
                sameClass: Boolean(prefKey && String(child.syncKey || '').trim() === prefKey)
            });
        }
    }

    const rank = { exact: 0, prefix3: 1, prefix2: 2 };
    return results.sort((a, b) => {
        if (a.sameClass !== b.sameClass) return a.sameClass ? -1 : 1;
        if (rank[a.matchType] !== rank[b.matchType]) return rank[a.matchType] - rank[b.matchType];
        return String(a.child.name || '').localeCompare(String(b.child.name || ''), 'ar');
    });
}

// src/utils/contactLinks.js
// Shared phone normalization and Call / WhatsApp / SMS link resolver for students & parents.

import { toWesternDigits } from './arabicSearch.js';

const OWNER_LABELS = {
    father: 'الأب',
    mother: 'الأم',
    child: 'المخدوم',
    unknown: '',
};

/**
 * Normalizes a raw Egyptian or international phone string into consistent Call, WhatsApp, and SMS links
 * guaranteed to target the exact same underlying phone number.
 */
export function normalizeContactPhone(rawPhone = '') {
    if (rawPhone === null || rawPhone === undefined) return null;
    const western = toWesternDigits(String(rawPhone)).trim();
    if (!western) return null;

    const hadPlus = western.startsWith('+');
    let digits = western.replace(/\D/g, '');
    if (digits.length < 7 || /^0+$/.test(digits)) return null;

    let hadInternationalPrefix = hadPlus;
    if (digits.startsWith('00')) {
        digits = digits.slice(2);
        hadInternationalPrefix = true;
    }

    if (digits.length < 7 || /^0+$/.test(digits)) return null;

    // 1. Egyptian mobile with accidental extra 0 after country code: 20010xxxxxxxx (13 digits)
    if (/^2001[0125]\d{8}$/.test(digits)) {
        const local = digits.slice(2); // 01xxxxxxxxx
        const waDigits = `2${local}`; // 201xxxxxxxxx
        return {
            hasPhone: true,
            isEgyptian: true,
            rawDisplay: local,
            whatsappDigits: waDigits,
            telHref: `tel:${local}`,
            whatsappHref: `https://wa.me/${waDigits}`,
            smsHref: `sms:${local}`,
        };
    }

    // 2. Egyptian mobile with country code: 2010xxxxxxxx (12 digits)
    if (/^201[0125]\d{8}$/.test(digits)) {
        const local = `0${digits.slice(2)}`; // 01xxxxxxxxx
        return {
            hasPhone: true,
            isEgyptian: true,
            rawDisplay: local,
            whatsappDigits: digits,
            telHref: `tel:${local}`,
            whatsappHref: `https://wa.me/${digits}`,
            smsHref: `sms:${local}`,
        };
    }

    // 3. Egyptian mobile local format: 010xxxxxxxx (11 digits)
    if (/^01[0125]\d{8}$/.test(digits)) {
        const waDigits = `2${digits}`; // 201xxxxxxxxx
        return {
            hasPhone: true,
            isEgyptian: true,
            rawDisplay: digits,
            whatsappDigits: waDigits,
            telHref: `tel:${digits}`,
            whatsappHref: `https://wa.me/${waDigits}`,
            smsHref: `sms:${digits}`,
        };
    }

    // 4. Egyptian mobile missing leading 0: 10xxxxxxxx (10 digits)
    if (!hadInternationalPrefix && /^1[0125]\d{8}$/.test(digits)) {
        const local = `0${digits}`;
        const waDigits = `20${digits}`;
        return {
            hasPhone: true,
            isEgyptian: true,
            rawDisplay: local,
            whatsappDigits: waDigits,
            telHref: `tel:${local}`,
            whatsappHref: `https://wa.me/${waDigits}`,
            smsHref: `sms:${local}`,
        };
    }

    // 5. Other Egyptian local numbers starting with 0 (e.g. landlines like 02xxxxxxxx)
    if (!hadInternationalPrefix && digits.startsWith('0')) {
        const waDigits = `20${digits.slice(1)}`;
        return {
            hasPhone: true,
            isEgyptian: true,
            rawDisplay: digits,
            whatsappDigits: waDigits,
            telHref: `tel:${digits}`,
            whatsappHref: `https://wa.me/${waDigits}`,
            smsHref: `sms:${digits}`,
        };
    }

    // 6. International number (already carries country code)
    const internationalDisplay = `+${digits}`;
    return {
        hasPhone: true,
        isEgyptian: false,
        rawDisplay: internationalDisplay,
        whatsappDigits: digits,
        telHref: `tel:${internationalDisplay}`,
        whatsappHref: `https://wa.me/${digits}`,
        smsHref: `sms:${internationalDisplay}`,
    };
}

/**
 * Builds a WhatsApp link with an optional pre-filled UTF-8 message for a resolved contact or raw phone.
 */
export function buildWhatsAppLink(contactOrRaw, message = '') {
    const resolved =
        contactOrRaw && typeof contactOrRaw === 'object'
            ? contactOrRaw
            : normalizeContactPhone(contactOrRaw);
    if (!resolved?.hasPhone || !resolved.whatsappDigits) return '';
    const base = `https://wa.me/${resolved.whatsappDigits}`;
    return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/**
 * Builds a native SMS link with an optional pre-filled body for a resolved contact or raw phone.
 */
export function buildSmsLink(contactOrRaw, message = '') {
    const resolved =
        contactOrRaw && typeof contactOrRaw === 'object'
            ? contactOrRaw
            : normalizeContactPhone(contactOrRaw);
    if (!resolved?.hasPhone || !resolved.smsHref) return '';
    return message ? `${resolved.smsHref}?body=${encodeURIComponent(message)}` : resolved.smsHref;
}

function inferOwnerFromChildPhones(child, normalizedDigits) {
    const compare = (candidate) => {
        const parsed = normalizeContactPhone(candidate);
        return Boolean(parsed && parsed.whatsappDigits === normalizedDigits);
    };
    if (compare(child.fatherPhone)) return 'father';
    if (compare(child.motherPhone)) return 'mother';
    if (compare(child.childPhone)) return 'child';
    if (child.whatsappTarget === 'father' || child.whatsappTarget === 'mother' || child.whatsappTarget === 'child') {
        return child.whatsappTarget;
    }
    return 'unknown';
}

/**
 * Deterministically resolves a student's primary contact phone for Call, WhatsApp, and SMS.
 * Guarantees WhatsApp and SMS target the exact same phone number.
 */
export function resolvePrimaryContactPhone(child = {}) {
    if (!child || typeof child !== 'object') {
        return {
            hasPhone: false,
            rawDisplay: '',
            displayLabel: 'لا يوجد تليفون',
            telHref: '',
            whatsappHref: '',
            smsHref: '',
            whatsappDigits: '',
            contactOwner: 'unknown',
            ownerLabel: '',
        };
    }

    // 1. Prioritize dedicated WhatsApp fields if present & valid
    const dedicatedWhatsapp = child.whatsappPhone || child.whatsapp;
    if (dedicatedWhatsapp) {
        const parsed = normalizeContactPhone(dedicatedWhatsapp);
        if (parsed) {
            const owner = inferOwnerFromChildPhones(child, parsed.whatsappDigits);
            const ownerLabel = OWNER_LABELS[owner] || '';
            return {
                ...parsed,
                contactOwner: owner,
                ownerLabel,
                displayLabel: ownerLabel ? `${ownerLabel}: ${parsed.rawDisplay}` : parsed.rawDisplay,
            };
        }
    }

    // 2. Follow explicit whatsappTarget preference if configured on the student record
    const targetCandidates = [];
    if (child.whatsappTarget === 'child' && child.childPhone) {
        targetCandidates.push({ raw: child.childPhone, owner: 'child' });
    } else if (child.whatsappTarget === 'father' && child.fatherPhone) {
        targetCandidates.push({ raw: child.fatherPhone, owner: 'father' });
    } else if (child.whatsappTarget === 'mother' && child.motherPhone) {
        targetCandidates.push({ raw: child.motherPhone, owner: 'mother' });
    }

    // 3. Deterministic fallback matching InfoDirectory card display order
    targetCandidates.push(
        { raw: child.childPhone, owner: 'child' },
        { raw: child.fatherPhone, owner: 'father' },
        { raw: child.motherPhone, owner: 'mother' },
        { raw: child.phone, owner: 'unknown' }
    );

    for (const candidate of targetCandidates) {
        const parsed = normalizeContactPhone(candidate.raw);
        if (parsed) {
            const owner = candidate.owner;
            const ownerLabel = OWNER_LABELS[owner] || '';
            return {
                ...parsed,
                contactOwner: owner,
                ownerLabel,
                displayLabel: ownerLabel ? `${ownerLabel}: ${parsed.rawDisplay}` : parsed.rawDisplay,
            };
        }
    }

    return {
        hasPhone: false,
        rawDisplay: '',
        displayLabel: 'لا يوجد تليفون',
        telHref: '',
        whatsappHref: '',
        smsHref: '',
        whatsappDigits: '',
        contactOwner: 'unknown',
        ownerLabel: '',
    };
}

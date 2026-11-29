import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import {
    AlertCircle,
    Stethoscope,
    Gift,
    UserMinus,
    ChevronDown,
    ChevronUp,
    Cake,
    PartyPopper,
    MessageCircle,
    Phone,
    Sparkles,
    X
} from 'lucide-react';
import { extractAllOsrasFromSettings, resolveUserAccessScope } from '../utils/notificationScopeEngine';
import { readScopedStorage } from '../utils/tenantConfig';
import { getUpcomingAndTodayBirthdays } from '../utils/birthdayEngine';
import { triggerDailyBirthdayNotification } from '../utils/pwaNotificationService';

export default function SmartAlerts() {
    const [isExpanded, setIsExpanded] = useState(false);
    const [birthdayBanner, setBirthdayBanner] = useState(null);
    const hasAutoExpandedRef = useRef(false);

    const scope = resolveUserAccessScope();
    const allowedKeys = scope.allowedSyncKeys || [];
    const scopeKeySig = allowedKeys.join('|');

    const children = useLiveQuery(async () => {
        if (scope.isParent || scope.isGuest) return [];
        if (scope.isSuperAdmin && !scope.isImpersonating) {
            const allKids = await db.children.toArray();
            return allKids.filter((c) => c && !c.isDeleted && !c.deleted && !c.mergedIntoCode);
        }
        if (allowedKeys.length === 0) return [];
        const kids = allowedKeys.length === 1
            ? await db.children.where('syncKey').equals(allowedKeys[0]).toArray()
            : await db.children.where('syncKey').anyOf(allowedKeys).toArray();
        return kids.filter((c) => c && !c.isDeleted && !c.deleted && !c.mergedIntoCode);
    }, [scopeKeySig, scope.isParent, scope.isGuest, scope.isSuperAdmin, scope.isImpersonating]) || [];

    const attendance = useLiveQuery(async () => {
        if (scope.isParent || scope.isGuest || allowedKeys.length === 0) return [];
        return allowedKeys.length === 1
            ? await db.attendance.where('syncKey').equals(allowedKeys[0]).toArray()
            : await db.attendance.where('syncKey').anyOf(allowedKeys).toArray();
    }, [scopeKeySig, scope.isParent, scope.isGuest]) || [];

    const appSettings = useMemo(() => {
        try {
            const str = readScopedStorage('appSettings');
            return str ? JSON.parse(str) : {};
        } catch {
            return {};
        }
    }, []);

    const osraNameMap = useMemo(() => {
        const list = extractAllOsrasFromSettings(appSettings, [], { includeFallback: true });
        const map = new Map();
        list.forEach((o) => {
            if (o?.syncKey) map.set(String(o.syncKey).trim(), o);
        });
        return map;
    }, [appSettings]);

    const activeServants = useMemo(() => {
        return (appSettings?.servants || []).filter((s) =>
            s &&
            !s.isDeleted &&
            !s.deleted &&
            (scope.isSuperAdmin ||
                allowedKeys.includes(s.syncKey) ||
                allowedKeys.includes(s.osraName) ||
                allowedKeys.includes(s.assignedOsra))
        );
    }, [appSettings, scope.isSuperAdmin, scopeKeySig]);

    const birthdayData = useMemo(() => {
        return getUpcomingAndTodayBirthdays({
            children,
            servants: activeServants,
            windowDays: 7,
            osraNameMap,
        });
    }, [children, activeServants, osraNameMap]);

    const { todayBirthdays, upcomingBirthdays } = birthdayData;

    // Auto-expand when there are birthdays TODAY
    useEffect(() => {
        if (todayBirthdays.length > 0 && !hasAutoExpandedRef.current) {
            hasAutoExpandedRef.current = true;
            setIsExpanded(true);
        }
    }, [todayBirthdays.length]);

    // Active once-per-day birthday notification (OS/PWA + sleek in-app banner)
    const dailyScopeId = scope.isSuperAdmin && !scope.isImpersonating
        ? 'admin_all'
        : (scope.activeSyncKey || scope.stageName || 'servant');

    useEffect(() => {
        if (scope.isParent || scope.isGuest || todayBirthdays.length === 0) return;
        let active = true;
        void triggerDailyBirthdayNotification(todayBirthdays, dailyScopeId).then((res) => {
            if (active && res?.showBanner && res?.payload) {
                setBirthdayBanner({
                    title: res.payload.title,
                    body: res.payload.body,
                    count: todayBirthdays.length,
                });
            }
        });
        return () => {
            active = false;
        };
    }, [todayBirthdays, dailyScopeId, scope.isParent, scope.isGuest]);

    const otherAlerts = useMemo(() => {
        const list = [];
        const allPeople = [...(children || []), ...(activeServants || [])];

        allPeople.forEach((person) => {
            if (person?.medicalStatus?.isSick) {
                list.push({
                    id: `med_${person.id || person.name}`,
                    type: 'medical',
                    message: `${person.name} يحتاج افتقاد مرضي${person.medicalStatus.notes ? ` — ${person.medicalStatus.notes}` : ''}`,
                    priority: 'high',
                });
            }

            // STRICT: ONLY active, non-deleted explicit status === 'absent' service records
            const personAttendance = attendance
                .filter(
                    (a) =>
                        a &&
                        !a.isDeleted &&
                        String(a.childId) === String(person?.id) &&
                        (a.type === 'service' || a.type === 'service_meeting')
                )
                .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
            if (personAttendance.length >= 3) {
                const last3 = personAttendance.slice(0, 3);
                if (last3.every((a) => a.status === 'absent')) {
                    list.push({
                        id: `abs_${person.id || person.name}`,
                        type: 'absence',
                        message: `${person?.name} تغيب لثلاث مرات متتالية!`,
                        priority: 'medium',
                    });
                }
            }
        });

        const pMap = { high: 1, medium: 2 };
        return list.sort((a, b) => (pMap[a.priority] || 9) - (pMap[b.priority] || 9));
    }, [children, activeServants, attendance]);

    const totalCount = todayBirthdays.length + upcomingBirthdays.length + otherAlerts.length;
    if (totalCount === 0) return null;

    const renderBirthdayRow = (item) => {
        const isToday = item.isToday;
        const roleBadge =
            item.personType === 'servant'
                ? (item.gender === 'female' ? 'خادمة' : 'خادم')
                : item.className;
        const ageText = item.ageTurning
            ? (item.gender === 'female' ? `تتم ${item.ageTurning} سنة` : `يتم ${item.ageTurning} سنة`)
            : '';

        return (
            <div
                key={item.id}
                className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all ${
                    isToday
                        ? 'bg-gradient-to-l from-[#FDF3DC] via-[#FBF5E6] to-[#FFFDF9] border-[#C8942E] shadow-xs'
                        : 'bg-[#FFFDF9] border-[#E4D5B7]'
                }`}
            >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                            isToday
                                ? 'bg-[#C8942E] text-white border-[#B07E20] shadow-2xs'
                                : 'bg-[#FAF3E3] text-[#8C621E] border-[#E5D3AF]'
                        }`}
                    >
                        {isToday ? <PartyPopper size={17} /> : <Cake size={16} />}
                    </div>

                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-black text-xs sm:text-sm text-[#1B2A59] leading-snug">
                                {item.name}
                            </span>
                            {isToday ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-[#1B2A59] text-[#F4D078] shrink-0">
                                    <Sparkles size={10} />
                                    <span>اليوم!</span>
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-[#1B2A59] border border-indigo-200/80 shrink-0">
                                    {item.daysUntil === 1 ? 'غداً' : `بعد ${item.daysUntil} أيام`}
                                </span>
                            )}
                            {roleBadge && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EFE0C2]/80 text-[#6E4D14] shrink-0">
                                    {roleBadge}
                                </span>
                            )}
                            {item.personType === 'servant' && item.className && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 shrink-0">
                                    {item.className}
                                </span>
                            )}
                        </div>
                        <p className="text-[11px] font-bold text-[#6E5329] mt-0.5">
                            {isToday
                                ? (item.gender === 'female' ? 'عيد ميلادها اليوم!' : 'عيد ميلاده اليوم!')
                                : `موعد عيد الميلاد: ${item.day}/${item.month}`}
                            {ageText ? ` — ${ageText}` : ''}
                        </p>
                    </div>
                </div>

                {item.hasPhone && (
                    <div className="flex items-center gap-1.5 shrink-0">
                        {item.whatsappUrl && (
                            <a
                                href={item.whatsappUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors"
                            >
                                <MessageCircle size={13} className="shrink-0" />
                                <span>تهنئة واتساب</span>
                            </a>
                        )}
                        {item.telHref && (
                            <a
                                href={item.telHref}
                                title={`اتصال: ${item.rawPhone}`}
                                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap bg-[#FAF4E8] hover:bg-[#1B2A59] text-[#1B2A59] hover:text-[#F4D078] border border-[#DFC48F] transition-colors"
                            >
                                <Phone size={13} className="shrink-0" />
                                <span>اتصال</span>
                            </a>
                        )}
                    </div>
                )}
            </div>
        );
    };

    return (
        <div className="space-y-2.5 mb-4 no-print" dir="rtl">
            {/* In-App Dismissible Today's Birthday Banner (shown once per day on first open) */}
            {birthdayBanner && (
                <div
                    className="rounded-2xl border-2 border-[#C8942E] p-3.5 text-white shadow-md flex items-start justify-between gap-2.5 animate-card-enter"
                    style={{ background: 'linear-gradient(135deg, #162447 0%, #1F3463 68%, #9A6E1C 100%)' }}
                    role="status"
                >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span className="w-9 h-9 rounded-xl bg-amber-400 text-[#162447] flex items-center justify-center shrink-0 shadow-xs">
                            <Cake size={18} />
                        </span>
                        <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-sm font-black text-amber-200 flex items-center gap-1.5">
                                <Sparkles size={13} className="shrink-0" />
                                <span>{birthdayBanner.title}</span>
                            </div>
                            <p className="text-[11px] sm:text-xs font-bold text-indigo-100/95 mt-0.5 leading-relaxed">
                                {birthdayBanner.body}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setBirthdayBanner(null)}
                        aria-label="إغلاق تنبيه عيد الميلاد"
                        className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                        <X size={14} />
                    </button>
                </div>
            )}

            <div className={`coptic-card rounded-2xl border overflow-hidden transition-all ${todayBirthdays.length > 0 ? 'border-[#C8942E] shadow-sm' : 'border-[#DFC48F]'}`}>
                <button
                    type="button"
                    onClick={() => setIsExpanded((prev) => !prev)}
                    className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[#EFE0C2]/45 transition-colors cursor-pointer"
                    aria-expanded={isExpanded}
                >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                            todayBirthdays.length > 0
                                ? 'bg-[#C8942E] text-white border-[#B07E20]'
                                : 'bg-amber-100/90 text-[#8C621E] border-amber-300/60'
                        }`}>
                            {todayBirthdays.length > 0 ? (
                                <Cake size={16} />
                            ) : upcomingBirthdays.length > 0 ? (
                                <Gift size={16} />
                            ) : (
                                <AlertCircle size={16} className="text-rose-600" />
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-black text-xs sm:text-sm text-[#1B2A59] leading-snug">
                                تنبيهات وأعياد ميلاد اليوم والأسبوع ({totalCount})
                            </span>
                            {todayBirthdays.length > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-[#1B2A59] text-[#F4D078] shrink-0">
                                    <PartyPopper size={10} />
                                    <span>{todayBirthdays.length} اليوم!</span>
                                </span>
                            )}
                        </div>
                    </div>
                    <span className="flex items-center gap-1 text-[11px] font-black text-[#8C621E] bg-[#EFE0C2]/80 px-2.5 py-1 rounded-full shrink-0">
                        <span>{isExpanded ? 'إخفاء' : 'عرض'}</span>
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </span>
                </button>

                {isExpanded && (
                    <div className="px-3.5 pb-3.5 pt-2.5 border-t border-[#E7D4AF]/80 space-y-2.5 max-h-96 overflow-y-auto animate-card-enter">
                        {/* 1. TODAY's Birthdays always pinned at the top */}
                        {todayBirthdays.length > 0 && (
                            <div className="space-y-2">
                                <div className="flex items-center gap-1.5 text-[11px] font-black text-[#9A6E1C]">
                                    <Cake size={13} />
                                    <span>أعياد ميلاد اليوم ({todayBirthdays.length})</span>
                                </div>
                                {todayBirthdays.map(renderBirthdayRow)}
                            </div>
                        )}

                        {/* 2. Upcoming 7-Day Birthdays */}
                        {upcomingBirthdays.length > 0 && (
                            <div className="space-y-2">
                                <div className="flex items-center gap-1.5 text-[11px] font-black text-[#1B2A59]">
                                    <Gift size={13} className="text-[#C8942E]" />
                                    <span>أعياد ميلاد قادمة خلال الأسبوع ({upcomingBirthdays.length})</span>
                                </div>
                                {upcomingBirthdays.map(renderBirthdayRow)}
                            </div>
                        )}

                        {/* 3. Medical & Consecutive Absence Alerts */}
                        {otherAlerts.length > 0 && (
                            <div className="space-y-2">
                                {otherAlerts.map((alert) => (
                                    <div
                                        key={alert.id}
                                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border ${
                                            alert.priority === 'high'
                                                ? 'bg-rose-50/90 border-rose-200 text-rose-900'
                                                : 'bg-amber-50/90 border-amber-200 text-amber-900'
                                        }`}
                                    >
                                        <div
                                            className={`p-1.5 rounded-full shrink-0 ${
                                                alert.priority === 'high' ? 'bg-rose-100' : 'bg-amber-100'
                                            }`}
                                        >
                                            {alert.type === 'medical' ? (
                                                <Stethoscope size={16} />
                                            ) : (
                                                <UserMinus size={16} />
                                            )}
                                        </div>
                                        <span className="font-bold text-xs sm:text-sm leading-snug">
                                            {alert.message}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

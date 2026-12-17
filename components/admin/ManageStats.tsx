import React, { useContext, useMemo, useState } from 'react';
import { AppContext } from '../../AppContext';
import { GroupBooking } from '../../types';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell,
    LabelList,
    Tooltip,
    Legend,
} from 'recharts';
import * as XLSX from 'xlsx';
import { DownloadIcon } from '../Icons';

type StatsSubTab = 'classes' | 'groups' | 'global';

const SCHOOL_YEAR_MONTHS: { label: string; monthIndex: number }[] = [
    { label: 'SEPT', monthIndex: 8 },
    { label: 'OCT', monthIndex: 9 },
    { label: 'NOV', monthIndex: 10 },
    { label: 'DÉC', monthIndex: 11 },
    { label: 'JAN', monthIndex: 0 },
    { label: 'FÉV', monthIndex: 1 },
    { label: 'MAR', monthIndex: 2 },
    { label: 'AVR', monthIndex: 3 },
    { label: 'MAI', monthIndex: 4 },
    { label: 'JUIN', monthIndex: 5 },
    { label: 'JUIL', monthIndex: 6 },
    { label: 'AOÛT', monthIndex: 7 },
];

const COLORS = [
    '#3B82F6', // Blue
    '#10B981', // Emerald
    '#F59E0B', // Amber
    '#EF4444', // Red
    '#8B5CF6', // Violet
    '#EC4899', // Pink
    '#06B6D4', // Cyan
    '#F97316', // Orange
    '#84CC16', // Lime
    '#6366F1', // Indigo
    '#D946EF', // Fuchsia
    '#14B8A6', // Teal
    '#F43F5E', // Rose
    '#0EA5E9', // Sky
];

const formatCommuneLabel = (rawName?: string, maxLength = 20): string => {
    if (!rawName) return '';
    let clean = rawName.replace(/\s*\(\d{5}\)$/, '').trim();

    if (clean.length <= maxLength) {
        return clean;
    }

    const subParts = clean.split(/\s+[-/]\s*|\s*[-/]\s+/);
    if (subParts.length > 1 && subParts[0].trim().length > 0) {
        const primary = subParts[0].trim();
        if (primary.length <= maxLength) {
            return primary;
        }
    }

    return clean.slice(0, maxLength - 1).trim() + '…';
};

const formatDateFR = (dateStr: string): string => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatGroupCommuneDisplay = (g: GroupBooking): string => {
    if (g.isOutOfGrandLongwy) {
        return g.commune ? `Hors Grand Longwy (${g.commune})` : 'Hors Grand Longwy';
    }
    return g.commune || 'Non renseignée';
};

const formatGroupStatusLabel = (status: GroupBooking['status']): string => {
    if (status === 'validated') return 'Validé';
    if (status === 'cancelled') return 'Annulé';
    return 'À confirmer';
};

const CommuneYAxisTick: React.FC<any> = ({ x, y, payload }) => {
    if (!payload) return null;
    const fullName = payload.value || '';
    const displayName = formatCommuneLabel(fullName, 20);
    return (
        <g transform={`translate(${x},${y})`}>
            <title>{fullName}</title>
            <text
                x={-8}
                y={3}
                textAnchor="end"
                fill="#374151"
                fontSize={10}
                fontWeight={700}
                className="select-none cursor-help"
            >
                {displayName}
            </text>
        </g>
    );
};

const ManageStats: React.FC = () => {
    const { bookings, groupBookings, animations, settings } = useContext(AppContext);
    const [activeSubTab, setActiveSubTab] = useState<StatsSubTab>('classes');
    const [selectedAnimator, setSelectedAnimator] = useState<string>('all');

    const [startYear, endYear] = useMemo(() => {
        const years = (settings?.activeYear || '').split('-').map(Number);
        if (years.length !== 2 || isNaN(years[0]) || isNaN(years[1])) {
            const currentYear = new Date().getFullYear();
            return [currentYear, currentYear + 1];
        }
        return [years[0], years[1]];
    }, [settings?.activeYear]);

    // Classic bookings in active school year (Oct -> June)
    const activeBookings = useMemo(() => {
        return (bookings || []).filter((b) => {
            const bDate = new Date(b.date.replace(/-/g, '/'));
            const bYear = bDate.getFullYear();
            const bMonth = bDate.getMonth();
            return (bYear === startYear && bMonth >= 9) || (bYear === endYear && bMonth <= 5);
        });
    }, [bookings, startYear, endYear]);

    // Group bookings in active school year (Sept -> Aug)
    const activeGroupBookingsAllStatuses = useMemo(() => {
        return (groupBookings || []).filter((g) => {
            if (!g.date) return false;
            const parts = g.date.split('-');
            if (parts.length !== 3) return false;
            const gYear = parseInt(parts[0], 10);
            const gMonth = parseInt(parts[1], 10) - 1;
            return (gYear === startYear && gMonth >= 8) || (gYear === endYear && gMonth <= 7);
        });
    }, [groupBookings, startYear, endYear]);

    const activeGroupBookings = useMemo(() => {
        return activeGroupBookingsAllStatuses.filter((g) => g.status !== 'cancelled');
    }, [activeGroupBookingsAllStatuses]);

    const cancelledGroupsCount = useMemo(() => {
        return activeGroupBookingsAllStatuses.filter((g) => g.status === 'cancelled').length;
    }, [activeGroupBookingsAllStatuses]);

    const animatorMap = useMemo(() => {
        const map = new Map<string, string>();
        (animations || []).forEach((anim) => {
            if (anim.animator) map.set(anim.id, anim.animator);
        });
        return map;
    }, [animations]);

    const filteredBookings = useMemo(() => {
        return activeBookings.filter((b) => {
            if (selectedAnimator === 'all') return true;
            const bAnimator = animatorMap.get(b.animationId);
            return bAnimator?.trim().toLowerCase() === selectedAnimator.trim().toLowerCase();
        });
    }, [activeBookings, selectedAnimator, animatorMap]);

    const filteredGroupBookings = useMemo(() => {
        return activeGroupBookings.filter((g) => {
            if (selectedAnimator === 'all') return true;
            return (g.animators || []).some(
                (a) => a.trim().toLowerCase() === selectedAnimator.trim().toLowerCase()
            );
        });
    }, [activeGroupBookings, selectedAnimator]);

    // Classic statistics
    const classStats = useMemo(() => {
        const totalClasses = filteredBookings.length;
        const totalStudents = filteredBookings.reduce((sum, b) => sum + (b.studentCount || 0), 0);
        const totalAdults = filteredBookings.reduce((sum, b) => sum + (b.adultCount || 0), 0);

        const byCommune: Record<string, number> = {};
        const communeLabels: Record<string, string> = {};
        const bySchool: Record<string, number> = {};
        const byLevel: Record<string, number> = {};

        filteredBookings.forEach((b) => {
            if (b.isOutOfGrandLongwy) {
                const cleanCommune = 'HORS GRAND LONGWY';
                byCommune[cleanCommune] = (byCommune[cleanCommune] || 0) + 1;
                communeLabels[cleanCommune] = 'Hors Grand Longwy';
            } else if (b.commune) {
                const cleanCommune = b.commune.replace(/\s*\(\d{5}\)$/, '').trim().toUpperCase();
                byCommune[cleanCommune] = (byCommune[cleanCommune] || 0) + 1;

                if (!communeLabels[cleanCommune] || (b.commune.includes('(') && !communeLabels[cleanCommune].includes('('))) {
                    communeLabels[cleanCommune] = b.commune;
                }
            }
            if (b.schoolName) bySchool[b.schoolName] = (bySchool[b.schoolName] || 0) + 1;
            if (b.classLevel) {
                const levels = b.classLevel.split(',').map((l) => l.trim()).filter(Boolean);
                levels.forEach((level) => {
                    byLevel[level] = (byLevel[level] || 0) + 1;
                });
            }
        });

        const communeData = Object.entries(byCommune)
            .map(([cleanName, value]) => ({
                name: communeLabels[cleanName] || cleanName,
                value,
            }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 10);

        const levelData = Object.entries(byLevel)
            .map(([name, value]) => ({ name, value }))
            .sort((a, b) => b.value - a.value);

        return {
            totalClasses,
            totalStudents,
            totalAdults,
            communeData,
            levelData,
            schoolCount: Object.keys(bySchool).length,
            communeCount: Object.keys(byCommune).length,
        };
    }, [filteredBookings]);

    // Group statistics (multi-animator attribution, excluding cancelled)
    const groupStats = useMemo(() => {
        const totalGroups = filteredGroupBookings.length;
        const totalChildren = filteredGroupBookings.reduce((sum, g) => sum + (g.studentCount || 0), 0);
        const totalAdults = filteredGroupBookings.reduce((sum, g) => sum + (g.adultCount || 0), 0);
        const totalParticipants = totalChildren + totalAdults;

        const byCommune: Record<string, number> = {};
        const communeLabels: Record<string, string> = {};
        const byStructure: Record<string, number> = {};
        const byAnimator: Record<string, { name: string; count: number; participants: number }> = {};

        filteredGroupBookings.forEach((g) => {
            if (g.isOutOfGrandLongwy) {
                const cleanCommune = 'HORS GRAND LONGWY';
                byCommune[cleanCommune] = (byCommune[cleanCommune] || 0) + 1;
                communeLabels[cleanCommune] = 'Hors Grand Longwy';
            } else if (g.commune && g.commune.trim()) {
                const cleanCommune = g.commune.replace(/\s*\(\d{5}\)$/, '').trim().toUpperCase();
                byCommune[cleanCommune] = (byCommune[cleanCommune] || 0) + 1;

                if (!communeLabels[cleanCommune] || (g.commune.includes('(') && !communeLabels[cleanCommune].includes('('))) {
                    communeLabels[cleanCommune] = g.commune;
                }
            }

            if (g.structure && g.structure.trim()) {
                const normStruct = g.structure.trim().toUpperCase();
                byStructure[normStruct] = (byStructure[normStruct] || 0) + 1;
            }

            const participants = (g.studentCount || 0) + (g.adultCount || 0);
            const animList = g.animators || [];
            if (animList.length > 0) {
                animList.forEach((rawName) => {
                    const cleanName = rawName.trim();
                    if (!cleanName) return;
                    const key = cleanName.toLowerCase();
                    if (!byAnimator[key]) {
                        byAnimator[key] = { name: cleanName, count: 0, participants: 0 };
                    }
                    byAnimator[key].count += 1;
                    byAnimator[key].participants += participants;
                });
            }
        });

        const communeData = Object.entries(byCommune)
            .map(([cleanName, value]) => ({
                name: communeLabels[cleanName] || cleanName,
                value,
            }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 10);

        const animatorData = Object.values(byAnimator)
            .sort((a, b) => b.count - a.count || b.participants - a.participants)
            .map((entry) => ({
                name: entry.name,
                value: entry.count,
                participants: entry.participants,
            }));

        return {
            totalGroups,
            totalChildren,
            totalAdults,
            totalParticipants,
            structureCount: Object.keys(byStructure).length,
            communeCount: Object.keys(byCommune).length,
            communeData,
            animatorData,
        };
    }, [filteredGroupBookings]);

    // Global combined statistics (Classes + Groupes)
    const globalStats = useMemo(() => {
        const monthlyData = SCHOOL_YEAR_MONTHS.map(({ label, monthIndex }) => {
            const targetYear = monthIndex >= 8 ? startYear : endYear;

            const classesCount = filteredBookings.filter((b) => {
                const parts = b.date.split('-');
                if (parts.length !== 3) return false;
                return parseInt(parts[0], 10) === targetYear && parseInt(parts[1], 10) - 1 === monthIndex;
            }).length;

            const groupsCount = filteredGroupBookings.filter((g) => {
                const parts = g.date.split('-');
                if (parts.length !== 3) return false;
                return parseInt(parts[0], 10) === targetYear && parseInt(parts[1], 10) - 1 === monthIndex;
            }).length;

            return {
                month: label,
                classes: classesCount,
                groups: groupsCount,
                total: classesCount + groupsCount,
            };
        });

        const combinedCommuneKeys = new Set<string>();
        filteredBookings.forEach((b) => {
            if (b.isOutOfGrandLongwy) combinedCommuneKeys.add('HORS GRAND LONGWY');
            else if (b.commune) combinedCommuneKeys.add(b.commune.replace(/\s*\(\d{5}\)$/, '').trim().toUpperCase());
        });
        filteredGroupBookings.forEach((g) => {
            if (g.isOutOfGrandLongwy) combinedCommuneKeys.add('HORS GRAND LONGWY');
            else if (g.commune && g.commune.trim()) combinedCommuneKeys.add(g.commune.replace(/\s*\(\d{5}\)$/, '').trim().toUpperCase());
        });

        const totalReceptions = classStats.totalClasses + groupStats.totalGroups;
        const totalChildren = classStats.totalStudents + groupStats.totalChildren;
        const totalAdults = classStats.totalAdults + groupStats.totalAdults;
        const totalParticipants = totalChildren + totalAdults;
        const totalEntities = classStats.schoolCount + groupStats.structureCount;

        return {
            monthlyData,
            totalReceptions,
            totalChildren,
            totalAdults,
            totalParticipants,
            totalEntities,
            totalCommunes: combinedCommuneKeys.size,
        };
    }, [filteredBookings, filteredGroupBookings, classStats, groupStats, startYear, endYear]);

    const handleExportClassesExcel = () => {
        const exportData = filteredBookings.map((b) => ({
            'Date': b.date,
            'Heure': `${b.time}h`,
            'Animation': b.animationTitle,
            'Commune': b.isOutOfGrandLongwy
                ? b.commune
                    ? `Hors Grand Longwy (${b.commune})`
                    : 'Hors Grand Longwy'
                : b.commune,
            'École': b.schoolName,
            'Niveau': b.classLevel,
            'Élèves': b.studentCount,
            'Adultes': b.adultCount || 0,
            'Enseignant': b.teacherName,
            'Email': b.email,
            'Téléphone': b.phoneNumber,
        }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Statistiques');
        XLSX.writeFile(wb, `Statistiques_Reservations_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    const handleExportGroupsExcel = () => {
        const exportData = [...filteredGroupBookings]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((g) => ({
                'Date': formatDateFR(g.date),
                'Horaire': g.time || '',
                'Animateur(s)': (g.animators || []).join(', '),
                'Structure': g.structure,
                'Public / Niveau': g.audienceLevel || '',
                'Commune': formatGroupCommuneDisplay(g),
                'Enfants': g.studentCount ?? 0,
                'Adultes': g.adultCount ?? 0,
                'Total participants': (g.studentCount ?? 0) + (g.adultCount ?? 0),
                'Contact': g.contactName,
                'Téléphone': g.phoneNumber || '',
                'Thème': g.theme,
                'Statut': formatGroupStatusLabel(g.status),
                'Note': g.note || '',
            }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Accueils de groupes');
        XLSX.writeFile(wb, `Statistiques_Groupes_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    const handleExportGlobalExcel = () => {
        const summaryRows = [
            {
                'Indicateur': "Nombre d'accueils",
                'Accueils de classes': classStats.totalClasses,
                'Accueils de groupes': groupStats.totalGroups,
                'Total global': globalStats.totalReceptions,
            },
            {
                'Indicateur': 'Enfants / Élèves',
                'Accueils de classes': classStats.totalStudents,
                'Accueils de groupes': groupStats.totalChildren,
                'Total global': globalStats.totalChildren,
            },
            {
                'Indicateur': 'Adultes',
                'Accueils de classes': classStats.totalAdults,
                'Accueils de groupes': groupStats.totalAdults,
                'Total global': globalStats.totalAdults,
            },
            {
                'Indicateur': 'Total participants',
                'Accueils de classes': classStats.totalStudents + classStats.totalAdults,
                'Accueils de groupes': groupStats.totalParticipants,
                'Total global': globalStats.totalParticipants,
            },
            {
                'Indicateur': 'Écoles / Structures distinctes',
                'Accueils de classes': classStats.schoolCount,
                'Accueils de groupes': groupStats.structureCount,
                'Total global': globalStats.totalEntities,
            },
            {
                'Indicateur': 'Communes représentées',
                'Accueils de classes': classStats.communeCount,
                'Accueils de groupes': groupStats.communeCount,
                'Total global': globalStats.totalCommunes,
            },
        ];

        const classRows = [...filteredBookings]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((b) => ({
                'Date': formatDateFR(b.date),
                'Heure': `${b.time}h`,
                'Animation': b.animationTitle,
                'Animateur': animatorMap.get(b.animationId) || '',
                'Commune': b.isOutOfGrandLongwy
                    ? b.commune
                        ? `Hors Grand Longwy (${b.commune})`
                        : 'Hors Grand Longwy'
                    : b.commune,
                'École': b.schoolName,
                'Niveau': b.classLevel,
                'Élèves': b.studentCount,
                'Adultes': b.adultCount || 0,
            }));

        const groupRows = [...filteredGroupBookings]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((g) => ({
                'Date': formatDateFR(g.date),
                'Horaire': g.time || '',
                'Animateur(s)': (g.animators || []).join(', '),
                'Structure': g.structure,
                'Public / Niveau': g.audienceLevel || '',
                'Commune': formatGroupCommuneDisplay(g),
                'Enfants': g.studentCount ?? 0,
                'Adultes': g.adultCount ?? 0,
                'Total participants': (g.studentCount ?? 0) + (g.adultCount ?? 0),
                'Thème': g.theme,
                'Statut': formatGroupStatusLabel(g.status),
            }));

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Synthèse');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(classRows), 'Accueils de classes');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groupRows), 'Accueils de groupes');
        XLSX.writeFile(wb, `Statistiques_Globales_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    const getAnimatorCountForSelect = (animName: string): number => {
        const lower = animName.trim().toLowerCase();
        const classCount = activeBookings.filter((b) => {
            const bAnim = animatorMap.get(b.animationId);
            return bAnim?.trim().toLowerCase() === lower;
        }).length;
        const groupCount = activeGroupBookings.filter((g) =>
            (g.animators || []).some((a) => a.trim().toLowerCase() === lower)
        ).length;

        if (activeSubTab === 'classes') return classCount;
        if (activeSubTab === 'groups') return groupCount;
        return classCount + groupCount;
    };

    const totalForAllSelect =
        activeSubTab === 'classes'
            ? activeBookings.length
            : activeSubTab === 'groups'
            ? activeGroupBookings.length
            : activeBookings.length + activeGroupBookings.length;

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Sub-navigation tabs */}
            <div className="bg-white p-2 rounded-2xl shadow-sm border border-gray-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 bg-gray-100/80 p-1 rounded-xl">
                    <button
                        type="button"
                        onClick={() => setActiveSubTab('classes')}
                        className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
                            activeSubTab === 'classes'
                                ? 'bg-white text-blue-600 shadow-sm'
                                : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                        Accueils de classes
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSubTab('groups')}
                        className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
                            activeSubTab === 'groups'
                                ? 'bg-white text-emerald-600 shadow-sm'
                                : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                        Accueils de groupes
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSubTab('global')}
                        className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
                            activeSubTab === 'global'
                                ? 'bg-white text-indigo-600 shadow-sm'
                                : 'text-gray-600 hover:text-gray-900'
                        }`}
                    >
                        Vue globale
                    </button>
                </div>

                {activeSubTab !== 'classes' && cancelledGroupsCount > 0 && (
                    <p className="text-xs text-gray-500 px-2">
                        <span className="font-bold text-gray-700 tabular-nums">{cancelledGroupsCount}</span>{' '}
                        {cancelledGroupsCount > 1 ? 'accueils annulés exclus' : 'accueil annulé exclu'} des statistiques
                    </p>
                )}
            </div>

            {/* Filter Row */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-col">
                    <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">
                        {activeSubTab === 'classes' && 'Statistiques — Accueils de classes'}
                        {activeSubTab === 'groups' && 'Statistiques — Accueils de groupes'}
                        {activeSubTab === 'global' && 'Statistiques — Vue globale'}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                        {activeSubTab === 'classes' && (
                            <>
                                Interventions classiques de l&apos;année <strong>{settings?.activeYear || ''}</strong> (Octobre à Juin)
                            </>
                        )}
                        {activeSubTab === 'groups' && (
                            <>
                                Accueils de groupes de l&apos;année <strong>{settings?.activeYear || ''}</strong> (Septembre à Août, hors annulés)
                            </>
                        )}
                        {activeSubTab === 'global' && (
                            <>
                                Synthèse combinée classes + groupes pour l&apos;année <strong>{settings?.activeYear || ''}</strong> (hors accueils annulés)
                            </>
                        )}
                    </p>
                </div>
                <div className="flex items-center gap-3 w-full md:w-auto">
                    <label htmlFor="animator-filter" className="text-xs font-black text-gray-400 uppercase tracking-widest shrink-0">
                        Animateur :
                    </label>
                    <select
                        id="animator-filter"
                        value={selectedAnimator}
                        onChange={(e) => setSelectedAnimator(e.target.value)}
                        className="w-full md:w-64 px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl font-bold focus:ring-2 focus:ring-indigo-500 outline-none text-sm text-gray-700 transition-all cursor-pointer"
                    >
                        <option value="all">Tous les animateurs ({totalForAllSelect})</option>
                        {(settings?.animators || []).map((anim) => (
                            <option key={anim.name} value={anim.name}>
                                {anim.name} ({getAnimatorCountForSelect(anim.name)})
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {/* SUB-TAB 1: ACCUEILS DE CLASSES */}
            {activeSubTab === 'classes' && (
                <>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Classes accueillies</span>
                            <span className="text-4xl font-black text-blue-600 tabular-nums">{classStats.totalClasses}</span>
                        </div>
                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Enfants sensibilisés</span>
                            <span className="text-4xl font-black text-green-600 tabular-nums">{classStats.totalStudents}</span>
                        </div>
                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Écoles partenaires</span>
                            <span className="text-4xl font-black text-purple-600 tabular-nums">{classStats.schoolCount}</span>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-gray-100 min-h-[460px]">
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">Top 10 des Communes</h3>
                                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Survoler pour détails</span>
                            </div>
                            <div className="h-[340px] w-full" style={{ minHeight: '340px' }}>
                                {classStats.communeData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height={340}>
                                        <BarChart data={classStats.communeData} layout="vertical" margin={{ left: 10, right: 35, top: 10, bottom: 10 }}>
                                            <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#f0f0f0" />
                                            <XAxis type="number" hide />
                                            <YAxis
                                                dataKey="name"
                                                type="category"
                                                width={140}
                                                interval={0}
                                                tick={<CommuneYAxisTick />}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <Tooltip
                                                formatter={(value: any) => [`${value} réservation${Number(value) > 1 ? 's' : ''}`, 'Fréquentation']}
                                                labelFormatter={(label: any) => `Commune : ${label}`}
                                                contentStyle={{
                                                    backgroundColor: '#1E293B',
                                                    borderColor: '#334155',
                                                    borderRadius: '0.75rem',
                                                    color: '#F8FAFC',
                                                    fontSize: '12px',
                                                    fontWeight: 'bold',
                                                    padding: '8px 12px',
                                                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.2)',
                                                }}
                                                itemStyle={{ color: '#93C5FD', fontWeight: 800 }}
                                                cursor={{ fill: 'rgba(59, 130, 246, 0.05)' }}
                                            />
                                            <Bar dataKey="value" fill="#3B82F6" radius={[0, 4, 4, 0]} barSize={20}>
                                                <LabelList dataKey="value" position="right" offset={10} style={{ fontSize: 10, fontWeight: '900', fill: '#3B82F6' }} />
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex items-center justify-center text-gray-400 italic text-sm">Aucune donnée disponible</div>
                                )}
                            </div>
                        </div>

                        <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-gray-100 min-h-[460px]">
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">Répartition par Niveau</h3>
                                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Survoler pour détails</span>
                            </div>
                            <div className="h-[340px] w-full" style={{ minHeight: '340px' }}>
                                {classStats.levelData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height={340}>
                                        <PieChart margin={{ top: 20, right: 60, bottom: 20, left: 60 }}>
                                            <Tooltip
                                                formatter={(value: any) => [`${value} classe${Number(value) > 1 ? 's' : ''}`, 'Effectif']}
                                                contentStyle={{
                                                    backgroundColor: '#1E293B',
                                                    borderColor: '#334155',
                                                    borderRadius: '0.75rem',
                                                    color: '#F8FAFC',
                                                    fontSize: '12px',
                                                    fontWeight: 'bold',
                                                    padding: '8px 12px',
                                                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.2)',
                                                }}
                                                itemStyle={{ color: '#F3F4F6', fontWeight: 800 }}
                                            />
                                            <Pie
                                                data={classStats.levelData}
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={50}
                                                outerRadius={75}
                                                paddingAngle={5}
                                                dataKey="value"
                                                label={({ name, value }) => `${name} (${value})`}
                                            >
                                                {classStats.levelData.map((entry, index) => (
                                                    <Cell key={`cell-${entry.name}-${index}`} fill={COLORS[index % COLORS.length]} />
                                                ))}
                                            </Pie>
                                        </PieChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex items-center justify-center text-gray-400 italic text-sm">Aucune donnée disponible</div>
                                )}
                            </div>
                            <div className="flex flex-wrap justify-center gap-4 mt-4">
                                {classStats.levelData.map((entry, index) => (
                                    <div key={entry.name} className="flex items-center gap-2">
                                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }}></div>
                                        <span className="text-[10px] font-bold text-gray-600 uppercase tracking-tight">{entry.name}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Detailed Table Section */}
                    <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
                        <div className="px-8 py-6 border-b border-gray-50 flex flex-wrap justify-between items-center gap-4 bg-gray-50/30">
                            <div>
                                <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">Détails des Réservations</h3>
                                <p className="text-xs text-gray-500 mt-1">Liste exhaustive des interventions réalisées</p>
                            </div>
                            <button
                                type="button"
                                onClick={handleExportClassesExcel}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-xs font-bold hover:bg-green-700 transition-all shadow-lg shadow-green-100 whitespace-nowrap cursor-pointer"
                            >
                                <DownloadIcon className="w-4 h-4" />
                                Exporter Excel
                            </button>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-gray-50/50">
                                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Date</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Commune</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">École</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Niveau</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Élèves</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Animation</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {filteredBookings.length > 0 ? (
                                        [...filteredBookings]
                                            .sort((a, b) => b.date.localeCompare(a.date))
                                            .map((b) => (
                                                <tr key={b.id} className="hover:bg-gray-50/50 transition-colors">
                                                    <td className="px-6 py-4 text-xs font-bold text-gray-700 tabular-nums">{b.date}</td>
                                                    <td className="px-6 py-4 text-xs text-gray-600">
                                                        {b.isOutOfGrandLongwy
                                                            ? b.commune
                                                                ? `Hors Grand Longwy (${b.commune})`
                                                                : 'Hors Grand Longwy'
                                                            : b.commune}
                                                    </td>
                                                    <td className="px-6 py-4 text-xs text-gray-600">{b.schoolName}</td>
                                                    <td className="px-6 py-4 text-xs font-black text-blue-600">{b.classLevel}</td>
                                                    <td className="px-6 py-4 text-xs text-center font-bold text-gray-700 tabular-nums">{b.studentCount}</td>
                                                    <td className="px-6 py-4 text-xs text-gray-500 italic">{b.animationTitle}</td>
                                                </tr>
                                            ))
                                    ) : (
                                        <tr>
                                            <td colSpan={6} className="px-6 py-12 text-center text-gray-400 italic text-sm">
                                                Aucune réservation enregistrée
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {/* SUB-TAB 2: ACCUEILS DE GROUPES */}
            {activeSubTab === 'groups' && (
                <>
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                        <div className="bg-white p-5 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">Accueils</span>
                            <span className="text-3xl font-black text-emerald-600 tabular-nums">{groupStats.totalGroups}</span>
                        </div>
                        <div className="bg-white p-5 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">Enfants</span>
                            <span className="text-3xl font-black text-blue-600 tabular-nums">{groupStats.totalChildren}</span>
                        </div>
                        <div className="bg-white p-5 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">Adultes</span>
                            <span className="text-3xl font-black text-amber-600 tabular-nums">{groupStats.totalAdults}</span>
                        </div>
                        <div className="bg-white p-5 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">Total participants</span>
                            <span className="text-3xl font-black text-indigo-600 tabular-nums">{groupStats.totalParticipants}</span>
                        </div>
                        <div className="col-span-2 lg:col-span-1 bg-white p-5 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">Structures distinctes</span>
                            <span className="text-3xl font-black text-purple-600 tabular-nums">{groupStats.structureCount}</span>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-gray-100 min-h-[440px]">
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">Top 10 des Communes</h3>
                                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Survoler pour détails</span>
                            </div>
                            <div className="h-[340px] w-full" style={{ minHeight: '340px' }}>
                                {groupStats.communeData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height={340}>
                                        <BarChart data={groupStats.communeData} layout="vertical" margin={{ left: 10, right: 35, top: 10, bottom: 10 }}>
                                            <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#f0f0f0" />
                                            <XAxis type="number" hide />
                                            <YAxis
                                                dataKey="name"
                                                type="category"
                                                width={140}
                                                interval={0}
                                                tick={<CommuneYAxisTick />}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <Tooltip
                                                formatter={(value: any) => [`${value} accueil${Number(value) > 1 ? 's' : ''}`, 'Fréquentation']}
                                                labelFormatter={(label: any) => `Commune : ${label}`}
                                                contentStyle={{
                                                    backgroundColor: '#1E293B',
                                                    borderColor: '#334155',
                                                    borderRadius: '0.75rem',
                                                    color: '#F8FAFC',
                                                    fontSize: '12px',
                                                    fontWeight: 'bold',
                                                    padding: '8px 12px',
                                                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.2)',
                                                }}
                                                itemStyle={{ color: '#6EE7B7', fontWeight: 800 }}
                                                cursor={{ fill: 'rgba(16, 185, 129, 0.06)' }}
                                            />
                                            <Bar dataKey="value" fill="#10B981" radius={[0, 4, 4, 0]} barSize={20}>
                                                <LabelList dataKey="value" position="right" offset={10} style={{ fontSize: 10, fontWeight: '900', fill: '#059669' }} />
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex items-center justify-center text-gray-400 italic text-sm">Aucune commune renseignée</div>
                                )}
                            </div>
                        </div>

                        <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-gray-100 min-h-[440px]">
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">Répartition par Animateur</h3>
                                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Co-animation comptabilisée</span>
                            </div>
                            <div className="h-[340px] w-full" style={{ minHeight: '340px' }}>
                                {groupStats.animatorData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height={340}>
                                        <BarChart data={groupStats.animatorData} layout="vertical" margin={{ left: 10, right: 45, top: 10, bottom: 10 }}>
                                            <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#f0f0f0" />
                                            <XAxis type="number" hide />
                                            <YAxis
                                                dataKey="name"
                                                type="category"
                                                width={120}
                                                interval={0}
                                                tick={{ fill: '#374151', fontSize: 11, fontWeight: 700 }}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <Tooltip
                                                formatter={(value: any, _name: any, props: any) => {
                                                    const part = props?.payload?.participants ?? 0;
                                                    return [`${value} accueil${Number(value) > 1 ? 's' : ''} (${part} participant${part > 1 ? 's' : ''})`, 'Activité'];
                                                }}
                                                labelFormatter={(label: any) => `Animateur : ${label}`}
                                                contentStyle={{
                                                    backgroundColor: '#1E293B',
                                                    borderColor: '#334155',
                                                    borderRadius: '0.75rem',
                                                    color: '#F8FAFC',
                                                    fontSize: '12px',
                                                    fontWeight: 'bold',
                                                    padding: '8px 12px',
                                                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.2)',
                                                }}
                                                itemStyle={{ color: '#A5B4FC', fontWeight: 800 }}
                                                cursor={{ fill: 'rgba(99, 102, 241, 0.06)' }}
                                            />
                                            <Bar dataKey="value" fill="#6366F1" radius={[0, 4, 4, 0]} barSize={20}>
                                                <LabelList dataKey="value" position="right" offset={10} style={{ fontSize: 10, fontWeight: '900', fill: '#4F46E5' }} />
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex items-center justify-center text-gray-400 italic text-sm">Aucune donnée disponible</div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Detailed Group Table */}
                    <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
                        <div className="px-8 py-6 border-b border-gray-50 flex flex-wrap justify-between items-center gap-4 bg-gray-50/30">
                            <div>
                                <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">Détails des Accueils de Groupes</h3>
                                <p className="text-xs text-gray-500 mt-1">Interventions enregistrées sur Septembre à Août (hors accueils annulés)</p>
                            </div>
                            <button
                                type="button"
                                onClick={handleExportGroupsExcel}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-xs font-bold hover:bg-green-700 transition-all shadow-lg shadow-green-100 whitespace-nowrap cursor-pointer"
                            >
                                <DownloadIcon className="w-4 h-4" />
                                Exporter Excel
                            </button>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-gray-50/50">
                                        <th className="px-5 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Date / Horaire</th>
                                        <th className="px-5 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Animateur(s)</th>
                                        <th className="px-5 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Structure / Public</th>
                                        <th className="px-5 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Commune</th>
                                        <th className="px-4 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Enfants</th>
                                        <th className="px-4 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Adultes</th>
                                        <th className="px-4 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-center">Total</th>
                                        <th className="px-5 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Thème</th>
                                        <th className="px-5 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Statut</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {filteredGroupBookings.length > 0 ? (
                                        [...filteredGroupBookings]
                                            .sort((a, b) => b.date.localeCompare(a.date))
                                            .map((g) => {
                                                const kids = g.studentCount ?? 0;
                                                const adults = g.adultCount ?? 0;
                                                return (
                                                    <tr key={g.id} className="hover:bg-gray-50/50 transition-colors">
                                                        <td className="px-5 py-4 text-xs font-bold text-gray-700 whitespace-nowrap tabular-nums">
                                                            {formatDateFR(g.date)}
                                                            {g.time && <span className="ml-1.5 text-gray-400 font-medium">({g.time})</span>}
                                                        </td>
                                                        <td className="px-5 py-4 text-xs text-gray-700 font-semibold">
                                                            {(g.animators || []).length > 0 ? g.animators.join(', ') : <span className="text-gray-400 italic">—</span>}
                                                        </td>
                                                        <td className="px-5 py-4 text-xs text-gray-700">
                                                            <div className="font-bold">{g.structure}</div>
                                                            {g.audienceLevel && <div className="text-[11px] text-gray-500">{g.audienceLevel}</div>}
                                                        </td>
                                                        <td className="px-5 py-4 text-xs text-gray-600">{formatGroupCommuneDisplay(g)}</td>
                                                        <td className="px-4 py-4 text-xs text-center font-bold text-blue-600 tabular-nums">{kids}</td>
                                                        <td className="px-4 py-4 text-xs text-center font-bold text-amber-600 tabular-nums">{adults}</td>
                                                        <td className="px-4 py-4 text-xs text-center font-black text-gray-800 tabular-nums">{kids + adults}</td>
                                                        <td className="px-5 py-4 text-xs text-gray-600 max-w-xs truncate" title={g.theme}>
                                                            {g.theme || '—'}
                                                        </td>
                                                        <td className="px-5 py-4 text-xs whitespace-nowrap">
                                                            <span
                                                                className={`font-bold ${
                                                                    g.status === 'validated' ? 'text-emerald-700' : 'text-amber-700'
                                                                }`}
                                                            >
                                                                {formatGroupStatusLabel(g.status)}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                    ) : (
                                        <tr>
                                            <td colSpan={9} className="px-6 py-12 text-center text-gray-400 italic text-sm">
                                                Aucun accueil de groupe actif enregistré pour cette sélection
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {/* SUB-TAB 3: VUE GLOBALE */}
            {activeSubTab === 'global' && (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Total accueils</span>
                            <span className="text-4xl font-black text-indigo-600 tabular-nums">{globalStats.totalReceptions}</span>
                            <span className="text-xs text-gray-500 mt-2 tabular-nums">
                                <strong className="text-blue-600">{classStats.totalClasses}</strong> classes ·{' '}
                                <strong className="text-emerald-600">{groupStats.totalGroups}</strong> groupes
                            </span>
                        </div>
                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Enfants / Élèves</span>
                            <span className="text-4xl font-black text-blue-600 tabular-nums">{globalStats.totalChildren}</span>
                            <span className="text-xs text-gray-500 mt-2 tabular-nums">
                                <strong>{classStats.totalStudents}</strong> classes ·{' '}
                                <strong>{groupStats.totalChildren}</strong> groupes
                            </span>
                        </div>
                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Adultes accueillis</span>
                            <span className="text-4xl font-black text-amber-600 tabular-nums">{globalStats.totalAdults}</span>
                            <span className="text-xs text-gray-500 mt-2 tabular-nums">
                                <strong>{classStats.totalAdults}</strong> classes ·{' '}
                                <strong>{groupStats.totalAdults}</strong> groupes
                            </span>
                        </div>
                        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
                            <span className="text-xs font-black text-gray-400 uppercase tracking-widest mb-2">Total participants</span>
                            <span className="text-4xl font-black text-emerald-600 tabular-nums">{globalStats.totalParticipants}</span>
                            <span className="text-xs text-gray-500 mt-2 tabular-nums">
                                <strong>{globalStats.totalChildren}</strong> enfants ·{' '}
                                <strong>{globalStats.totalAdults}</strong> adultes
                            </span>
                        </div>
                    </div>

                    {/* Monthly Comparison Chart */}
                    <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-gray-100">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
                            <div>
                                <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">
                                    Activité mensuelle comparée (Septembre à Août)
                                </h3>
                                <p className="text-xs text-gray-500 mt-1">
                                    Distinction entre accueils de classes et accueils de groupes mois par mois
                                </p>
                            </div>
                        </div>
                        <div className="h-[340px] w-full" style={{ minHeight: '340px' }}>
                            <ResponsiveContainer width="100%" height={340}>
                                <BarChart data={globalStats.monthlyData} margin={{ top: 15, right: 20, left: 0, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                                    <XAxis
                                        dataKey="month"
                                        tick={{ fill: '#4B5563', fontSize: 11, fontWeight: 700 }}
                                        axisLine={false}
                                        tickLine={false}
                                    />
                                    <YAxis
                                        allowDecimals={false}
                                        tick={{ fill: '#6B7280', fontSize: 11, fontWeight: 600 }}
                                        axisLine={false}
                                        tickLine={false}
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: '#1E293B',
                                            borderColor: '#334155',
                                            borderRadius: '0.75rem',
                                            color: '#F8FAFC',
                                            fontSize: '12px',
                                            fontWeight: 'bold',
                                            padding: '8px 12px',
                                            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.2)',
                                        }}
                                        cursor={{ fill: 'rgba(99, 102, 241, 0.06)' }}
                                    />
                                    <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 700, paddingTop: '12px' }} />
                                    <Bar dataKey="classes" name="Accueils de classes" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                                    <Bar dataKey="groups" name="Accueils de groupes" fill="#10B981" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Comparative Summary Table */}
                    <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
                        <div className="px-8 py-6 border-b border-gray-50 flex flex-wrap justify-between items-center gap-4 bg-gray-50/30">
                            <div>
                                <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">Tableau comparatif global</h3>
                                <p className="text-xs text-gray-500 mt-1">
                                    Synthèse chiffrée et export multi-onglets (Synthèse, Classes, Groupes)
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={handleExportGlobalExcel}
                                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-xs font-bold hover:bg-green-700 transition-all shadow-lg shadow-green-100 whitespace-nowrap cursor-pointer"
                            >
                                <DownloadIcon className="w-4 h-4" />
                                Exporter Excel global
                            </button>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-gray-50/50">
                                        <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">Indicateur</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-blue-600 uppercase tracking-widest text-right">
                                            Accueils de classes
                                        </th>
                                        <th className="px-6 py-4 text-[10px] font-black text-emerald-600 uppercase tracking-widest text-right">
                                            Accueils de groupes
                                        </th>
                                        <th className="px-6 py-4 text-[10px] font-black text-gray-800 uppercase tracking-widest text-right">
                                            Total global
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-sm">
                                    <tr className="hover:bg-gray-50/50">
                                        <td className="px-6 py-4 font-bold text-gray-700">Nombre d&apos;accueils</td>
                                        <td className="px-6 py-4 text-right font-bold text-blue-600 tabular-nums">{classStats.totalClasses}</td>
                                        <td className="px-6 py-4 text-right font-bold text-emerald-600 tabular-nums">{groupStats.totalGroups}</td>
                                        <td className="px-6 py-4 text-right font-black text-gray-900 tabular-nums">{globalStats.totalReceptions}</td>
                                    </tr>
                                    <tr className="hover:bg-gray-50/50">
                                        <td className="px-6 py-4 font-bold text-gray-700">Enfants / Élèves</td>
                                        <td className="px-6 py-4 text-right font-bold text-blue-600 tabular-nums">{classStats.totalStudents}</td>
                                        <td className="px-6 py-4 text-right font-bold text-emerald-600 tabular-nums">{groupStats.totalChildren}</td>
                                        <td className="px-6 py-4 text-right font-black text-gray-900 tabular-nums">{globalStats.totalChildren}</td>
                                    </tr>
                                    <tr className="hover:bg-gray-50/50">
                                        <td className="px-6 py-4 font-bold text-gray-700">Adultes</td>
                                        <td className="px-6 py-4 text-right font-bold text-blue-600 tabular-nums">{classStats.totalAdults}</td>
                                        <td className="px-6 py-4 text-right font-bold text-emerald-600 tabular-nums">{groupStats.totalAdults}</td>
                                        <td className="px-6 py-4 text-right font-black text-gray-900 tabular-nums">{globalStats.totalAdults}</td>
                                    </tr>
                                    <tr className="hover:bg-gray-50/50 bg-indigo-50/20">
                                        <td className="px-6 py-4 font-black text-gray-800">Total participants (enfants + adultes)</td>
                                        <td className="px-6 py-4 text-right font-bold text-blue-600 tabular-nums">
                                            {classStats.totalStudents + classStats.totalAdults}
                                        </td>
                                        <td className="px-6 py-4 text-right font-bold text-emerald-600 tabular-nums">{groupStats.totalParticipants}</td>
                                        <td className="px-6 py-4 text-right font-black text-indigo-700 tabular-nums">{globalStats.totalParticipants}</td>
                                    </tr>
                                    <tr className="hover:bg-gray-50/50">
                                        <td className="px-6 py-4 font-bold text-gray-700">Écoles / Structures distinctes</td>
                                        <td className="px-6 py-4 text-right font-bold text-blue-600 tabular-nums">{classStats.schoolCount}</td>
                                        <td className="px-6 py-4 text-right font-bold text-emerald-600 tabular-nums">{groupStats.structureCount}</td>
                                        <td className="px-6 py-4 text-right font-black text-gray-900 tabular-nums">{globalStats.totalEntities}</td>
                                    </tr>
                                    <tr className="hover:bg-gray-50/50">
                                        <td className="px-6 py-4 font-bold text-gray-700">Communes représentées</td>
                                        <td className="px-6 py-4 text-right font-bold text-blue-600 tabular-nums">{classStats.communeCount}</td>
                                        <td className="px-6 py-4 text-right font-bold text-emerald-600 tabular-nums">{groupStats.communeCount}</td>
                                        <td className="px-6 py-4 text-right font-black text-gray-900 tabular-nums">{globalStats.totalCommunes}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default ManageStats;

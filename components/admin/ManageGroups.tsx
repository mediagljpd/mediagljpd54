import React, { useState, useMemo, useContext, useEffect } from 'react';
import { AppContext } from '../../AppContext';
import { GroupBooking } from '../../types';
import { AdminSubComponentProps } from './types';
import { formatPhoneNumber } from '../../utils/formatters';
import * as XLSX from 'xlsx';
import {
    SearchIcon,
    SortAscIcon,
    SortDescIcon,
    SortIcon,
    PlusCircleIcon,
    PencilIcon,
    TrashIcon,
    CheckIcon,
    ClockIcon,
    XIcon,
    DownloadIcon,
    BuildingOfficeIcon,
    DocumentDuplicateIcon,
} from '../Icons';
import ConfirmationModal from '../shared/ConfirmationModal';

const GROUP_SCHOOL_YEAR_MONTHS = [
    { label: 'SEPT', value: 8 },
    { label: 'OCT', value: 9 },
    { label: 'NOV', value: 10 },
    { label: 'DEC', value: 11 },
    { label: 'JAN', value: 0 },
    { label: 'FEV', value: 1 },
    { label: 'MAR', value: 2 },
    { label: 'AVR', value: 3 },
    { label: 'MAI', value: 4 },
    { label: 'JUIN', value: 5 },
    { label: 'JUIL', value: 6 },
    { label: 'AOUT', value: 7 },
];

const GROUP_STATUS_OPTIONS: { label: string; value: GroupBooking['status'] }[] = [
    { label: 'À confirmer', value: 'pending' },
    { label: 'Validé', value: 'validated' },
    { label: 'Annulé', value: 'cancelled' },
];

const isDateInSchoolYear = (dateStr: string, startYear: number, endYear: number): boolean => {
    if (!dateStr) return false;
    const parts = dateStr.split('-');
    if (parts.length !== 3) return false;
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1; // 0-indexed
    return (y === startYear && m >= 8) || (y === endYear && m <= 7);
};

interface GroupFormModalProps {
    initialData?: Partial<GroupBooking> | null;
    mode: 'create' | 'edit' | 'duplicate';
    activeYear: string;
    onSave: (booking: GroupBooking) => Promise<void>;
    onCancel: () => void;
}

const GroupFormModal: React.FC<GroupFormModalProps> = ({
    initialData,
    mode,
    activeYear,
    onSave,
    onCancel,
}) => {
    const { settings } = useContext(AppContext);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const communesList = useMemo(() => {
        return [...(settings.communes || [])]
            .map((c) => `${c.name} (${c.postalCode})`)
            .sort((a, b) => a.localeCompare(b, 'fr'));
    }, [settings.communes]);

    const configuredAnimators = useMemo(() => {
        const base = (settings.animators || []).map((a) => a.name);
        const existing = initialData?.animators || [];
        return Array.from(new Set([...base, ...existing]));
    }, [settings.animators, initialData]);

    // Determine initial commune mode
    const getInitialCommuneSelect = () => {
        if (initialData?.isOutOfGrandLongwy) return '__OUT__';
        if (!initialData?.commune) return '';
        if (communesList.includes(initialData.commune)) return initialData.commune;
        // Try matching by name without postal code
        const matched = communesList.find(
            (c) => c.replace(/\s*\(\d{5}\)$/, '').trim().toLowerCase() === initialData.commune?.trim().toLowerCase()
        );
        if (matched) return matched;
        return '__OUT__';
    };

    const [date, setDate] = useState<string>(initialData?.date || new Date().toISOString().split('T')[0]);
    const [time, setTime] = useState<string>(initialData?.time || '');
    const [selectedAnimators, setSelectedAnimators] = useState<string[]>(initialData?.animators || []);
    const [structure, setStructure] = useState<string>(initialData?.structure || '');
    const [audienceLevel, setAudienceLevel] = useState<string>(initialData?.audienceLevel || '');
    const [communeSelect, setCommuneSelect] = useState<string>(getInitialCommuneSelect);
    const [customCommune, setCustomCommune] = useState<string>(() => {
        const sel = getInitialCommuneSelect();
        return sel === '__OUT__' ? (initialData?.commune || '') : '';
    });
    const [contactName, setContactName] = useState<string>(initialData?.contactName || '');
    const [phoneNumber, setPhoneNumber] = useState<string>(initialData?.phoneNumber || '');
    const [studentCountInput, setStudentCountInput] = useState<string>(
        initialData?.studentCount !== undefined ? String(initialData.studentCount) : ''
    );
    const [adultCountInput, setAdultCountInput] = useState<string>(
        initialData?.adultCount !== undefined ? String(initialData.adultCount) : ''
    );
    const [theme, setTheme] = useState<string>(initialData?.theme || '');
    const [note, setNote] = useState<string>(initialData?.note || '');
    const [status, setStatus] = useState<GroupBooking['status']>(
        mode === 'duplicate' ? 'pending' : (initialData?.status || 'pending')
    );

    const [startYear, endYear] = useMemo(() => {
        const years = (activeYear || '').split('-').map(Number);
        if (years.length !== 2 || isNaN(years[0]) || isNaN(years[1])) {
            const cur = new Date().getFullYear();
            return [cur, cur + 1];
        }
        return [years[0], years[1]];
    }, [activeYear]);

    const dateOutsideActiveYear = date ? !isDateInSchoolYear(date, startYear, endYear) : false;

    const toggleAnimator = (name: string) => {
        setSelectedAnimators((prev) =>
            prev.includes(name) ? prev.filter((a) => a !== name) : [...prev, name]
        );
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;
        setErrorMsg(null);

        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            setErrorMsg('Veuillez renseigner une date valide.');
            return;
        }
        if (!structure.trim()) {
            setErrorMsg('Veuillez renseigner le nom de la structure accueillie.');
            return;
        }

        const parsedStudents = studentCountInput.trim() === '' ? undefined : parseInt(studentCountInput, 10);
        const parsedAdults = adultCountInput.trim() === '' ? undefined : parseInt(adultCountInput, 10);

        if (parsedStudents !== undefined && (isNaN(parsedStudents) || parsedStudents < 0 || parsedStudents > 10000)) {
            setErrorMsg("Le nombre d'enfants doit être un entier positif valide.");
            return;
        }
        if (parsedAdults !== undefined && (isNaN(parsedAdults) || parsedAdults < 0 || parsedAdults > 10000)) {
            setErrorMsg("Le nombre d'adultes doit être un entier positif valide.");
            return;
        }

        const isOut = communeSelect === '__OUT__';
        const resolvedCommune = isOut ? customCommune.trim() : communeSelect.trim();

        const payload: GroupBooking = {
            id: mode === 'edit' && initialData?.id ? initialData.id : `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            date,
            time: time.trim() || undefined,
            animators: selectedAnimators,
            structure: structure.trim(),
            audienceLevel: audienceLevel.trim() || undefined,
            commune: resolvedCommune || undefined,
            isOutOfGrandLongwy: isOut ? true : undefined,
            contactName: contactName.trim(),
            phoneNumber: phoneNumber.trim() ? formatPhoneNumber(phoneNumber.trim()) : undefined,
            studentCount: parsedStudents,
            adultCount: parsedAdults,
            theme: theme.trim(),
            note: note.trim() || undefined,
            status,
        };

        setIsSubmitting(true);
        try {
            await onSave(payload);
        } catch (err: any) {
            setErrorMsg(err?.message || "Erreur lors de l'enregistrement.");
            setIsSubmitting(false);
        }
    };

    const modalTitle =
        mode === 'edit'
            ? "Modifier l'accueil de groupe"
            : mode === 'duplicate'
            ? "Dupliquer l'accueil de groupe"
            : 'Ajouter un accueil de groupe';

    return (
        <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4 z-[1050] overflow-y-auto">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl my-8 overflow-hidden animate-in zoom-in-95 duration-150">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                    <div>
                        <h3 className="text-lg font-bold text-slate-900">{modalTitle}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Saisie libre indépendante (aucune vérification de disponibilité, aucun bus, aucun e-mail automatique).
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={isSubmitting}
                        className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
                        title="Fermer"
                    >
                        <XIcon className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
                    {errorMsg && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
                            {errorMsg}
                        </div>
                    )}

                    {/* Date, Horaire & Statut */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Date <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="date"
                                required
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white tabular-nums"
                            />
                            {dateOutsideActiveYear && (
                                <p className="text-[11px] text-amber-700 mt-1 font-medium">
                                    Hors année {activeYear} (sept. {startYear} à août {endYear}).
                                </p>
                            )}
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Horaire <span className="text-slate-400 font-normal">(facultatif)</span>
                            </label>
                            <input
                                type="text"
                                maxLength={50}
                                value={time}
                                onChange={(e) => setTime(e.target.value)}
                                placeholder="ex : 9h, 9h30, 14h00"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white tabular-nums"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Statut
                            </label>
                            <select
                                value={status}
                                onChange={(e) => setStatus(e.target.value as GroupBooking['status'])}
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white font-medium text-slate-800"
                            >
                                <option value="pending">À confirmer</option>
                                <option value="validated">Validé</option>
                                <option value="cancelled">Annulé</option>
                            </select>
                        </div>
                    </div>

                    {/* Animateurs (multi-sélection sans restriction) */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Animateur(s) <span className="text-slate-400 font-normal">(sélection multiple possible, sans vérification de disponibilité)</span>
                        </label>
                        {configuredAnimators.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                                {configuredAnimators.map((animName) => {
                                    const active = selectedAnimators.includes(animName);
                                    return (
                                        <button
                                            key={animName}
                                            type="button"
                                            onClick={() => toggleAnimator(animName)}
                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                                active
                                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            {active && <CheckIcon className="w-3.5 h-3.5" />}
                                            <span>{animName}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="text-xs text-slate-400 italic">Aucun animateur configuré dans les paramètres.</p>
                        )}
                    </div>

                    {/* Structure & Public / Niveau */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Structure accueillie <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                required
                                maxLength={200}
                                value={structure}
                                onChange={(e) => setStructure(e.target.value)}
                                placeholder="ex : Lycée Darche, MAS, IUT..."
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Public / Niveau / Précision <span className="text-slate-400 font-normal">(facultatif)</span>
                            </label>
                            <input
                                type="text"
                                maxLength={200}
                                value={audienceLevel}
                                onChange={(e) => setAudienceLevel(e.target.value)}
                                placeholder="ex : ULIS, CP, Seconde, Bijoutiers 1ère année..."
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                            />
                        </div>
                    </div>

                    {/* Commune */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Commune <span className="text-slate-400 font-normal">(facultative)</span>
                            </label>
                            <select
                                value={communeSelect}
                                onChange={(e) => setCommuneSelect(e.target.value)}
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                            >
                                <option value="">— Non précisée —</option>
                                {communesList.map((c) => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                                <option value="__OUT__">Autre / Hors Grand Longwy</option>
                            </select>
                        </div>

                        {communeSelect === '__OUT__' && (
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Préciser la commune <span className="text-slate-400 font-normal">(facultatif)</span>
                                </label>
                                <input
                                    type="text"
                                    maxLength={150}
                                    value={customCommune}
                                    onChange={(e) => setCustomCommune(e.target.value)}
                                    placeholder="Nom de la commune hors Grand Longwy"
                                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                                />
                            </div>
                        )}
                    </div>

                    {/* Contact & Téléphone */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Nom du contact
                            </label>
                            <input
                                type="text"
                                maxLength={150}
                                value={contactName}
                                onChange={(e) => setContactName(e.target.value)}
                                placeholder="ex : Mme DIRAISON Lydia"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Téléphone <span className="text-slate-400 font-normal">(facultatif)</span>
                            </label>
                            <input
                                type="tel"
                                maxLength={50}
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value)}
                                onBlur={() => {
                                    if (phoneNumber.trim()) {
                                        setPhoneNumber(formatPhoneNumber(phoneNumber.trim()));
                                    }
                                }}
                                placeholder="ex : 06 52 72 01 91"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white tabular-nums"
                            />
                        </div>
                    </div>

                    {/* Effectifs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Nombre d'enfants <span className="text-slate-400 font-normal">(facultatif)</span>
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={10000}
                                value={studentCountInput}
                                onChange={(e) => setStudentCountInput(e.target.value)}
                                placeholder="0 ou vide si non renseigné"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white tabular-nums"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Nombre d'adultes <span className="text-slate-400 font-normal">(facultatif)</span>
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={10000}
                                value={adultCountInput}
                                onChange={(e) => setAdultCountInput(e.target.value)}
                                placeholder="0 ou vide si non renseigné"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white tabular-nums"
                            />
                        </div>
                    </div>

                    {/* Thème & Note */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Thème de l'accueil
                        </label>
                        <input
                            type="text"
                            maxLength={500}
                            value={theme}
                            onChange={(e) => setTheme(e.target.value)}
                            placeholder="ex : Visite + lectures, Médiation sur Lalique, Micro-Folie..."
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Note / Commentaire <span className="text-slate-400 font-normal">(facultatif)</span>
                        </label>
                        <textarea
                            rows={2}
                            maxLength={2000}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Informations complémentaires, matériel spécifique, remarques..."
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white resize-y"
                        />
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex justify-end gap-3">
                        <button
                            type="button"
                            onClick={onCancel}
                            disabled={isSubmitting}
                            className="px-4 py-2 text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                        >
                            Annuler
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                        >
                            {isSubmitting ? (
                                <>
                                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    <span>Enregistrement...</span>
                                </>
                            ) : (
                                <span>{mode === 'edit' ? 'Enregistrer les modifications' : 'Ajouter cet accueil'}</span>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const ManageGroups: React.FC<AdminSubComponentProps> = ({ showNotification }) => {
    const { groupBookings, settings, saveGroupBooking, removeGroupBooking } = useContext(AppContext);

    const [selectedAnimators, setSelectedAnimators] = useState<Set<string>>(new Set());
    const [selectedMonths, setSelectedMonths] = useState<Set<number>>(new Set());
    const [selectedStatuses, setSelectedStatuses] = useState<Set<GroupBooking['status']>>(new Set());
    const [searchTerm, setSearchTerm] = useState('');
    const [sortConfig, setSortConfig] = useState<{ key: 'date' | 'structure'; direction: 'asc' | 'desc' }>({
        key: 'date',
        direction: 'asc',
    });

    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [formState, setFormState] = useState<{
        open: boolean;
        mode: 'create' | 'edit' | 'duplicate';
        data: Partial<GroupBooking> | null;
    }>({ open: false, mode: 'create', data: null });

    const [deleteId, setDeleteId] = useState<string | null>(null);
    const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
    const [viewingGroupId, setViewingGroupId] = useState<string | null>(null);
    const viewingGroup = useMemo(
        () => (groupBookings || []).find((g) => g.id === viewingGroupId) || null,
        [groupBookings, viewingGroupId]
    );

    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && viewingGroupId) {
                setViewingGroupId(null);
            }
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [viewingGroupId]);

    const [startYear, endYear] = useMemo(() => {
        const years = (settings.activeYear || '').split('-').map(Number);
        if (years.length !== 2 || isNaN(years[0]) || isNaN(years[1])) {
            const cur = new Date().getFullYear();
            return [cur, cur + 1];
        }
        return [years[0], years[1]];
    }, [settings.activeYear]);

    const activeYearGroupBookings = useMemo(() => {
        return (groupBookings || []).filter((g) => isDateInSchoolYear(g.date, startYear, endYear));
    }, [groupBookings, startYear, endYear]);

    const animatorsList = useMemo(() => settings.animators || [], [settings.animators]);

    const animatorItemsWithCounts = useMemo(() => {
        const items = animatorsList.map((anim) => {
            const totalCount = activeYearGroupBookings.filter((g) =>
                (g.animators || []).some((a) => a.trim().toLowerCase() === anim.name.trim().toLowerCase())
            ).length;

            const filteredCount = activeYearGroupBookings.filter((g) => {
                const matchesAnim = (g.animators || []).some(
                    (a) => a.trim().toLowerCase() === anim.name.trim().toLowerCase()
                );
                if (!matchesAnim) return false;

                const parts = g.date.split('-');
                const m = parseInt(parts[1], 10) - 1;
                const passesMonth = selectedMonths.size === 0 || selectedMonths.has(m);
                const passesStatus = selectedStatuses.size === 0 || selectedStatuses.has(g.status || 'pending');
                return passesMonth && passesStatus;
            }).length;

            return {
                name: anim.name,
                value: anim.name,
                filteredCount,
                totalCount,
            };
        });

        const unassignedTotal = activeYearGroupBookings.filter((g) => !g.animators || g.animators.length === 0).length;
        if (unassignedTotal > 0) {
            const unassignedFiltered = activeYearGroupBookings.filter((g) => {
                if (g.animators && g.animators.length > 0) return false;
                const parts = g.date.split('-');
                const m = parseInt(parts[1], 10) - 1;
                const passesMonth = selectedMonths.size === 0 || selectedMonths.has(m);
                const passesStatus = selectedStatuses.size === 0 || selectedStatuses.has(g.status || 'pending');
                return passesMonth && passesStatus;
            }).length;
            items.push({
                name: 'Non assigné',
                value: '__UNASSIGNED__',
                filteredCount: unassignedFiltered,
                totalCount: unassignedTotal,
            });
        }

        return items;
    }, [animatorsList, activeYearGroupBookings, selectedMonths, selectedStatuses]);

    const statusItemsWithCounts = useMemo(() => {
        return GROUP_STATUS_OPTIONS.map((opt) => {
            const totalCount = activeYearGroupBookings.filter((g) => (g.status || 'pending') === opt.value).length;
            const filteredCount = activeYearGroupBookings.filter((g) => {
                if ((g.status || 'pending') !== opt.value) return false;

                const passesAnimator =
                    selectedAnimators.size === 0 ||
                    (selectedAnimators.has('__UNASSIGNED__') && (!g.animators || g.animators.length === 0)) ||
                    (g.animators || []).some((a) => selectedAnimators.has(a));

                const parts = g.date.split('-');
                const m = parseInt(parts[1], 10) - 1;
                const passesMonth = selectedMonths.size === 0 || selectedMonths.has(m);

                return passesAnimator && passesMonth;
            }).length;

            return {
                name: opt.label,
                value: opt.value,
                filteredCount,
                totalCount,
            };
        });
    }, [activeYearGroupBookings, selectedAnimators, selectedMonths]);

    const monthItemsWithCounts = useMemo(() => {
        return GROUP_SCHOOL_YEAR_MONTHS.map((item) => {
            const expectedYear = item.value >= 8 ? startYear : endYear;
            const totalCount = activeYearGroupBookings.filter((g) => {
                const parts = g.date.split('-');
                if (parts.length !== 3) return false;
                return parseInt(parts[0], 10) === expectedYear && parseInt(parts[1], 10) - 1 === item.value;
            }).length;

            const filteredCount = activeYearGroupBookings.filter((g) => {
                const parts = g.date.split('-');
                if (parts.length !== 3) return false;
                if (parseInt(parts[0], 10) !== expectedYear || parseInt(parts[1], 10) - 1 !== item.value) return false;

                const passesAnimator =
                    selectedAnimators.size === 0 ||
                    (selectedAnimators.has('__UNASSIGNED__') && (!g.animators || g.animators.length === 0)) ||
                    (g.animators || []).some((a) => selectedAnimators.has(a));

                const passesStatus = selectedStatuses.size === 0 || selectedStatuses.has(g.status || 'pending');
                return passesAnimator && passesStatus;
            }).length;

            return {
                name: item.label,
                value: item.value,
                filteredCount,
                totalCount,
            };
        });
    }, [activeYearGroupBookings, startYear, endYear, selectedAnimators, selectedStatuses]);

    const filteredBookings = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return activeYearGroupBookings.filter((g) => {
            const passesAnimator =
                selectedAnimators.size === 0 ||
                (selectedAnimators.has('__UNASSIGNED__') && (!g.animators || g.animators.length === 0)) ||
                (g.animators || []).some((a) => selectedAnimators.has(a));

            const parts = g.date.split('-');
            const m = parseInt(parts[1], 10) - 1;
            const passesMonth = selectedMonths.size === 0 || selectedMonths.has(m);

            const passesStatus = selectedStatuses.size === 0 || selectedStatuses.has(g.status || 'pending');

            if (!passesAnimator || !passesMonth || !passesStatus) return false;

            if (!q) return true;

            const searchable = [
                g.structure,
                g.audienceLevel || '',
                g.commune || '',
                g.isOutOfGrandLongwy ? 'hors grand longwy' : '',
                g.contactName,
                g.phoneNumber || '',
                g.theme,
                g.note || '',
                ...(g.animators || []),
                g.time || '',
            ]
                .join(' ')
                .toLowerCase();

            return searchable.includes(q);
        });
    }, [activeYearGroupBookings, selectedAnimators, selectedMonths, selectedStatuses, searchTerm]);

    const sortedBookings = useMemo(() => {
        const list = [...filteredBookings];
        list.sort((a, b) => {
            let cmp = 0;
            if (sortConfig.key === 'date') {
                cmp = a.date.localeCompare(b.date);
                if (cmp === 0) {
                    cmp = (a.time || '').localeCompare(b.time || '', 'fr', { numeric: true });
                }
            } else {
                cmp = a.structure.localeCompare(b.structure, 'fr');
            }
            return sortConfig.direction === 'asc' ? cmp : -cmp;
        });
        return list;
    }, [filteredBookings, sortConfig]);

    const toggleSort = (key: 'date' | 'structure') => {
        setSortConfig((prev) =>
            prev.key === key
                ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
                : { key, direction: 'asc' }
        );
    };

    const toggleSetItem = <T,>(set: Set<T>, setter: React.Dispatch<React.SetStateAction<Set<T>>>, value: T) => {
        const next = new Set(set);
        if (next.has(value)) next.delete(value);
        else next.add(value);
        setter(next);
    };

    const totalActiveFiltersCount = selectedAnimators.size + selectedMonths.size + selectedStatuses.size;

    const resetAllFilters = () => {
        setSelectedAnimators(new Set());
        setSelectedMonths(new Set());
        setSelectedStatuses(new Set());
        setSearchTerm('');
    };

    const handleSaveFromModal = async (payload: GroupBooking) => {
        await saveGroupBooking(payload);
        setFormState({ open: false, mode: 'create', data: null });
        showNotification(
            formState.mode === 'edit'
                ? 'Accueil de groupe modifié avec succès.'
                : 'Accueil de groupe ajouté avec succès.'
        );
    };

    const handleStatusChange = async (g: GroupBooking, newStatus: GroupBooking['status']) => {
        if (g.status === newStatus) return;
        try {
            await saveGroupBooking({ ...g, status: newStatus });
            const label =
                newStatus === 'validated' ? 'Validé' : newStatus === 'cancelled' ? 'Annulé' : 'À confirmer';
            showNotification(`Statut mis à jour : ${label}.`);
        } catch (err: any) {
            showNotification(err?.message || 'Erreur lors de la mise à jour du statut.', 'error');
        }
    };

    const confirmSingleDelete = async () => {
        if (!deleteId) return;
        try {
            await removeGroupBooking(deleteId);
            setSelectedIds((prev) => {
                const next = new Set(prev);
                next.delete(deleteId);
                return next;
            });
            showNotification('Accueil de groupe supprimé.');
        } catch (err: any) {
            showNotification(err?.message || 'Erreur lors de la suppression.', 'error');
        } finally {
            setDeleteId(null);
        }
    };

    const handleBulkStatus = async (newStatus: GroupBooking['status']) => {
        const targets = activeYearGroupBookings.filter((g) => selectedIds.has(g.id));
        if (targets.length === 0) return;
        try {
            await Promise.all(targets.map((g) => saveGroupBooking({ ...g, status: newStatus })));
            setSelectedIds(new Set());
            const label =
                newStatus === 'validated' ? 'Validé' : newStatus === 'cancelled' ? 'Annulé' : 'À confirmer';
            showNotification(`${targets.length} accueil(s) passé(s) au statut « ${label} ».`);
        } catch (err: any) {
            showNotification(err?.message || 'Erreur lors de la mise à jour groupée.', 'error');
        }
    };

    const confirmBulkDelete = async () => {
        const targets = activeYearGroupBookings.filter((g) => selectedIds.has(g.id));
        setShowBulkDeleteConfirm(false);
        if (targets.length === 0) return;
        try {
            await Promise.all(targets.map((g) => removeGroupBooking(g.id)));
            setSelectedIds(new Set());
            showNotification(`${targets.length} accueil(s) de groupe supprimé(s).`);
        } catch (err: any) {
            showNotification(err?.message || 'Erreur lors de la suppression groupée.', 'error');
        }
    };

    const handleExportExcel = () => {
        const statusLabelMap: Record<GroupBooking['status'], string> = {
            pending: 'À confirmer',
            validated: 'Validé',
            cancelled: 'Annulé',
        };
        const rows = sortedBookings.map((g) => ({
            Date: g.date,
            Horaire: g.time || '',
            'Animateur(s)': (g.animators || []).join(', '),
            Structure: g.structure,
            'Public / Niveau': g.audienceLevel || '',
            Commune: g.isOutOfGrandLongwy
                ? g.commune
                    ? `Hors Grand Longwy (${g.commune})`
                    : 'Hors Grand Longwy'
                : g.commune || '',
            Contact: g.contactName || '',
            Téléphone: g.phoneNumber || '',
            "Nombre d'enfants": g.studentCount !== undefined ? g.studentCount : '',
            "Nombre d'adultes": g.adultCount !== undefined ? g.adultCount : '',
            Thème: g.theme || '',
            Note: g.note || '',
            Statut: statusLabelMap[g.status || 'pending'],
        }));

        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Accueils Groupes');
        XLSX.writeFile(wb, `Accueils_Groupes_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    const allVisibleSelected =
        sortedBookings.length > 0 && sortedBookings.every((g) => selectedIds.has(g.id));

    const toggleSelectAllVisible = () => {
        if (allVisibleSelected) {
            const next = new Set(selectedIds);
            sortedBookings.forEach((g) => next.delete(g.id));
            setSelectedIds(next);
        } else {
            const next = new Set(selectedIds);
            sortedBookings.forEach((g) => next.add(g.id));
            setSelectedIds(next);
        }
    };

    const renderCommuneDisplay = (g: GroupBooking) => {
        if (g.isOutOfGrandLongwy) {
            return g.commune ? `Hors Grand Longwy (${g.commune})` : 'Hors Grand Longwy';
        }
        return g.commune || '';
    };

    const statusSelectStyle = (st: GroupBooking['status']) => {
        if (st === 'validated') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        if (st === 'cancelled') return 'bg-red-50 text-red-700 border-red-200';
        return 'bg-amber-50 text-amber-700 border-amber-200';
    };

    const FilterSection: React.FC<{
        title: string;
        items: { name: string; value: any; filteredCount: number; totalCount: number }[];
        selected: Set<any>;
        onToggle: (val: any) => void;
        onReset: () => void;
        onSelectAll?: () => void;
        variant?: 'animators' | 'vertical' | 'months';
    }> = ({ title, items, selected, onToggle, onReset, onSelectAll, variant = 'animators' }) => {
        const isFiltered = selected.size > 0;

        const renderItem = (item: { name: string; value: any; filteredCount: number; totalCount: number }) => {
            const isChecked = selected.has(item.value);
            return (
                <label
                    key={item.value}
                    className={`inline-flex items-center space-x-1 cursor-pointer text-xs transition-all px-1.5 py-0.5 rounded-md whitespace-nowrap select-none ${
                        isChecked
                            ? 'font-black text-blue-900 bg-blue-100/80 border border-blue-300 shadow-xs'
                            : 'font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100/80 border border-transparent'
                    }`}
                >
                    <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => onToggle(item.value)}
                        className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span className="inline-flex items-center gap-0.5">
                        <span>{item.name}</span>
                        <span className="text-[10px] tabular-nums">
                            {item.filteredCount === item.totalCount ? (
                                <span className={isChecked ? 'text-blue-700 font-bold' : 'text-gray-400 font-normal'}>
                                    ({item.totalCount})
                                </span>
                            ) : (
                                <span className="text-blue-600 font-bold">
                                    ({item.filteredCount}
                                    <span className="text-gray-400 font-normal">/{item.totalCount}</span>)
                                </span>
                            )}
                        </span>
                    </span>
                </label>
            );
        };

        const renderContent = () => {
            if (variant === 'vertical') {
                return (
                    <div className="flex flex-col justify-around h-full py-0.5">
                        {items.map(renderItem)}
                    </div>
                );
            }

            if (variant === 'months') {
                return (
                    <div className="flex flex-col justify-around h-full py-0.5">
                        <div className="flex flex-wrap items-center gap-x-1.5">
                            {items.slice(0, 4).map(renderItem)}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5">
                            {items.slice(4, 8).map(renderItem)}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5">
                            {items.slice(8, 12).map(renderItem)}
                        </div>
                    </div>
                );
            }

            return (
                <div className="flex flex-col justify-around h-full py-0.5">
                    <div className="flex flex-wrap items-center gap-x-2">
                        {items.slice(0, 2).map(renderItem)}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2">
                        {items.slice(2, 4).map(renderItem)}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2">
                        {items.slice(4).map(renderItem)}
                    </div>
                </div>
            );
        };

        return (
            <div className="flex flex-col gap-1.5 h-full">
                <div className="flex justify-between items-center px-0.5">
                    <div className="flex items-center gap-1.5">
                        <strong className="text-xs font-black text-gray-500 uppercase tracking-wider">{title}</strong>
                        {isFiltered ? (
                            <span className="text-[10px] font-black bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full">
                                {selected.size}
                            </span>
                        ) : (
                            <span className="text-[10px] font-semibold text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                Tous
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase">
                        {isFiltered ? (
                            <button
                                type="button"
                                onClick={onReset}
                                className="text-blue-600 hover:text-blue-800 hover:underline cursor-pointer flex items-center gap-0.5"
                                title="Afficher tous les éléments de cette catégorie"
                            >
                                <XIcon className="w-3 h-3" />
                                <span>Tout afficher</span>
                            </button>
                        ) : onSelectAll ? (
                            <button
                                type="button"
                                onClick={onSelectAll}
                                className="text-gray-400 hover:text-blue-600 hover:underline cursor-pointer text-[10px]"
                            >
                                Tout cocher
                            </button>
                        ) : null}
                    </div>
                </div>
                <div
                    className={`p-2.5 rounded-xl border flex-grow h-[105px] transition-colors ${
                        isFiltered ? 'bg-blue-50/25 border-blue-200' : 'bg-gray-50/80 border-gray-100'
                    }`}
                >
                    {renderContent()}
                </div>
            </div>
        );
    };

    return (
        <div className="flex flex-col">
            {/* Header Bar harmonized with ViewBookings */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-2xl font-bold text-gray-800">Liste des accueils de groupes</h2>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100 tabular-nums">
                        {activeYearGroupBookings.length}{' '}
                        {activeYearGroupBookings.length > 1 ? 'accueils' : 'accueil'} en {settings.activeYear}
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {activeYearGroupBookings.length > 0 && (
                        <button
                            type="button"
                            onClick={handleExportExcel}
                            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-900 bg-white border border-gray-200 rounded-lg shadow-sm hover:bg-gray-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                            <DownloadIcon className="w-4 h-4 text-emerald-600" />
                            <span>Exporter Excel</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setFormState({ open: true, mode: 'create', data: null })}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                        <PlusCircleIcon className="w-4 h-4" />
                        <span>Ajouter un accueil</span>
                    </button>
                </div>
            </div>

            {/* Zone de filtres harmonisée (Mode additif) */}
            <div className="mb-6 bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-100">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 mb-4 border-b border-gray-100">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-black uppercase tracking-wider text-gray-700">Filtres</span>
                        {totalActiveFiltersCount > 0 ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 tabular-nums">
                                {totalActiveFiltersCount} critère{totalActiveFiltersCount > 1 ? 's' : ''} actif
                                {totalActiveFiltersCount > 1 ? 's' : ''}
                            </span>
                        ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Tous les accueils affichés (aucun filtre restreint)
                            </span>
                        )}
                    </div>
                    {(totalActiveFiltersCount > 0 || searchTerm) && (
                        <button
                            type="button"
                            onClick={resetAllFilters}
                            className="text-xs font-black text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1 cursor-pointer uppercase tracking-tight"
                        >
                            <XIcon className="w-3.5 h-3.5" />
                            Réinitialiser tous les filtres
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 items-stretch">
                    <div className="lg:col-span-4 flex flex-col">
                        <FilterSection
                            title="Animateurs"
                            items={animatorItemsWithCounts}
                            selected={selectedAnimators}
                            onToggle={(v) => toggleSetItem(selectedAnimators, setSelectedAnimators, v)}
                            onReset={() => setSelectedAnimators(new Set())}
                            onSelectAll={() =>
                                setSelectedAnimators(new Set(animatorItemsWithCounts.map((i) => i.value)))
                            }
                            variant="animators"
                        />
                    </div>
                    <div className="lg:col-span-3 flex flex-col">
                        <FilterSection
                            title="Statut"
                            items={statusItemsWithCounts}
                            selected={selectedStatuses}
                            onToggle={(v) => toggleSetItem(selectedStatuses, setSelectedStatuses, v)}
                            onReset={() => setSelectedStatuses(new Set())}
                            onSelectAll={() =>
                                setSelectedStatuses(new Set(GROUP_STATUS_OPTIONS.map((o) => o.value)))
                            }
                            variant="vertical"
                        />
                    </div>
                    <div className="lg:col-span-5 flex flex-col">
                        <FilterSection
                            title="Mois (Sept. – Août)"
                            items={monthItemsWithCounts}
                            selected={selectedMonths}
                            onToggle={(v) => toggleSetItem(selectedMonths, setSelectedMonths, v)}
                            onReset={() => setSelectedMonths(new Set())}
                            onSelectAll={() =>
                                setSelectedMonths(new Set(GROUP_SCHOOL_YEAR_MONTHS.map((m) => m.value)))
                            }
                            variant="months"
                        />
                    </div>
                </div>
            </div>

            {/* Barre de recherche et barre d'actions groupées sticky */}
            <div className="sticky top-0 z-20 pb-3 pt-1 -mt-1 bg-gray-100/95 backdrop-blur-md flex flex-col gap-2.5">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white px-4 py-2.5 rounded-2xl border border-gray-200/90 shadow-sm focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                    <div className="relative flex-grow flex items-center">
                        <SearchIcon className="h-5 w-5 text-gray-400 shrink-0 mr-3" />
                        <input
                            type="text"
                            placeholder="Rechercher par structure, public, commune, contact, téléphone, thème, note, animateur..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="block w-full text-sm bg-transparent placeholder-gray-400 text-gray-900 focus:outline-none"
                        />
                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm('')}
                                className="p-1 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors ml-2 cursor-pointer"
                                title="Effacer la recherche"
                            >
                                <XIcon className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2.5 sm:pl-3 border-t sm:border-t-0 sm:border-l pt-2 sm:pt-0 border-gray-200 shrink-0">
                        <span className="text-xs font-bold text-gray-600 tabular-nums whitespace-nowrap">
                            {sortedBookings.length} {sortedBookings.length > 1 ? 'accueils' : 'accueil'}
                        </span>
                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm('')}
                                className="text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline whitespace-nowrap cursor-pointer"
                            >
                                Effacer filtre
                            </button>
                        )}
                    </div>
                </div>

                {selectedIds.size > 0 && (
                    <div className="bg-indigo-900 text-white p-3 sm:p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-lg animate-in fade-in slide-in-from-top-4 border border-indigo-700/50">
                        <div className="flex flex-col items-start gap-0.5">
                            <span className="font-black text-sm uppercase tracking-widest flex items-center gap-2 tabular-nums">
                                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                                {selectedIds.size} sélectionné(s)
                            </span>
                            <button
                                type="button"
                                onClick={() => setSelectedIds(new Set())}
                                className="text-xs font-medium text-indigo-200 hover:text-white underline underline-offset-2 transition-colors cursor-pointer pl-4.5 flex items-center gap-1"
                            >
                                Réinitialiser la sélection
                            </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => handleBulkStatus('validated')}
                                className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-black uppercase rounded-lg transition-colors shadow-sm cursor-pointer"
                            >
                                <CheckIcon className="w-4 h-4" /> Valider
                            </button>
                            <button
                                type="button"
                                onClick={() => handleBulkStatus('pending')}
                                className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-1.5 text-xs font-black uppercase rounded-lg transition-colors shadow-sm cursor-pointer"
                            >
                                <ClockIcon className="w-4 h-4" /> À confirmer
                            </button>
                            <button
                                type="button"
                                onClick={() => handleBulkStatus('cancelled')}
                                className="flex items-center gap-1.5 bg-slate-600 hover:bg-slate-700 text-white px-3.5 py-1.5 text-xs font-black uppercase rounded-lg transition-colors shadow-sm cursor-pointer"
                            >
                                <XIcon className="w-4 h-4" /> Annuler
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowBulkDeleteConfirm(true)}
                                className="flex items-center gap-1.5 bg-red-500 hover:bg-red-600 text-white px-3.5 py-1.5 text-xs font-black uppercase rounded-lg transition-colors cursor-pointer"
                            >
                                <TrashIcon className="w-4 h-4" /> Supprimer
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Data Table harmonized with ViewBookings */}
            <div className="bg-white shadow-sm border border-gray-100 rounded-2xl overflow-x-auto">
                {sortedBookings.length > 0 ? (
                    <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50/50">
                            <tr>
                                <th scope="col" className="px-6 py-4 w-10">
                                    <input
                                        type="checkbox"
                                        checked={allVisibleSelected}
                                        onChange={toggleSelectAllVisible}
                                        aria-label="Tout sélectionner"
                                        className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                    />
                                </th>
                                <th
                                    onClick={() => toggleSort('date')}
                                    className="px-6 py-3 text-left text-sm font-medium text-gray-500 uppercase tracking-wider cursor-pointer group"
                                >
                                    <div className="flex items-center gap-1.5">
                                        <span>Date & Horaire</span>
                                        {sortConfig.key !== 'date' ? (
                                            <SortIcon className="w-4 h-4 opacity-0 group-hover:opacity-100" />
                                        ) : sortConfig.direction === 'asc' ? (
                                            <SortAscIcon className="w-4 h-4 text-blue-600" />
                                        ) : (
                                            <SortDescIcon className="w-4 h-4 text-blue-600" />
                                        )}
                                    </div>
                                </th>
                                <th
                                    onClick={() => toggleSort('structure')}
                                    className="px-6 py-3 text-left text-sm font-medium text-gray-500 uppercase tracking-wider cursor-pointer group"
                                >
                                    <div className="flex items-center gap-1.5">
                                        <span>Structure</span>
                                        {sortConfig.key !== 'structure' ? (
                                            <SortIcon className="w-4 h-4 opacity-0 group-hover:opacity-100" />
                                        ) : sortConfig.direction === 'asc' ? (
                                            <SortAscIcon className="w-4 h-4 text-blue-600" />
                                        ) : (
                                            <SortDescIcon className="w-4 h-4 text-blue-600" />
                                        )}
                                    </div>
                                </th>
                                <th className="px-6 py-4 text-left text-xs font-black text-gray-400 uppercase tracking-widest">
                                    Contact
                                </th>
                                <th className="px-6 py-4 text-left text-xs font-black text-gray-400 uppercase tracking-widest">
                                    Effectifs
                                </th>
                                <th className="px-6 py-4 text-left text-xs font-black text-gray-400 uppercase tracking-widest">
                                    Thème & Note
                                </th>
                                <th className="px-6 py-4 text-left text-xs font-black text-gray-400 uppercase tracking-widest">
                                    Statut
                                </th>
                                <th className="px-6 py-4 text-right text-xs font-black text-gray-400 uppercase tracking-widest">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-100">
                            {sortedBookings.map((g) => {
                                const isCancelled = g.status === 'cancelled';
                                const communeDisplay = renderCommuneDisplay(g);
                                const hasStudents = g.studentCount !== undefined;
                                const hasAdults = g.adultCount !== undefined;
                                const dateFR = new Date(g.date.replace(/-/g, '/')).toLocaleDateString('fr-FR');

                                return (
                                    <tr
                                        key={g.id}
                                        onClick={() => setViewingGroupId(g.id)}
                                        className={`group hover:bg-gray-50/50 transition-colors cursor-pointer ${
                                            selectedIds.has(g.id) ? 'bg-blue-50/50' : ''
                                        }`}
                                    >
                                        <td className="px-6 py-4 align-top" onClick={(e) => e.stopPropagation()}>
                                            <input
                                                type="checkbox"
                                                checked={selectedIds.has(g.id)}
                                                onChange={() => toggleSetItem(selectedIds, setSelectedIds, g.id)}
                                                aria-label={`Sélectionner ${g.structure}`}
                                                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                            />
                                        </td>
                                        <td className="px-6 py-4 align-top whitespace-nowrap">
                                            <div className="flex flex-col">
                                                <span
                                                    className={`text-sm font-black tabular-nums ${
                                                        isCancelled ? 'line-through text-gray-400' : 'text-gray-900'
                                                    }`}
                                                >
                                                    {dateFR}
                                                    {g.time ? ` à ${g.time}` : ''}
                                                </span>
                                                <span className="text-[10px] font-bold text-gray-400 mt-1 uppercase tracking-wider">
                                                    {g.animators && g.animators.length > 0
                                                        ? g.animators.join(', ')
                                                        : 'Animateur non précisé'}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 align-top max-w-[260px]">
                                            <div className="flex flex-col">
                                                <span
                                                    className={`text-sm font-bold ${
                                                        isCancelled ? 'line-through text-gray-400' : 'text-gray-800'
                                                    }`}
                                                >
                                                    {g.structure}{' '}
                                                    {g.audienceLevel && (
                                                        <span className="text-gray-400 font-normal">({g.audienceLevel})</span>
                                                    )}
                                                </span>
                                                {communeDisplay && (
                                                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-tight mt-1">
                                                        {communeDisplay}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 align-top whitespace-nowrap">
                                            <div className="flex flex-col">
                                                <span className="text-sm font-bold text-gray-800">
                                                    {g.contactName || <span className="italic text-gray-400 font-normal">—</span>}
                                                </span>
                                                {g.phoneNumber && (
                                                    <span className="text-xs text-gray-500 mt-0.5 tabular-nums">
                                                        {g.phoneNumber}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 align-top whitespace-nowrap tabular-nums">
                                            {hasStudents || hasAdults ? (
                                                <div className="flex flex-col">
                                                    <span className="text-xs font-bold text-gray-700">
                                                        {hasStudents ? `${g.studentCount} enf.` : '— enf.'}
                                                    </span>
                                                    <span className="text-xs text-gray-500 mt-0.5">
                                                        {hasAdults ? `${g.adultCount} ad.` : '— ad.'}
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="text-xs text-gray-400 italic">—</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 align-top max-w-[240px]">
                                            <div className="flex flex-col">
                                                <span
                                                    className={`text-sm font-bold ${
                                                        isCancelled ? 'line-through text-gray-400' : 'text-blue-600'
                                                    }`}
                                                >
                                                    {g.theme || <span className="italic text-gray-400 font-normal">—</span>}
                                                </span>
                                                {g.note && (
                                                    <span className="text-xs text-gray-500 mt-1 whitespace-pre-line">
                                                        {g.note}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 align-top whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                            <select
                                                value={g.status || 'pending'}
                                                onChange={(e) =>
                                                    handleStatusChange(g, e.target.value as GroupBooking['status'])
                                                }
                                                aria-label={`Statut pour ${g.structure}`}
                                                className={`px-2 py-1 rounded text-[10px] font-black uppercase tracking-widest border cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 ${statusSelectStyle(
                                                    g.status || 'pending'
                                                )}`}
                                            >
                                                <option value="pending">À confirmer</option>
                                                <option value="validated">Validé</option>
                                                <option value="cancelled">Annulé</option>
                                            </select>
                                        </td>
                                        <td className="px-6 py-4 align-top text-right whitespace-nowrap">
                                            <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setFormState({ open: true, mode: 'duplicate', data: g })
                                                    }
                                                    className="p-2 text-gray-400 hover:text-blue-600 bg-white hover:bg-blue-50 rounded-lg border border-gray-100 transition-all shadow-sm cursor-pointer"
                                                    title="Dupliquer"
                                                >
                                                    <DocumentDuplicateIcon className="w-4 h-4" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setFormState({ open: true, mode: 'edit', data: g })
                                                    }
                                                    className="p-2 text-gray-400 hover:text-indigo-600 bg-white hover:bg-indigo-50 rounded-lg border border-gray-100 transition-all shadow-sm cursor-pointer"
                                                    title="Modifier"
                                                >
                                                    <PencilIcon className="w-4 h-4" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setDeleteId(g.id)}
                                                    className="p-2 text-gray-400 hover:text-red-600 bg-white hover:bg-red-50 rounded-lg border border-gray-100 transition-all shadow-sm cursor-pointer"
                                                    title="Supprimer"
                                                >
                                                    <TrashIcon className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                ) : (
                    <div className="px-6 py-12 text-center">
                        <div className="flex flex-col items-center justify-center gap-2">
                            <div className="p-3 bg-gray-100 rounded-full text-gray-400 mb-1">
                                <BuildingOfficeIcon className="w-6 h-6" />
                            </div>
                            <p className="text-base font-bold text-gray-800">
                                {activeYearGroupBookings.length === 0
                                    ? `Aucun accueil de groupe enregistré pour ${settings.activeYear}`
                                    : 'Aucun accueil de groupe trouvé'}
                            </p>
                            <p className="text-xs text-gray-500 max-w-sm">
                                {searchTerm
                                    ? `Aucun résultat pour "${searchTerm}". Essayez de modifier votre recherche ou vos filtres.`
                                    : activeYearGroupBookings.length === 0
                                    ? 'Centralisez ici les accueils hors cadre scolaire classique (lycées, IUT, MAS, structures spécialisées, formations...).'
                                    : 'Aucun accueil de groupe ne correspond aux filtres sélectionnés.'}
                            </p>
                            <div className="mt-2 flex items-center gap-3">
                                {(searchTerm || totalActiveFiltersCount > 0) && (
                                    <button
                                        type="button"
                                        onClick={resetAllFilters}
                                        className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                                    >
                                        Réinitialiser les filtres
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setFormState({ open: true, mode: 'create', data: null })}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                                >
                                    <PlusCircleIcon className="w-4 h-4" />
                                    <span>Ajouter un accueil</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Fiche détaillée de l'accueil de groupe */}
            {viewingGroup && (
                <div
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[500]"
                    onClick={() => setViewingGroupId(null)}
                >
                    <div
                        className="bg-white rounded-3xl shadow-2xl p-8 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-start mb-6">
                            <div>
                                <h2 className="text-2xl font-black text-gray-800 uppercase tracking-tight">
                                    {viewingGroup.structure}
                                </h2>
                                <p className="text-blue-600 font-bold">
                                    {new Date(viewingGroup.date.replace(/-/g, '/')).toLocaleDateString('fr-FR', {
                                        weekday: 'long',
                                        day: 'numeric',
                                        month: 'long',
                                        year: 'numeric',
                                    })}
                                    {viewingGroup.time ? ` à ${viewingGroup.time}` : ''}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setViewingGroupId(null)}
                                className="p-2 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
                                title="Fermer"
                            >
                                <XIcon className="w-6 h-6 text-gray-400" />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div className="space-y-6">
                                <div>
                                    <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-3">
                                        Informations Contact
                                    </h3>
                                    <div className="bg-gray-50 rounded-2xl p-4 space-y-3">
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                                Nom
                                            </p>
                                            <p className="font-bold text-gray-800">
                                                {viewingGroup.contactName || 'Non renseigné'}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                                Téléphone
                                            </p>
                                            <p className="font-bold text-gray-800 tabular-nums">
                                                {viewingGroup.phoneNumber
                                                    ? formatPhoneNumber(viewingGroup.phoneNumber)
                                                    : 'Non renseigné'}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-3">
                                        Structure & Public
                                    </h3>
                                    <div className="bg-gray-50 rounded-2xl p-4 space-y-3">
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                                Structure accueillie
                                            </p>
                                            <p className="font-bold text-gray-800">{viewingGroup.structure}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                                Commune
                                            </p>
                                            <p className="font-bold text-gray-800">
                                                {renderCommuneDisplay(viewingGroup) || 'Non renseignée'}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                                Public / Niveau
                                            </p>
                                            <p className="font-bold text-gray-800">
                                                {viewingGroup.audienceLevel || 'Non précisé'}
                                            </p>
                                        </div>
                                        <div className="pt-2 border-t border-gray-200 mt-2 grid grid-cols-2 gap-4">
                                            <div>
                                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                                    Enfants
                                                </p>
                                                <p className="font-bold text-blue-600 text-lg tabular-nums">
                                                    {viewingGroup.studentCount !== undefined
                                                        ? viewingGroup.studentCount
                                                        : '—'}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                                    Adultes
                                                </p>
                                                <p className="font-bold text-gray-800 text-lg tabular-nums">
                                                    {viewingGroup.adultCount !== undefined
                                                        ? viewingGroup.adultCount
                                                        : '—'}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-6">
                                <div>
                                    <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-3">
                                        Statut de l&apos;accueil
                                    </h3>
                                    <div
                                        className={`rounded-2xl p-4 border flex flex-col gap-3 ${
                                            viewingGroup.status === 'validated'
                                                ? 'bg-emerald-50/70 border-emerald-200'
                                                : viewingGroup.status === 'cancelled'
                                                ? 'bg-red-50/70 border-red-200'
                                                : 'bg-amber-50/70 border-amber-200'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div
                                                className={`p-2 rounded-xl shrink-0 ${
                                                    viewingGroup.status === 'validated'
                                                        ? 'bg-emerald-100 text-emerald-700'
                                                        : viewingGroup.status === 'cancelled'
                                                        ? 'bg-red-100 text-red-700'
                                                        : 'bg-amber-100 text-amber-700'
                                                }`}
                                            >
                                                {viewingGroup.status === 'validated' ? (
                                                    <CheckIcon className="w-5 h-5" />
                                                ) : viewingGroup.status === 'cancelled' ? (
                                                    <XIcon className="w-5 h-5" />
                                                ) : (
                                                    <ClockIcon className="w-5 h-5" />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                                    État actuel
                                                </p>
                                                <p
                                                    className={`font-black text-base whitespace-nowrap ${
                                                        viewingGroup.status === 'validated'
                                                            ? 'text-emerald-700'
                                                            : viewingGroup.status === 'cancelled'
                                                            ? 'text-red-700'
                                                            : 'text-amber-700'
                                                    }`}
                                                >
                                                    {viewingGroup.status === 'validated'
                                                        ? 'Validé'
                                                        : viewingGroup.status === 'cancelled'
                                                        ? 'Annulé'
                                                        : 'À confirmer'}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="pt-2.5 border-t border-black/10 flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">
                                                Statut :
                                            </span>
                                            <select
                                                value={viewingGroup.status || 'pending'}
                                                onChange={(e) =>
                                                    handleStatusChange(
                                                        viewingGroup,
                                                        e.target.value as GroupBooking['status']
                                                    )
                                                }
                                                aria-label="Changer le statut de l'accueil"
                                                className={`px-2.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider border cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-full ${statusSelectStyle(
                                                    viewingGroup.status || 'pending'
                                                )}`}
                                            >
                                                <option value="pending">À confirmer</option>
                                                <option value="validated">Validé</option>
                                                <option value="cancelled">Annulé</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-3">
                                        Animation & Encadrement
                                    </h3>
                                    <div className="bg-blue-50 rounded-2xl p-4 space-y-3 border border-blue-100">
                                        <div>
                                            <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">
                                                Animateur(s)
                                            </p>
                                            <p className="font-bold text-blue-900">
                                                {viewingGroup.animators && viewingGroup.animators.length > 0
                                                    ? viewingGroup.animators.join(', ')
                                                    : 'Non précisé'}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">
                                                Thème
                                            </p>
                                            <p className="font-bold text-blue-900">
                                                {viewingGroup.theme || 'Non précisé'}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {viewingGroup.note && (
                                    <div>
                                        <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-3">
                                            Note / Commentaire
                                        </h3>
                                        <div className="bg-gray-50 rounded-2xl p-4">
                                            <p className="text-sm text-gray-700 whitespace-pre-wrap">
                                                {viewingGroup.note}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="mt-8 pt-6 border-t border-gray-100 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    const g = viewingGroup;
                                    setViewingGroupId(null);
                                    setTimeout(() => setFormState({ open: true, mode: 'edit', data: g }), 10);
                                }}
                                className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl font-black text-sm uppercase tracking-wider hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 cursor-pointer"
                            >
                                Modifier
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewingGroupId(null)}
                                className="px-6 py-2.5 bg-gray-100 text-gray-600 rounded-xl font-bold hover:bg-gray-200 transition-all cursor-pointer"
                            >
                                Fermer
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {formState.open && (
                <GroupFormModal
                    initialData={formState.data}
                    mode={formState.mode}
                    activeYear={settings.activeYear}
                    onSave={handleSaveFromModal}
                    onCancel={() => setFormState({ open: false, mode: 'create', data: null })}
                />
            )}

            <ConfirmationModal
                isOpen={Boolean(deleteId)}
                title="Supprimer cet accueil de groupe ?"
                message="Cette action supprimera définitivement cet accueil de groupe et le retirera des statistiques."
                confirmLabel="Supprimer"
                cancelLabel="Annuler"
                isDanger={true}
                onConfirm={confirmSingleDelete}
                onCancel={() => setDeleteId(null)}
            />

            <ConfirmationModal
                isOpen={showBulkDeleteConfirm}
                title={`Supprimer ${selectedIds.size} accueil(s) de groupe ?`}
                message="Cette action supprimera définitivement les accueils sélectionnés."
                confirmLabel="Supprimer la sélection"
                cancelLabel="Annuler"
                isDanger={true}
                onConfirm={confirmBulkDelete}
                onCancel={() => setShowBulkDeleteConfirm(false)}
            />
        </div>
    );
};

export default ManageGroups;

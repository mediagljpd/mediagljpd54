
import React, { useState, useContext, useEffect, useMemo } from 'react';
import { Booking, Animation } from '../../types';
import { formatPhoneNumber } from '../../utils/formatters';
import { isPostHolidayFirstMorningSlot } from '../../utils/date';
import { AppContext } from '../../AppContext';
import BookingSlotPicker from './BookingSlotPicker';

const BookingEditForm: React.FC<{
    booking: Booking;
    animations: Animation[];
    bookings: Booking[];
    onSave: (booking: Booking) => Promise<void> | void;
    onCancel: () => void;
}> = ({ booking, animations, bookings, onSave, onCancel }) => {
    const { currentUser, settings } = useContext(AppContext);
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isSubmitting) onCancel();
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [onCancel, isSubmitting]);

    const [isDailyConflictUnlocked, setIsDailyConflictUnlocked] = useState(false);
    const [showSlotPicker, setShowSlotPicker] = useState(false);
    const [formData, setFormData] = useState<Booking>({
        ...booking, 
        email: booking.email || '',
        busInfo: booking.busInfo || '',
        noBusRequired: booking.noBusRequired || false,
        busCost: booking.busCost || 0,
        busStatus: booking.busStatus || 'pending'
    });

    const currentAnimation = useMemo(() => {
        return animations.find(a => a.id === formData.animationId) || animations[0];
    }, [animations, formData.animationId]);

    const originalAnimatorName = useMemo(() => {
        const origAnim = animations.find(a => a.id === booking.animationId);
        return (origAnim?.animator || '').trim();
    }, [animations, booking.animationId]);

    const animationAnimatorMap = useMemo(() => {
        return animations.reduce((acc, anim) => {
            if (anim.animator) acc[anim.id] = anim.animator;
            return acc;
        }, {} as Record<string, string>);
    }, [animations]);

    const animatorSettings = useMemo(() => {
        const animName = currentAnimation?.animator?.trim();
        if (!animName) return { unavailableDates: [], inactiveSlots: [] };
        
        const matchingKey = Object.keys(settings.animatorSettings || {}).find(
            key => key.trim().toLowerCase() === animName.toLowerCase()
        );
        
        return matchingKey ? settings.animatorSettings![matchingKey] : { unavailableDates: [], inactiveSlots: [] };
    }, [currentAnimation, settings.animatorSettings]);

    const animatorAvailability = useMemo(() => {
        const dateString = formData.date;
        const timeVal = formData.time;

        // Règle post-vacances : premier créneau de 9h après les vacances scolaires
        const isSlotChanged = formData.date !== booking.date || Number(formData.time) !== Number(booking.time);
        if (isSlotChanged && isPostHolidayFirstMorningSlot(dateString, timeVal, settings.holidays, settings.allowedDays)) {
            return {
                available: false,
                canUnlockDailyConflict: false,
                isDailyConflictOverridden: false,
                reason: "Le créneau de 9h lors de la reprise après des vacances scolaires est indisponible pour toute animation."
            };
        }

        const animatorName = currentAnimation?.animator?.trim();
        if (!animatorName) {
            return { available: true, canUnlockDailyConflict: false, isDailyConflictOverridden: false, reason: "" };
        }

        // 1. Check if the date is marked as unavailable for this animator (considering half-days)
        if ((animatorSettings.unavailableDates || []).includes(dateString)) {
            const halfDay = animatorSettings.unavailableHalfDays?.[dateString];
            const timeNum = Number(timeVal);

            if (!halfDay) {
                // Whole day is unavailable
                return { available: false, canUnlockDailyConflict: false, isDailyConflictOverridden: false, reason: "L'animateur est marqué comme indisponible à cette date." };
            } else if (halfDay === 'morning' && timeNum < 13) {
                return { available: false, canUnlockDailyConflict: false, isDailyConflictOverridden: false, reason: "L'animateur est indisponible le matin à cette date." };
            } else if (halfDay === 'afternoon' && timeNum >= 13) {
                return { available: false, canUnlockDailyConflict: false, isDailyConflictOverridden: false, reason: "L'animateur est indisponible l'après-midi à cette date." };
            }
        }

        // 2. Check if the slot (time) is inactive for this animator
        if ((animatorSettings.inactiveSlots || []).some(s => Number(s) === Number(timeVal))) {
            return { available: false, canUnlockDailyConflict: false, isDailyConflictOverridden: false, reason: `Le créneau de ${timeVal}h est désactivé pour cet animateur.` };
        }

        // 3. Check if the animator has another booking on that date (excluding this booking itself)
        const otherBookings = bookings.filter(b => b.id !== formData.id);
        const animatorBookingsOnDate = otherBookings.filter(b => {
            if (b.date !== dateString) return false;
            const bookingAnimator = animationAnimatorMap[b.animationId]?.trim().toLowerCase();
            return bookingAnimator === animatorName.toLowerCase();
        });
        const animatorHasBookingOnDate = animatorBookingsOnDate[0];

        const isSameOriginalAssignment =
            formData.date === booking.date &&
            animatorName.toLowerCase() === originalAnimatorName.toLowerCase();

        const conflictAlreadyAuthorized =
            isSameOriginalAssignment && (
                Boolean(booking.allowAnimatorConflictOverride) ||
                animatorBookingsOnDate.some(b => Boolean(b.allowAnimatorConflictOverride))
            );

        const isDailyConflictOverridden = Boolean(animatorHasBookingOnDate) && (isDailyConflictUnlocked || conflictAlreadyAuthorized);

        if (animatorHasBookingOnDate && !isDailyConflictOverridden) {
            return { 
                available: false,
                canUnlockDailyConflict: true,
                isDailyConflictOverridden: false,
                reason: `L'animateur a déjà une autre animation ce jour-là ("${animatorHasBookingOnDate.animationTitle}" à ${animatorHasBookingOnDate.time}h).` 
            };
        }

        // 4. Check monthly bookings limit for this animator
        if (animatorSettings.monthlyBookingLimit !== undefined) {
            const bookingDate = new Date(dateString.replace(/-/g, '/'));
            const bYear = bookingDate.getFullYear();
            const bMonth = bookingDate.getMonth();

            const currentMonthBookingCount = otherBookings.filter(b => {
                const bD = new Date(b.date.replace(/-/g, '/'));
                const isSameMonth = bD.getFullYear() === bYear && bD.getMonth() === bMonth;
                if (!isSameMonth) return false;

                const bookingAnimator = animationAnimatorMap[b.animationId]?.trim().toLowerCase();
                return bookingAnimator === animatorName.toLowerCase();
            }).length;

            if (currentMonthBookingCount >= animatorSettings.monthlyBookingLimit) {
                return { 
                    available: false,
                    canUnlockDailyConflict: false,
                    isDailyConflictOverridden,
                    reason: `L'animateur a atteint sa limite mensuelle de réservations (${animatorSettings.monthlyBookingLimit}) pour ce mois.` 
                };
            }
        }

        return {
            available: true,
            canUnlockDailyConflict: false,
            isDailyConflictOverridden,
            reason: isDailyConflictOverridden && animatorHasBookingOnDate
                ? `Déblocage exceptionnel actif : ${animatorName} a déjà "${animatorHasBookingOnDate.animationTitle}" à ${animatorHasBookingOnDate.time}h ce jour-là.`
                : ""
        };
    }, [currentAnimation, formData.date, formData.time, formData.id, booking.date, booking.time, booking.allowAnimatorConflictOverride, originalAnimatorName, isDailyConflictUnlocked, animatorSettings, bookings, animationAnimatorMap, settings.holidays, settings.allowedDays]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        let finalValue: any = value;
        if (type === 'number') {
            finalValue = value === '' ? 0 : parseInt(value, 10);
        } else if (type === 'checkbox') {
            finalValue = (e.target as HTMLInputElement).checked;
        }
        setFormData(prev => ({ ...prev, [name]: finalValue }));
    };

    const handleAnimationChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const newAnimationId = e.target.value;
        const selectedAnimation = animations.find(a => a.id === newAnimationId);
        if (selectedAnimation) {
            setIsDailyConflictUnlocked(false);
            setFormData(prev => ({
                ...prev,
                animationId: newAnimationId,
                animationTitle: selectedAnimation.title,
            }));
        }
    };

    const handleSlotSelect = (date: string, time: number) => {
        setIsDailyConflictUnlocked(false);
        setFormData(prev => ({
            ...prev,
            date,
            time
        }));
        setShowSlotPicker(false);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;
        
        if (!animatorAvailability.available) {
            alert(`Impossible de sauvegarder : ${animatorAvailability.reason}`);
            return;
        }

        // Final sanity check for conflicts in case multi-user environment
        const otherBookings = bookings.filter(b => b.id !== formData.id);
        
        const slotConflict = otherBookings.find(b => 
            b.date === formData.date && 
            b.time === formData.time
        );

        if (slotConflict) {
            alert(`Conflit de créneau : L'heure de ${formData.time}h est déjà réservée pour l'animation "${slotConflict.animationTitle}".`);
            return;
        }

        const isAfternoon = formData.time === 14 || formData.time === 15;
        if (isAfternoon) {
            const otherTime = formData.time === 14 ? 15 : 14;
            const afternoonConflict = otherBookings.find(b => 
                b.date === formData.date && 
                b.time === otherTime
            );
            if (afternoonConflict) {
                alert(`Conflit d'après-midi : Le créneau de ${otherTime}h est déjà occupé par "${afternoonConflict.animationTitle}". Un seul atelier est possible par après-midi.`);
                return;
            }
        }

        const formattedBooking: Booking = {
            ...formData,
            phoneNumber: formatPhoneNumber(formData.phoneNumber),
            allowAnimatorConflictOverride: isDailyConflictUnlocked || (Boolean(booking.allowAnimatorConflictOverride) && animatorAvailability.isDailyConflictOverridden)
        };
        setIsSubmitting(true);
        try {
            await onSave(formattedBooking);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[2000] flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                    <h2 className="text-xl font-black text-gray-800 uppercase tracking-tight">Modifier la réservation</h2>
                    <button type="button" disabled={isSubmitting} onClick={onCancel} className="p-2 hover:bg-gray-200 rounded-full transition-colors text-gray-400 hover:text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto custom-scrollbar">
                    {/* Animation Selection */}
                    <div>
                        <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1.5 ml-1">Animation</label>
                        <select 
                            name="animationId" 
                            value={formData.animationId} 
                            onChange={handleAnimationChange} 
                            className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl font-bold focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                        >
                            {animations.map(anim => <option key={anim.id} value={anim.id}>{anim.title}</option>)}
                        </select>

                        {/* Animator & Availability Status */}
                        <div className="mt-2.5 text-xs">
                            {currentAnimation?.animator ? (
                                <div className={`flex flex-col gap-1 p-3.5 rounded-2xl border transition-all ${
                                    !animatorAvailability.available
                                        ? 'bg-rose-50/40 border-rose-100 text-rose-800'
                                        : animatorAvailability.isDailyConflictOverridden
                                        ? 'bg-amber-50/60 border-amber-200 text-amber-900'
                                        : 'bg-emerald-50/40 border-emerald-100 text-emerald-800'
                                }`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold">
                                            Animateur : <span className="underline decoration-dotted">{currentAnimation.animator}</span>
                                        </span>
                                        <div className="flex items-center gap-2">
                                            {animatorAvailability.isDailyConflictOverridden && isDailyConflictUnlocked && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsDailyConflictUnlocked(false)}
                                                    className="text-[10px] font-bold text-amber-700 hover:text-amber-900 underline cursor-pointer"
                                                >
                                                    Reverrouiller
                                                </button>
                                            )}
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                                !animatorAvailability.available
                                                    ? 'bg-rose-100/80 text-rose-700'
                                                    : animatorAvailability.isDailyConflictOverridden
                                                    ? 'bg-amber-100 text-amber-800'
                                                    : 'bg-emerald-100/80 text-emerald-700'
                                            }`}>
                                                {!animatorAvailability.available
                                                    ? '✗ Indisponible'
                                                    : animatorAvailability.isDailyConflictOverridden
                                                    ? 'Débloqué (exception)'
                                                    : '✓ Disponible'}
                                            </span>
                                        </div>
                                    </div>
                                    {!animatorAvailability.available && (
                                        <>
                                            <p className="text-[11px] font-semibold mt-1 text-rose-700 font-sans tracking-wide leading-relaxed">
                                                ⚠️ {animatorAvailability.reason}
                                            </p>
                                            {animatorAvailability.canUnlockDailyConflict && (
                                                <div className="mt-2 pt-2 border-t border-rose-200/70 flex flex-wrap items-center justify-between gap-2">
                                                    <span className="text-[11px] font-medium text-rose-700/90">
                                                        Cas exceptionnel (remplacement d&apos;un animateur) ?
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setIsDailyConflictUnlocked(true)}
                                                        className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
                                                    >
                                                        Débloquer
                                                    </button>
                                                </div>
                                            )}
                                        </>
                                    )}
                                    {animatorAvailability.available && animatorAvailability.isDailyConflictOverridden && animatorAvailability.reason && (
                                        <p className="text-[11px] font-semibold mt-1 text-amber-800 font-sans tracking-wide leading-relaxed">
                                            ⚠️ {animatorAvailability.reason}
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <div className="p-3.5 rounded-2xl border border-gray-150 bg-gray-50 text-gray-500 italic">
                                    Aucun animateur assigné à cette animation.
                                </div>
                            )}
                        </div>
                    </div>
                    
                    {/* Slot Display & Trigger */}
                    <div className="bg-indigo-50 rounded-2xl p-4 border border-indigo-100">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-center gap-4">
                                <div className="w-12 h-12 rounded-xl bg-white shadow-sm flex flex-col items-center justify-center text-indigo-600 border border-indigo-100">
                                    <span className="text-[10px] font-black leading-none uppercase">{new Date(formData.date.replace(/-/g, '/')).toLocaleDateString('fr-FR', { weekday: 'short' })}</span>
                                    <span className="text-lg font-black leading-none">{new Date(formData.date.replace(/-/g, '/')).getDate()}</span>
                                </div>
                                <div>
                                    <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest mb-0.5">Créneau sélectionné</p>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-sm font-bold text-gray-700 capitalize">
                                            {new Date(formData.date.replace(/-/g, '/')).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                                        </span>
                                        <span className="text-lg font-black text-indigo-700">à {formData.time}h00</span>
                                    </div>
                                </div>
                            </div>
                            
                            <button 
                                type="button"
                                onClick={() => setShowSlotPicker(true)}
                                className="px-4 py-2 bg-white text-indigo-600 rounded-xl font-black text-xs uppercase tracking-wider border border-indigo-200 hover:bg-black hover:text-white hover:border-black transition-all shadow-sm"
                            >
                                Changer la date
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                        {settings.enableBookingStatus && (
                            <div className="md:col-span-2 bg-amber-50/70 border border-amber-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <label className="block text-xs font-black text-amber-900 uppercase tracking-widest mb-0.5">Statut de la réservation</label>
                                    <p className="text-xs text-amber-700">Définissez si cette réservation est en attente de confirmation par l'enseignant ou validée.</p>
                                </div>
                                <select 
                                    name="status" 
                                    value={formData.status || 'pending'} 
                                    onChange={handleChange}
                                    className="p-2.5 bg-white border border-amber-300 rounded-xl font-black text-sm text-gray-800 shadow-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                                >
                                    <option value="pending">⏳ À confirmer</option>
                                    <option value="validated">✅ Validé</option>
                                </select>
                            </div>
                        )}
                        <div>
                            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1">Enseignant</label>
                            <input type="text" name="teacherName" value={formData.teacherName} onChange={handleChange} required className="w-full p-2.5 bg-gray-50 border rounded-xl font-bold"/>
                        </div>
                        <div>
                            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1">Commune</label>
                            <input type="text" name="commune" value={formData.commune} onChange={handleChange} required className="w-full p-2.5 bg-gray-50 border rounded-xl font-bold" placeholder="ex: MEXY (54135)"/>
                        </div>
                        <div>
                            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1">École</label>
                            <input type="text" name="schoolName" value={formData.schoolName} onChange={handleChange} required className="w-full p-2.5 bg-gray-50 border rounded-xl font-bold"/>
                        </div>
                        <div>
                            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1">Niveau</label>
                            <input type="text" name="classLevel" value={formData.classLevel} onChange={handleChange} required className="w-full p-2.5 bg-gray-50 border rounded-xl font-bold"/>
                        </div>
                        <div>
                            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1">Email Enseignant</label>
                            <input type="email" name="email" value={formData.email} onChange={handleChange} required className="w-full p-2.5 bg-gray-50 border rounded-xl font-bold"/>
                        </div>
                        <div>
                            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1">Téléphone Enseignant</label>
                            <input type="text" name="phoneNumber" value={formData.phoneNumber} onChange={handleChange} required className="w-full p-2.5 bg-gray-50 border rounded-xl font-bold"/>
                        </div>
                        <div>
                            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1">Nombre d'élèves</label>
                            <input type="number" name="studentCount" value={formData.studentCount} onChange={handleChange} required className="w-full p-2.5 bg-gray-50 border rounded-xl font-bold"/>
                        </div>
                        <div>
                            <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-1">Nombre d'adultes</label>
                            <input type="number" name="adultCount" value={formData.adultCount} onChange={handleChange} required className="w-full p-2.5 bg-gray-50 border rounded-xl font-bold"/>
                        </div>
                        <div className="md:col-span-2">
                            <div className="flex items-center justify-between mb-1">
                                <label htmlFor="editBusInfo" className="block text-xs font-black text-gray-400 uppercase tracking-widest">
                                    Consignes pour le bus
                                </label>
                                {formData.noBusRequired && (
                                    <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                                        Note : Réservation marquée sans bus nécessaire
                                    </span>
                                )}
                            </div>
                            <textarea 
                                id="editBusInfo"
                                name="busInfo" 
                                rows={3}
                                value={formData.busInfo || ''} 
                                onChange={handleChange} 
                                placeholder="Ex : Où et à quelle heure doit passer le bus (adresse exacte de départ, horaires, consignes particulières de passage)..."
                                className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl font-medium text-sm text-gray-800 focus:ring-2 focus:ring-indigo-500 outline-none transition-all placeholder:text-gray-400"
                            />
                            <p className="text-[11px] text-gray-500 mt-1">
                                Précisez où et à quelle heure doit passer le bus pour la prise en charge de la classe. Ce champ peut être renseigné ou modifié librement par tous les utilisateurs.
                            </p>
                        </div>
                    </div>

                    <div className="flex justify-end gap-3 pt-6 border-t border-gray-100 sticky bottom-0 bg-white">
                        <button type="button" disabled={isSubmitting} onClick={onCancel} className="px-6 py-2.5 rounded-xl font-bold text-gray-500 hover:bg-gray-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">Annuler</button>
                        <button 
                            type="submit" 
                            disabled={!animatorAvailability.available || isSubmitting}
                            className={`px-10 py-2.5 rounded-xl font-black text-sm uppercase tracking-wider shadow-lg transform active:scale-95 transition-all flex items-center gap-2 ${
                                animatorAvailability.available && !isSubmitting
                                ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-100' 
                                : 'bg-gray-300 text-gray-500 cursor-not-allowed shadow-none active:scale-100'
                            }`}
                        >
                            {isSubmitting ? (
                                <>
                                    <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                                    Enregistrement...
                                </>
                            ) : (
                                'Sauvegarder'
                            )}
                        </button>
                    </div>
                </form>
            </div>

            {/* Modal de sélection de créneau */}
            {showSlotPicker && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-[110] flex items-center justify-center p-4" onClick={() => setShowSlotPicker(false)}>
                    <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                            <h3 className="text-sm font-black text-gray-800 uppercase tracking-wider">Modifier le créneau</h3>
                            <button onClick={() => setShowSlotPicker(false)} className="p-1.5 hover:bg-gray-200 rounded-full transition-colors text-gray-400">
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" /></svg>
                            </button>
                        </div>
                        <div className="p-4">
                            <BookingSlotPicker 
                                animation={currentAnimation}
                                selectedDate={formData.date}
                                selectedTime={formData.time}
                                currentBookingId={formData.id}
                                onSelect={handleSlotSelect}
                            />
                        </div>
                        <div className="p-4 bg-gray-50 flex justify-center">
                            <button 
                                type="button" 
                                onClick={() => setShowSlotPicker(false)}
                                className="text-[10px] font-black text-gray-400 uppercase tracking-widest hover:text-gray-600"
                            >
                                Fermer sans changer
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default BookingEditForm;

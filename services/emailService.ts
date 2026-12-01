
import { Booking, Animator, AppSettings, Animation } from '../types';

/**
 * CONFIGURATION EMAILJS
 */
const MAIN_SERVICE_ID = 'service_2tqb6yh'; 
const MAIN_PUBLIC_KEY = 'f3k30dsN4n8aHPNzR'; 

const TEACHER_SERVICE_ID = 'service_4usv5u7'; 
const TEACHER_PUBLIC_KEY = 'zcDY1OLyk44t-qy2G'; 

const TEMPLATE_ID_RAPPEL = 'template_rappel';
const TEMPLATE_ID_CONFIRMATION_TEACHER = 'template_enseignant';
const TEMPLATE_ID_NOTIFICATION_ANIMATOR = 'template_animateur';
const TEMPLATE_ID_BOOKING_LIST = 'template_liste';

declare global {
    interface Window {
        emailjs: any;
    }
}

const escapeHtml = (str: string) =>
    str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

/**
 * Remplace les variables {{{variable}}} et {{variable}} par leurs valeurs
 */
const renderTemplate = (template: string, params: Record<string, any>) => {
    let rendered = template;
    Object.entries(params).forEach(([key, value]) => {
        const val = value !== undefined && value !== null ? String(value) : "";
        const regex = new RegExp(`{{{${key}}}|{{${key}}}`, 'g');
        rendered = rendered.replace(regex, val);
    });
    return rendered;
};

/**
 * Formate une date YYYY-MM-DD en DD/MM/YYYY
 */
const formatDateFR = (dateStr: string) => {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

/**
 * Formate une date YYYY-MM-DD en Format Long FR (ex: Jeudi 4 juin 2026)
 */
const formatLongDateOnlyFR = (dateStr: string) => {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const date = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    
    const options: Intl.DateTimeFormatOptions = { 
        weekday: 'long', 
        day: 'numeric', 
        month: 'long', 
        year: 'numeric' 
    };
    
    let formatted = date.toLocaleDateString('fr-FR', options);
    // Capitalisation de la première lettre (jour de la semaine)
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

/**
 * Formate une date YYYY-MM-DD en Format Long FR avec horaire
 */
const formatLongDateFR = (dateStr: string, time: string) => {
    return `${formatLongDateOnlyFR(dateStr)} à ${time}h`;
};

export interface EmailSendResult {
    sent: boolean;
    skipped?: boolean;
    reason?: string;
    status?: number;
    text?: string;
    recipient?: string;
}

const EMAILJS_REST_ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';
const EMAILJS_TIMEOUT_MS = 20000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const sanitizeLogoUrl = (logoUrl?: string) => {
    if (!logoUrl) return '';
    // Avoid exceeding EmailJS 50KB variable size limit if a data URI was ever stored
    if (logoUrl.startsWith('data:') && logoUrl.length > 5000) return '';
    return logoUrl;
};

const formatEmailJSError = (err: any): string => {
    const status = typeof err?.status === 'number' ? err.status : undefined;
    const rawText = String(err?.text || err?.message || err || '').trim();
    const lower = rawText.toLowerCase();

    if (err?.name === 'AbortError' || lower.includes('timeout') || lower.includes('expiré')) {
        return "Délai d'attente dépassé lors de la connexion à EmailJS (réseau lent ou bloqué).";
    }
    if (status === 400) {
        if (lower.includes('recipient') || lower.includes('to_email') || lower.includes('empty')) {
            return "Adresse e-mail du destinataire refusée par EmailJS (vide ou invalide).";
        }
        return `Requête refusée par EmailJS (400)${rawText ? ` : ${rawText}` : '.'}`;
    }
    if (status === 401 || status === 403) {
        return `Autorisation refusée par EmailJS (${status})${rawText ? ` : ${rawText}` : '.'}`;
    }
    if (status === 404) {
        return `Service ou modèle EmailJS introuvable (404)${rawText ? ` : ${rawText}` : '.'}`;
    }
    if (status === 413 || lower.includes('size') || lower.includes('limit')) {
        return "Contenu de l'e-mail trop volumineux pour EmailJS (limite de 50 Ko dépassée).";
    }
    if (status === 422) {
        return `Paramètres du modèle EmailJS invalides (422)${rawText ? ` : ${rawText}` : '.'}`;
    }
    if (status === 429 || lower.includes('too many') || lower.includes('rate')) {
        return "Trop d'e-mails envoyés simultanément : limite temporaire EmailJS atteinte (429). Réessayez dans quelques secondes.";
    }
    if (status && status >= 500) {
        return `Erreur temporaire des serveurs EmailJS (${status}). Réessayez dans un instant.`;
    }
    if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network')) {
        return "Impossible de contacter les serveurs EmailJS (vérifiez votre connexion internet ou un bloqueur réseau).";
    }
    if (status) {
        return `Erreur EmailJS (${status})${rawText ? ` : ${rawText}` : '.'}`;
    }
    return rawText || "Erreur inconnue lors de l'envoi via EmailJS.";
};

/**
 * Envoie un e-mail via le SDK EmailJS (ou l'API REST officielle EmailJS en secours)
 * et vérifie explicitement la réponse serveur HTTP 200 OK d'EmailJS.
 */
const dispatchAndVerifyEmailJS = async (
    serviceId: string,
    templateId: string,
    templateParams: Record<string, any>,
    publicKey: string
): Promise<EmailSendResult> => {
    const recipient = String(templateParams.to_email || '').trim();
    if (!recipient || !EMAIL_REGEX.test(recipient)) {
        throw new Error(`Adresse e-mail du destinataire invalide : "${recipient || 'vide'}".`);
    }

    const cleanParams = {
        ...templateParams,
        to_email: recipient,
        logo_url: sanitizeLogoUrl(templateParams.logo_url),
    };

    try {
        if (window.emailjs && typeof window.emailjs.send === 'function') {
            const timeoutPromise = new Promise<never>((_, reject) =>
                setTimeout(() => reject({ name: 'AbortError', message: 'timeout' }), EMAILJS_TIMEOUT_MS)
            );
            const response = await Promise.race([
                window.emailjs.send(serviceId, templateId, cleanParams, publicKey),
                timeoutPromise
            ]);

            if (!response || response.status !== 200) {
                throw { status: response?.status, text: response?.text || 'Réponse inattendue d’EmailJS' };
            }

            return {
                sent: true,
                status: response.status,
                text: response.text || 'OK',
                recipient
            };
        }

        // Secours direct via l'API REST officielle EmailJS si le script CDN window.emailjs a été bloqué
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), EMAILJS_TIMEOUT_MS);
        try {
            const res = await fetch(EMAILJS_REST_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    service_id: serviceId,
                    template_id: templateId,
                    user_id: publicKey,
                    template_params: cleanParams
                }),
                signal: controller.signal
            });
            const text = await res.text();
            if (!res.ok || res.status !== 200) {
                throw { status: res.status, text };
            }
            return {
                sent: true,
                status: res.status,
                text: text || 'OK',
                recipient
            };
        } finally {
            clearTimeout(timer);
        }
    } catch (error: any) {
        const readableMessage = formatEmailJSError(error);
        console.error(`EmailJS Error [${templateId} -> ${recipient}]:`, error);
        throw new Error(readableMessage);
    }
};

export const emailService = {
    init: () => {
        if (window.emailjs && typeof window.emailjs.init === 'function') {
            window.emailjs.init(MAIN_PUBLIC_KEY);
        }
    },

    sendBookingReminder: async (booking: Booking, settings: AppSettings, animations?: Animation[]): Promise<EmailSendResult> => {
        if (settings.emailReminderEnabled === false) {
            console.log("EmailJS: Envoi de l'e-mail de rappel automatique désactivé dans les paramètres.");
            return { sent: false, skipped: true, reason: "Rappel automatique désactivé dans les paramètres." };
        }

        const info = settings.establishmentInfo || { name: "Médiathèque du Grand Longwy", email: "", phone: "", address: "" };
        const recipientsSent: string[] = [];
        const errors: string[] = [];

        // 1. Send to Teacher if enabled (default is true)
        const sendToTeacher = settings.emailReminderTargetTeachers !== false;
        if (sendToTeacher && booking.email && booking.email.trim() !== "") {
            const targetEmail = booking.email.trim();
            const params = {
                to_email: targetEmail,
                to_name: booking.teacherName,
                teacher_name: booking.teacherName,
                animation_title: booking.animationTitle,
                booking_date: formatLongDateOnlyFR(booking.date),
                booking_date_short: formatDateFR(booking.date),
                booking_date_clean: formatDateFR(booking.date).replace(/\//g, '.'),
                booking_time: `${booking.time}h00`,
                school_name: booking.schoolName,
                commune: booking.commune,
                student_count: booking.studentCount,
                adult_count: booking.adultCount,
                class_level: booking.classLevel || "",
                bus_info: booking.noBusRequired ? "Non" : `Oui ${booking.busInfo ? `(${booking.busInfo})` : ""}`,
                teacher_phone: booking.phoneNumber,
                teacher_email: booking.email,
                establishment_name: info.name,
                logo_url: info.logoUrl || "",
                header_bg_color: settings.headerBgColor || "#0f172a",
                reply_to: 'mediatheque@grandlongwy.fr',
                from_name: info.name,
                from_email: 'mediatheque@grandlongwy.fr'
            };

            const dynamicParams: any = { ...params };
            if (settings.emailReminderTemplate) {
                dynamicParams.message_html = renderTemplate(settings.emailReminderTemplate, params);
            }
            if (settings.emailReminderSubject) {
                dynamicParams.subject = renderTemplate(settings.emailReminderSubject, params);
            }

            try {
                await dispatchAndVerifyEmailJS(MAIN_SERVICE_ID, TEMPLATE_ID_RAPPEL, dynamicParams, MAIN_PUBLIC_KEY);
                recipientsSent.push(targetEmail);
                console.log('EmailJS: Rappel automatique enseignant confirmé (200 OK).');
            } catch (error: any) {
                errors.push(`Enseignant (${targetEmail}) : ${error.message}`);
            }
        }

        // 2. Send to Animator if enabled (default is false)
        const sendToAnimator = settings.emailReminderTargetAnimators === true;
        if (sendToAnimator && animations) {
            const animObj = animations.find(a => a.id === booking.animationId) || animations.find(a => a.title === booking.animationTitle);
            const animatorName = animObj?.animator;
            if (animatorName) {
                const animator = (settings.animators || []).find(
                    a => a.name.trim().toLowerCase() === animatorName.trim().toLowerCase()
                );
                if (animator && animator.email && animator.email.trim() !== "") {
                    if (recipientsSent.length > 0) {
                        await delay(450); // Évite le rate limit EmailJS 429 en envoi rapproché
                    }
                    const animatorEmail = animator.email.trim();
                    const params = {
                        to_email: animatorEmail,
                        to_name: animator.name,
                        teacher_name: booking.teacherName,
                        animation_title: booking.animationTitle,
                        booking_date: formatLongDateOnlyFR(booking.date),
                        booking_date_short: formatDateFR(booking.date),
                        booking_date_clean: formatDateFR(booking.date).replace(/\//g, '.'),
                        booking_time: `${booking.time}h00`,
                        school_name: booking.schoolName,
                        commune: booking.commune,
                        student_count: booking.studentCount,
                        adult_count: booking.adultCount,
                        class_level: booking.classLevel || "",
                        bus_info: booking.noBusRequired ? "Non" : `Oui ${booking.busInfo ? `(${booking.busInfo})` : ""}`,
                        teacher_phone: booking.phoneNumber,
                        teacher_email: booking.email,
                        establishment_name: info.name,
                        logo_url: info.logoUrl || "",
                        header_bg_color: settings.headerBgColor || "#0f172a",
                        reply_to: 'mediatheque@grandlongwy.fr',
                        from_name: info.name,
                        from_email: 'mediatheque@grandlongwy.fr'
                    };

                    const dynamicParams: any = { ...params };
                    if (settings.emailReminderTemplate) {
                        dynamicParams.message_html = renderTemplate(settings.emailReminderTemplate, params);
                    }
                    if (settings.emailReminderSubject) {
                        dynamicParams.subject = renderTemplate(settings.emailReminderSubject, params);
                    }

                    try {
                        await dispatchAndVerifyEmailJS(MAIN_SERVICE_ID, TEMPLATE_ID_RAPPEL, dynamicParams, MAIN_PUBLIC_KEY);
                        recipientsSent.push(animatorEmail);
                        console.log('EmailJS: Rappel automatique animateur confirmé (200 OK).');
                    } catch (error: any) {
                        errors.push(`Animateur (${animatorEmail}) : ${error.message}`);
                    }
                }
            }
        }

        if (errors.length > 0) {
            throw new Error(errors.join(' | '));
        }

        if (recipientsSent.length === 0) {
            return { sent: false, skipped: true, reason: "Aucun destinataire configuré avec une adresse e-mail valide." };
        }

        return { sent: true, status: 200, text: 'OK', recipient: recipientsSent.join(', ') };
    },

    sendBookingConfirmation: async (booking: Booking, settings: AppSettings): Promise<EmailSendResult> => {
        if (settings.emailTeacherEnabled === false) {
            console.log("EmailJS: Envoi de l'e-mail de confirmation (Enseignant) désactivé dans les paramètres.");
            return { sent: false, skipped: true, reason: "Confirmation enseignant désactivée dans les paramètres." };
        }
        
        if (!booking.email || booking.email.trim() === "") {
            return { sent: false, skipped: true, reason: "Aucune adresse e-mail renseignée pour l'enseignant." };
        }

        const targetEmail = booking.email.trim();
        const info = settings.establishmentInfo || { name: "Cité des Paysages", email: "", phone: "", address: "" };
        
        const params = {
            to_email: targetEmail,
            to_name: booking.teacherName,
            teacher_name: booking.teacherName,
            animation_title: booking.animationTitle,
            booking_date: formatLongDateOnlyFR(booking.date),
            booking_date_short: formatDateFR(booking.date),
            booking_date_clean: formatDateFR(booking.date).replace(/\//g, '.'),
            booking_time: `${booking.time}h00`,
            school_name: booking.schoolName,
            commune: booking.commune,
            student_count: booking.studentCount,
            adult_count: booking.adultCount,
            class_level: booking.classLevel || "",
            bus_info: booking.noBusRequired ? "Non" : `Oui ${booking.busInfo ? `(${booking.busInfo})` : ""}`,
            teacher_phone: booking.phoneNumber,
            teacher_email: booking.email,
            establishment_name: info.name,
            logo_url: info.logoUrl || "",
            header_bg_color: settings.headerBgColor || "#0f172a",
            reply_to: 'mediatheque@grandlongwy.fr',
            from_name: info.name,
            from_email: 'mediatheque@grandlongwy.fr'
        };

        const dynamicParams: any = { ...params };
        if (settings.emailTeacherTemplate) {
            dynamicParams.message_html = renderTemplate(settings.emailTeacherTemplate, params);
        }
        if (settings.emailTeacherSubject) {
            dynamicParams.subject = renderTemplate(settings.emailTeacherSubject, params);
        }

        const result = await dispatchAndVerifyEmailJS(TEACHER_SERVICE_ID, TEMPLATE_ID_CONFIRMATION_TEACHER, dynamicParams, TEACHER_PUBLIC_KEY);
        console.log('EmailJS: Confirmation enseignant confirmée (200 OK).');
        return result;
    },

    sendAnimatorNotification: async (booking: Booking, animator: Animator, settings: AppSettings): Promise<EmailSendResult> => {
        if (settings.emailAnimatorEnabled === false) {
            console.log("EmailJS: Envoi de l'e-mail de notification (Animateur) désactivé dans les paramètres.");
            return { sent: false, skipped: true, reason: "Notification animateur désactivée dans les paramètres." };
        }
        
        if (!animator.email || animator.email.trim() === "") {
            return { sent: false, skipped: true, reason: "Aucune adresse e-mail renseignée pour l'animateur." };
        }

        const targetEmail = animator.email.trim();
        const busInfoLabel = booking.noBusRequired 
            ? "Non" 
            : `Oui ${booking.busInfo ? `(${booking.busInfo})` : ""}`;
            
        const info = settings.establishmentInfo || { name: "Cité des Paysages", email: "", phone: "", address: "" };

        const params = {
            to_email: targetEmail,
            to_name: animator.name,
            animator_name: animator.name,
            animation_title: booking.animationTitle,
            teacher_name: booking.teacherName,
            class_level: booking.classLevel,
            school_name: booking.schoolName,
            commune: booking.commune,
            booking_date: formatLongDateOnlyFR(booking.date),
            booking_date_short: formatDateFR(booking.date),
            booking_date_clean: formatDateFR(booking.date).replace(/\//g, '.'),
            booking_time: `${booking.time}h00`,
            student_count: booking.studentCount,
            adult_count: booking.adultCount,
            bus_info: busInfoLabel,
            teacher_phone: booking.phoneNumber,
            teacher_email: booking.email,
            establishment_name: info.name,
            logo_url: info.logoUrl || "",
            header_bg_color: settings.headerBgColor || "#0f172a",
            reply_to: 'mediatheque@grandlongwy.fr',
            from_name: info.name,
            from_email: 'mediatheque@grandlongwy.fr'
        };

        const dynamicParams: any = { ...params };
        if (settings.emailAnimatorTemplate) {
            dynamicParams.message_html = renderTemplate(settings.emailAnimatorTemplate, params);
        }
        if (settings.emailAnimatorSubject) {
            dynamicParams.subject = renderTemplate(settings.emailAnimatorSubject, params);
        }

        const result = await dispatchAndVerifyEmailJS(MAIN_SERVICE_ID, TEMPLATE_ID_NOTIFICATION_ANIMATOR, dynamicParams, MAIN_PUBLIC_KEY);
        console.log('EmailJS: Notification animateur confirmée (200 OK).');
        return result;
    },

    sendAnimatorValidationNotification: async (booking: Booking, animator: Animator, settings: AppSettings): Promise<EmailSendResult> => {
        // Contrôle indépendant : actif par défaut, désactivable dans la gestion du statut
        if (settings.emailAnimatorOnValidationEnabled === false) {
            console.log("EmailJS: Envoi de l'e-mail de notification (Animateur sur validation) désactivé dans les paramètres.");
            return { sent: false, skipped: true, reason: "L'envoi automatique à l'animateur lors de la validation est désactivé dans les paramètres." };
        }
        
        if (!animator.email || animator.email.trim() === "") {
            return { sent: false, skipped: true, reason: `Aucune adresse e-mail configurée pour ${animator.name}.` };
        }

        const targetEmail = animator.email.trim();
        const busInfoLabel = booking.noBusRequired 
            ? "Non" 
            : `Oui ${booking.busInfo ? `(${booking.busInfo})` : ""}`;
            
        const info = settings.establishmentInfo || { name: "Cité des Paysages", email: "", phone: "", address: "" };

        const params = {
            to_email: targetEmail,
            to_name: animator.name,
            animator_name: animator.name,
            animation_title: booking.animationTitle,
            teacher_name: booking.teacherName,
            class_level: booking.classLevel,
            school_name: booking.schoolName,
            commune: booking.commune,
            booking_date: formatLongDateOnlyFR(booking.date),
            booking_date_short: formatDateFR(booking.date),
            booking_date_clean: formatDateFR(booking.date).replace(/\//g, '.'),
            booking_time: `${booking.time}h00`,
            student_count: booking.studentCount,
            adult_count: booking.adultCount,
            bus_info: busInfoLabel,
            teacher_phone: booking.phoneNumber,
            teacher_email: booking.email,
            establishment_name: info.name,
            logo_url: info.logoUrl || "",
            header_bg_color: settings.headerBgColor || "#0f172a",
            reply_to: 'mediatheque@grandlongwy.fr',
            from_name: info.name,
            from_email: 'mediatheque@grandlongwy.fr'
        };

        const dynamicParams: any = { ...params };
        if (settings.emailAnimatorTemplate) {
            dynamicParams.message_html = renderTemplate(settings.emailAnimatorTemplate, params);
        }
        if (settings.emailAnimatorSubject) {
            dynamicParams.subject = renderTemplate(settings.emailAnimatorSubject, params);
        }

        const result = await dispatchAndVerifyEmailJS(MAIN_SERVICE_ID, TEMPLATE_ID_NOTIFICATION_ANIMATOR, dynamicParams, MAIN_PUBLIC_KEY);
        console.log('EmailJS: Notification animateur (sur validation) confirmée (200 OK).');
        return result;
    },

    sendBookingList: async (recipientEmail: string, bookings: Booking[], settings: AppSettings): Promise<EmailSendResult> => {
        if (!recipientEmail || !recipientEmail.trim()) {
            throw new Error("Veuillez renseigner une adresse e-mail destinataire.");
        }

        if (settings.emailListEnabled === false) {
            console.log("EmailJS: Envoi de l'e-mail récapitulatif (Liste de réservations) désactivé dans les paramètres.");
            return { sent: false, skipped: true, reason: "L'envoi d'e-mail pour la liste est désactivé dans les paramètres." };
        }

        const info = settings.establishmentInfo || { name: "Médiathèque du Grand Longwy", logoUrl: "" };
        
        // Generate table rows with 5 columns as expected by the template
        const tableRows = bookings.map(b => {
            const schoolLabel = `${escapeHtml(b.schoolName || '')}${b.commune ? ` (${escapeHtml(b.commune)})` : ''}`;
            const rawBusInfo = b.busInfo ? b.busInfo.trim() : '';
            let busBlock = '';
            if (b.noBusRequired) {
                busBlock = `<div style="margin-top: 5px; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; font-size: 11px; line-height: 1.35; color: #94a3b8; font-style: italic;">Pas de bus demandé</div>`;
            } else if (rawBusInfo) {
                const formattedBus = escapeHtml(rawBusInfo).replace(/\r?\n/g, '<br/>');
                busBlock = `<div style="margin-top: 5px; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; font-size: 11px; line-height: 1.35; color: #475569; font-style: italic;"><span style="font-weight: bold; font-style: normal; color: #0369a1;">Bus :</span> ${formattedBus}</div>`;
            }

            return `
            <tr>
                <td valign="top" style="padding: 12px; font-size: 14px; color: #1e293b; border-right: 1px solid #edf2f7; border-bottom: 1px solid #edf2f7; vertical-align: top;">
                    <div style="font-weight: bold; color: #0f172a;">${escapeHtml(b.animationTitle || '')}</div>
                    <div style="font-weight: bold; color: #2563eb; font-size: 12px; margin-top: 2px;">${formatLongDateFR(b.date, String(b.time))}</div>
                </td>
                <td valign="top" style="padding: 12px; font-size: 14px; color: #1e293b; border-right: 1px solid #edf2f7; border-bottom: 1px solid #edf2f7; vertical-align: top;">${escapeHtml(b.teacherName || '')}</td>
                <td valign="top" style="padding: 12px; font-size: 14px; color: #1e293b; border-right: 1px solid #edf2f7; border-bottom: 1px solid #edf2f7; vertical-align: top;">
                    <div style="font-weight: 600; color: #0f172a; line-height: 1.35;">${schoolLabel}</div>
                    ${busBlock}
                </td>
                <td valign="top" style="padding: 12px; font-size: 14px; color: #1e293b; border-right: 1px solid #edf2f7; border-bottom: 1px solid #edf2f7; vertical-align: top;">${escapeHtml(b.classLevel || '')}</td>
                <td valign="top" style="padding: 12px; font-size: 14px; color: #1e293b; line-height: 1.4; border-bottom: 1px solid #edf2f7; vertical-align: top;">
                    <div>${b.studentCount} élèves</div>
                    <div style="color: #64748b; font-size: 12px;">${b.adultCount} adultes</div>
                </td>
            </tr>
        `;
        }).join('');

        const params: any = {
            to_email: recipientEmail.trim(),
            bookings_count: bookings.length,
            bookings_rows: tableRows, 
            establishment_name: info.name,
            logo_url: info.logoUrl || "",
            header_bg_color: settings.headerBgColor || "#059669",
            reply_to: 'mediatheque@grandlongwy.fr',
            from_name: info.name,
            from_email: 'mediatheque@grandlongwy.fr'
        };

        const dynamicParams: any = { ...params };
        
        if (settings.emailListTemplate) {
            dynamicParams.message_html = renderTemplate(settings.emailListTemplate, params);
        }
        
        if (settings.emailListSubject) {
            dynamicParams.subject = renderTemplate(settings.emailListSubject, params);
        }

        const result = await dispatchAndVerifyEmailJS(TEACHER_SERVICE_ID, TEMPLATE_ID_BOOKING_LIST, dynamicParams, TEACHER_PUBLIC_KEY);
        console.log('EmailJS: Liste des réservations confirmée (200 OK).');
        return result;
    }
};

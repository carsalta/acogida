// src/App.jsx
import React, { useMemo, useState, useEffect } from 'react';
import Stepper from './components/Stepper';
import VideoGate from './components/VideoGate';
import Quiz from './components/Quiz';
import Verify from './pages/Verify';
import WalletButtons from './components/WalletButtons';
import { getContent } from './i18n';
import { buildCertificate } from './lib/certificates';
import { validateIdDocument } from './lib/validateId';
import { v4 as uuidv4 } from 'uuid';
import { useConfig } from './hooks/useConfig';
import Admin from './admin/Admin';
import { ensureAdmin } from './lib/admin';
import { getEnabledLangs, LANG_LABEL } from './lib/langs';
import { checkRemote, upsertRemote } from './lib/registry.remote';

const CERT_LOGO_URL = import.meta.env.BASE_URL + 'brand/logo-global.png';

const stepsES = ['Datos', 'Vídeo', 'Test', 'Certificado'];
const stepsEN = ['Details', 'Video', 'Test', 'Certificate'];
const stepsFR = ['Données', 'Vidéo', 'Test', 'Certificat'];
const stepsDE = ['Daten', 'Video', 'Test', 'Zertifikat'];
const stepsPT = ['Dados', 'Vídeo', 'Teste', 'Certificado'];

const fallbackVideos = {
    visita: { es: 'videos/es/visita.mp4', en: 'videos/en/visita.mp4', fr: 'videos/fr/visita.mp4', de: 'videos/de/visita.mp4', pt: 'videos/pt/visita.mp4', minutes: 6 },
    contrata: { es: 'videos/es/contrata.mp4', en: 'videos/en/contrata.mp4', fr: 'videos/fr/contrata.mp4', de: 'videos/de/contrata.mp4', pt: 'videos/pt/contrata.mp4', minutes: 15 }
};

function tracks(type, lang, langs) {
    if (!type) return [];
    return (langs ?? []).map((l) => ({
        src: `${import.meta.env.BASE_URL}subtitles/${type}.${l}.vtt`,
        srclang: l,
        label: LANG_LABEL[l],
        default: lang === l
    }));
}

function abs(p) {
    if (!p) return '';
    if (p.startsWith('http') || p.startsWith('data:')) return p;
    return p.startsWith('/') ? import.meta.env.BASE_URL + p.replace(/^\/+/, '') : import.meta.env.BASE_URL + p;
}

// Pequeño helper para saber si una URL apunta a MP4
function isMp4(u) {
    return typeof u === 'string' && /\.mp4($|\?)/i.test(u);
}

// Detección simple de móvil (para adaptar la previsualización del PDF)
function isMobile() {
    if (typeof navigator === 'undefined') return false;
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 768;
}

// Estilos de estado de los controles
const ERR_STYLE = { border: '1px solid #ef4444', boxShadow: '0 0 0 2px rgba(239,68,68,0.25)', borderRadius: 6 };
const ERR_TEXT = { color: '#dc2626', fontSize: 13, marginTop: 4 };
const OK_STYLE = { border: '1px solid #22c55e', boxShadow: '0 0 0 2px rgba(34,197,94,0.20)', borderRadius: 6, background: '#f0fdf4' };

// Spinner CSS inline reutilizable
function Spinner({ size = 16, color = '#ffffff' }) {
    return (
        <span
            aria-hidden="true"
            style={{
                display: 'inline-block',
                width: size,
                height: size,
                border: `2px solid ${color}`,
                borderTopColor: 'transparent',
                borderRadius: '50%',
                animation: 'acg-spin 0.7s linear infinite',
                verticalAlign: 'middle'
            }}
        />
    );
}

export default function App() {
    const { cfg } = useConfig();
    const [lang, setLang] = useState('es');
    const [route, setRoute] = useState('home');
    const [type, setType] = useState(null);
    const [participant, setParticipant] = useState(() => JSON.parse(localStorage.getItem('participant') ?? '{}'));
    const [site, setSite] = useState('');
    const [kiosk, setKiosk] = useState(false);
    const [generating, setGenerating] = useState(false);
    const enabledLangs = useMemo(() => getEnabledLangs(cfg), [cfg]);

    // Pasarelas
    const [policyOk, setPolicyOk] = useState(false);
    const [privacyOk, setPrivacyOk] = useState(false);
    // Check extra (salud + tarjeta identificativa)
    const [ackExtra, setAckExtra] = useState(false);

    // Previsualización de la POLÍTICA (PDF embebido)
    const [showPolicy, setShowPolicy] = useState(false);
    // Control de lectura obligatoria de la política (mustScroll)
    const [policyRead, setPolicyRead] = useState(false);

    // Errores de validación del formulario (para resaltar en rojo)
    const [errors, setErrors] = useState({});
    const clearError = (key) => setErrors((prev) => (prev[key] ? { ...prev, [key]: false } : prev));

    // Estados de carga y error
    const [submitting, setSubmitting] = useState(false);   // comprobando registro en backend
    const [banner, setBanner] = useState(null);            // { type: 'error'|'info'|'warn', text }

    const [certificateBlob, setCertificateBlob] = useState(null);
    const [certificateId, setCertificateId] = useState(null);

    // Exención
    const [existingRecord, setExistingRecord] = useState(null);

    // Inyecta la animación del spinner una sola vez
    useEffect(() => {
        if (document.getElementById('acg-spin-style')) return;
        const s = document.createElement('style');
        s.id = 'acg-spin-style';
        s.textContent = '@keyframes acg-spin { to { transform: rotate(360deg); } }';
        document.head.appendChild(s);
    }, []);

    // Init por querystring
    useEffect(() => {
        const p = new URLSearchParams(location.search);
        if (p.get('lang')) setLang(p.get('lang'));
        if (p.get('id')) setRoute('verify');
        if (p.get('site')) setSite(p.get('site'));
        if (p.get('kiosk') === '1') {
            setKiosk(true);
            document.body.classList.add('kiosk');
            if (document.fullscreenEnabled) document.documentElement.requestFullscreen().catch(() => { });
        }
    }, []);

    useEffect(() => { if (cfg?.forceLang) setLang(cfg.forceLang); }, [cfg?.forceLang]);

    useEffect(() => {
        if (!site) {
            const first = Object.keys(cfg?.sites ?? {})[0] ?? '';
            setSite(first);
        }
    }, [cfg, site]);

    // Contenidos base por idioma
    const c = useMemo(() => getContent(lang), [lang]);

    // Parche UI ES: "Contrata" → "Colaborador"
    const cc = useMemo(() => {
        if (lang !== 'es' || !c) return c;
        try {
            return {
                ...c,
                contractorBadge: 'Colaboradores',
                contractorTitle: 'Soy COLABORADOR (15 min)',
                contractorBtn: 'Empezar como COLABORADOR',
                videoTitle: { ...(c.videoTitle ?? {}), contrata: 'Vídeo para Colaboradores' }
            };
        } catch {
            return c;
        }
    }, [c, lang]);

    // Textos del check según idioma global
    const tAck = lang === 'es'
        ? {
            title: 'Declaraciones obligatorias',
            lines: [
                'Declaro que, en caso de ser portador de alguna enfermedad infecciosa o de transmisión alimentaria, lo comunicaré a la fábrica antes de mi llegada.',
                'Cuando se me proporcione la tarjeta identificativa en control de accesos de la fábrica, me comprometo a llevarla durante toda la jornada en un lugar visible para todo el personal de Danone.'
            ],
            mustAck: 'Debes aceptar las declaraciones para continuar.'
        }
        : {
            title: 'Mandatory declarations',
            lines: [
                'I declare that, if I am a carrier of any infectious or foodborne disease, I will inform the factory before my arrival.',
                'When I am provided with the identification badge at the factory access control, I commit to wear it throughout the day in a place visible to all Danone personnel.'
            ],
            mustAck: 'You must accept the declarations to continue.'
        };

    const steps =
        lang === 'es' ? stepsES :
            lang === 'en' ? stepsEN :
                lang === 'fr' ? stepsFR :
                    lang === 'de' ? stepsDE : stepsPT;

    const current =
        route === 'home' ? 0 :
            route === 'form' ? 0 :
                route === 'video' ? 1 :
                    route === 'quiz' ? 2 : 3;

    const brand = useMemo(() => (site && cfg?.sites?.[site]?.brand ? cfg.sites[site].brand : cfg?.brand ?? null), [cfg, site]);
    useEffect(() => { if (brand?.primary) document.documentElement.style.setProperty('--brand', brand.primary); }, [brand?.primary]);

    const startType = (t) => {
        setType(t); setRoute('form'); setExistingRecord(null); setAckExtra(false);
        setErrors({}); setShowPolicy(false); setPolicyRead(false); setBanner(null);
    };

    async function downloadExistingCertificate(record) {
        const id = record?.certId ?? uuidv4().replace(/-/g, '');
        const issue = record?.issueISO ? new Date(record.issueISO) : new Date();
        const expiry = record?.expiryISO ? new Date(record.expiryISO) : (() => { const d = new Date(issue); d.setMonth(d.getMonth() + 12); return d; })();
        const verifyUrl = `${location.origin}${location.pathname}?id=${id}`;

        const blob = await buildCertificate({
            lang,
            name: participant?.name ?? record?.name ?? '',
            idDoc: participant?.idDoc ?? record?.dni ?? '',
            company: participant?.company ?? record?.company ?? '',
            type: type ?? record?.type ?? '',
            certId: id,
            issueDate: issue.toLocaleDateString(lang),
            expiryDate: expiry.toLocaleDateString(lang),
            verifyUrl,
            logoUrl: CERT_LOGO_URL
        });

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `certificado-${id}.pdf`;
        a.click();
        URL.revokeObjectURL(url);

        setCertificateBlob(blob); setCertificateId(id); setRoute("done");
        try { localStorage.removeItem('participant'); } catch { }
    }

    const onFormSubmit = async (e) => {
        e.preventDefault();
        if (submitting) return;
        const f = new FormData(e.target);
        const data = {
            name: f.get('name')?.trim(),
            idDoc: f.get('idDoc')?.trim(),
            company: f.get('company')?.trim(),
            email: f.get('email')?.trim()
        };

        const siteCfg = site ? cfg.sites?.[site] : null;
        const policyCfg = siteCfg?.policy ?? cfg?.policy;
        // url puede ser string o { es, en, ... }
        const policyUrl =
            typeof policyCfg?.url === 'string'
                ? policyCfg.url
                : (policyCfg?.url?.[lang] ?? policyCfg?.url?.['es'] ?? '');
        const sitePrivacyCfg = siteCfg?.privacy ?? cfg?.privacy;
        const privacyRequired = (sitePrivacyCfg?.mustAcknowledge ?? true);
        const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email ?? '');

        // Validación general del documento (DNI/NIE/pasaporte internacional)
        const idCheck = validateIdDocument(data.idDoc, lang);

        // === Recogemos TODOS los errores para resaltarlos en rojo ===
        const newErrors = {};
        if (!data.name) newErrors.name = true;
        if (!data.idDoc) newErrors.idDoc = true;
        else if (!idCheck.valid) newErrors.idDoc = idCheck.message; // inválido -> rojo con motivo
        if (!data.company) newErrors.company = true;
        if (!data.email) newErrors.email = 'empty';
        else if (!emailOk) newErrors.email = 'format';
        if (privacyRequired && !privacyOk) newErrors.privacyOk = true;
        if (!ackExtra) newErrors.ackExtra = true;
        if (policyUrl && !policyOk) newErrors.policyOk = true;

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            setTimeout(() => {
                const el = document.querySelector('[data-error="true"]');
                if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 0);
            return;
        }

        setErrors({});
        setBanner(null);

        // Normaliza el documento antes de guardar (mayúsculas, sin espacios/guiones)
        data.idDoc = String(data.idDoc || '').trim().toUpperCase().replace(/[\s-]/g, '');
        // Si el documento parece un DNI/NIE con letra dudosa, avisamos (sin bloquear)
        if (idCheck.level === 'warn' && idCheck.message) {
            setBanner({ type: 'warn', text: idCheck.message });
        }

        setParticipant(data);
        localStorage.setItem('participant', JSON.stringify(data));

        // Exención — Visitas: 1 año. Contratas: lo que diga config (o 12 por defecto)
        const validityMonths = (type === 'visita') ? 12 : (cfg?.registry?.months ?? 12);
        const apiBase = cfg?.registry?.apiBase;
        const apiKey = cfg?.registry?.apiKey;

        setSubmitting(true);
        try {
            if (apiBase) {
                const r = await checkRemote({ apiBase, months: validityMonths, dni: data.idDoc, email: data.email, apiKey });
                if (r?.found && r?.isValid) {
                    setExistingRecord(r.record);
                    setSubmitting(false);
                    return;
                }
            }
            setSubmitting(false);
            setRoute('video');
        } catch (err) {
            console.warn('Remote check failed, continue locally', err);
            setSubmitting(false);
            setBanner({
                type: 'warn',
                text: lang === 'es'
                    ? 'No se ha podido comprobar si ya tienes un certificado (problema de conexión). Puedes continuar con la formación igualmente.'
                    : 'We could not check if you already have a certificate (connection issue). You can continue with the training anyway.'
            });
            setRoute('video');
        }
    };

    const onVideoFinished = () => setRoute('quiz');

    const onQuizPassed = async () => {
        if (generating) return;
        setGenerating(true);
        setBanner(null);
        try {
            const id = uuidv4().replace(/-/g, '');
            const issue = new Date();
            const validityMonths = (type === 'visita') ? 12 : (cfg?.registry?.months ?? 12);
            const expiry = new Date(issue); expiry.setMonth(expiry.getMonth() + validityMonths);
            const verifyUrl = `${location.origin}${location.pathname}?id=${id}`;

            const certs = JSON.parse(localStorage.getItem('certs') ?? '[]');
            certs.push({ id, expiry: expiry.toISOString() });
            localStorage.setItem('certs', JSON.stringify(certs));

            const blob = await buildCertificate({
                lang,
                name: participant.name,
                idDoc: participant.idDoc,
                company: participant.company,
                type,
                certId: id,
                issueDate: issue.toLocaleDateString(lang),
                expiryDate: expiry.toLocaleDateString(lang),
                verifyUrl,
                logoUrl: CERT_LOGO_URL
            });

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = `certificado-${id}.pdf`; a.click();
            URL.revokeObjectURL(url);

            // Registro remoto (Google Apps Script)
            try {
                if (cfg?.registry?.apiBase) {
                    upsertRemote({
                        apiBase: cfg.registry.apiBase,
                        payload: {
                            apiKey: cfg?.registry?.apiKey ?? '',
                            dni: participant.idDoc,
                            email: participant.email,
                            name: participant.name,
                            company: participant.company,
                            site,
                            type,
                            certId: id,
                            issueDate: issue.toISOString(),
                            expiryDate: expiry.toISOString(),
                            healthBadgeAck: true
                        }
                    }).catch((e) => {
                        console.error('upsertRemote error', e);
                        setBanner({
                            type: 'warn',
                            text: lang === 'es'
                                ? 'El certificado se ha generado y descargado, pero no se pudo registrar en el servidor. Guarda tu PDF.'
                                : 'The certificate was generated and downloaded, but could not be saved on the server. Please keep your PDF.'
                        });
                    });
                }
            } catch (err) { console.error(err); }

            setCertificateBlob(blob); setCertificateId(id); setRoute("done");
            try { localStorage.removeItem('participant'); } catch { }
        } catch (err) {
            console.error('Error generando el certificado', err);
            setBanner({
                type: 'error',
                text: lang === 'es'
                    ? 'Ha ocurrido un error al generar el certificado. Inténtalo de nuevo.'
                    : 'An error occurred while generating the certificate. Please try again.'
            });
        } finally { setGenerating(false); }
    };

    if (!cfg) return (
        <div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Spinner size={18} color="#0ea5e9" />
            <span>Cargando configuración…</span>
        </div>
    );

    const siteCfg = site ? cfg.sites?.[site] : null;
    const srcCfg = type ? (siteCfg?.videos?.[type]?.[lang] ?? cfg?.videos?.[type]?.[lang]) : '';
    const srcFbk = type ? fallbackVideos?.[type]?.[lang] : '';

    const videoUrl = srcCfg ?? srcFbk ?? '';
    const mobileVideoUrl = type
        ? (isMp4(srcCfg) ? srcCfg : (srcFbk || ''))
        : '';

    const subTracks = tracks(type, lang, enabledLangs);
    const brandLogo = brand?.logo ? (brand.logo.startsWith('http') ? brand.logo : abs(brand.logo)) : null;

    // Política
    const policyCfg = siteCfg?.policy ?? cfg?.policy;
    const policyTitle = policyCfg?.title?.[lang] ?? policyCfg?.title?.['es'] ?? cc?.policy?.header ?? 'Política';
    const policyUrlRaw =
        typeof policyCfg?.url === 'string'
            ? policyCfg.url
            : (policyCfg?.url?.[lang] ?? policyCfg?.url?.['es'] ?? '');
    const policyUrlAbs = policyUrlRaw ? abs(policyUrlRaw) : '';
    const policyMustRead = !!(policyCfg?.mustScroll);

    const handlePolicyScroll = (e) => {
        const el = e.currentTarget;
        if (!el) return;
        const reachedEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 24;
        if (reachedEnd && !policyRead) setPolicyRead(true);
    };

    // GDPR
    const sitePrivacyCfg = siteCfg?.privacy ?? cfg?.privacy;
    const privacyUrlRaw =
        typeof sitePrivacyCfg?.url === 'string'
            ? sitePrivacyCfg.url
            : (sitePrivacyCfg?.url?.[lang] ?? sitePrivacyCfg?.url?.['es'] ?? '');
    const privacyUrlAbs = privacyUrlRaw ? abs(privacyUrlRaw) : '';

    // Banner reutilizable
    const Banner = () => {
        if (!banner) return null;
        const palette = banner.type === 'error'
            ? { bg: '#fee2e2', border: '#fecaca', fg: '#991b1b' }
            : banner.type === 'warn'
                ? { bg: '#fffbeb', border: '#fde68a', fg: '#92400e' }
                : { bg: '#eff6ff', border: '#bfdbfe', fg: '#1e40af' };
        return (
            <div role="status" style={{
                display: 'flex', alignItems: 'center', gap: 8,
                background: palette.bg, border: `1px solid ${palette.border}`,
                color: palette.fg, padding: '10px 12px', borderRadius: 8, fontSize: 14
            }}>
                <span>{banner.type === 'error' ? '⛔' : banner.type === 'warn' ? '⚠️' : 'ℹ️'}</span>
                <span style={{ flex: 1 }}>{banner.text}</span>
                <button
                    type="button"
                    onClick={() => setBanner(null)}
                    style={{ background: 'transparent', border: 'none', color: palette.fg, cursor: 'pointer', fontSize: 16, lineHeight: 1 }}
                    aria-label={lang === 'es' ? 'Cerrar aviso' : 'Dismiss'}
                >×</button>
            </div>
        );
    };

    if (route === 'verify') {
        return (
            <div className="app-shell">
                <header className="app-header" style={{ marginBottom: 16 }}>
                    {brandLogo && <img src={brandLogo} alt={brand?.name ?? 'Logo'} style={{ height: 32, width: 'auto', borderRadius: 4, objectFit: 'contain' }} />}
                    <h1>{brand?.name ?? cc.title ?? 'Inducción'}</h1>
                    <LangPicker lang={lang} setLang={setLang} langs={enabledLangs} />
                    <AdminBtn onClick={async () => { const ok = await ensureAdmin(); if (ok) setRoute('admin'); }} />
                </header>
                <Verify c={cc} />
            </div>
        );
    }

    if (route === 'admin') {
        return (
            <div style={{ minHeight: '100vh', background: '#f1f5f9' }}>
                <Admin />
            </div>
        );
    }

    return (
        <div className="app-shell">
            <header className="app-header">
                {brandLogo && <img src={brandLogo} alt={brand?.name ?? 'Logo'} style={{ height: 32, width: 'auto', borderRadius: 4, objectFit: 'contain' }} />}
                <h1>{brand?.name ?? cc.title ?? 'Inducción'}</h1>
                <LangPicker lang={lang} setLang={setLang} langs={enabledLangs} />
                <SitePicker cfg={cfg} site={site} setSite={setSite} />
                <AdminBtn onClick={async () => { const ok = await ensureAdmin(); if (ok) setRoute('admin'); }} />
                {kiosk && document.fullscreenElement && (
                    <button className="btn btn-outline" style={{ marginLeft: 'auto' }} onClick={() => { document.exitFullscreen?.(); location.replace(location.pathname); }}>
                        Salir kiosco
                    </button>
                )}
            </header>

            <div style={{ marginTop: 16 }}>
                <Stepper steps={steps} current={current} />
            </div>

            {route === 'home' && (
                <div className="home-grid">
                    <section className="card">
                        <span className="badge">{cc.visitBadge}</span>
                        <h3 style={{ fontSize: 20, fontWeight: 600, marginTop: 8 }}>{cc.visitTitle}</h3>
                        <p style={{ color: '#475569' }}>{cc.visitDesc}</p>
                        <button className="btn" style={{ marginTop: 12 }} onClick={() => startType('visita')}>{cc.visitBtn}</button>
                    </section>
                    <section className="card">
                        <span className="badge">{cc.contractorBadge}</span>
                        <h3 style={{ fontSize: 20, fontWeight: 600, marginTop: 8 }}>{cc.contractorTitle}</h3>
                        <p style={{ color: '#475569' }}>{cc.contractorDesc}</p>
                        <button className="btn" style={{ marginTop: 12 }} onClick={() => startType('contrata')}>{cc.contractorBtn}</button>
                    </section>
                </div>
            )}

            {route === 'form' && (
                <div style={{ marginTop: 24, display: 'grid', gap: 16 }}>
                    <Banner />

                    {/* Exención si hay registro válido */}
                    {existingRecord && (
                        <section className="card" style={{ border: '1px solid #22c55e55', background: '#ecfdf5' }}>
                            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#166534', marginBottom: 8 }}>
                                {lang === 'es' ? 'Registro válido encontrado' : 'Valid record found'}
                            </h3>
                            <p style={{ color: '#065f46', marginBottom: 8 }}>
                                {lang === 'es'
                                    ? 'Hemos encontrado un registro vigente. Puedes descargar el certificado directamente o continuar igualmente.'
                                    : 'We found a valid record. You can download the certificate directly or continue anyway.'}
                            </p>
                            <div style={{ display: 'grid', gap: 6, fontSize: 14, color: '#047857' }}>
                                <span><strong>DNI:</strong> {existingRecord.dni ?? '—'}</span>
                                <span><strong>Email:</strong> {existingRecord.email ?? '—'}</span>
                                <span><strong>Nombre:</strong> {existingRecord.name ?? '—'}</span>
                                <span><strong>Empresa:</strong> {existingRecord.company ?? '—'}</span>
                                <span><strong>Emitido:</strong> {existingRecord.issueISO ? new Date(existingRecord.issueISO).toLocaleDateString(lang) : '—'}</span>
                                <span><strong>Caducidad:</strong> {existingRecord.expiryISO ? new Date(existingRecord.expiryISO).toLocaleDateString(lang) : '—'}</span>
                            </div>
                            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                                <button className="btn" onClick={() => downloadExistingCertificate(existingRecord)}>
                                    {lang === 'es' ? 'Descargar certificado' : 'Download certificate'}
                                </button>
                                <button className="btn btn-outline" onClick={() => { setExistingRecord(null); setRoute('video'); }}>
                                    {lang === 'es' ? 'Continuar igualmente' : 'Continue anyway'}
                                </button>
                                <button className="btn btn-outline" onClick={() => { setExistingRecord(null); }}>
                                    {lang === 'es' ? 'Cambiar datos' : 'Change data'}
                                </button>
                            </div>
                        </section>
                    )}

                    <form className="card" style={{ display: 'grid', gap: 12 }} onSubmit={onFormSubmit} noValidate>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#64748b' }}>
                            <button type="button" className="btn btn-outline" onClick={() => { setRoute('home'); setType(null); }}>
                                ← {lang === 'es' ? 'Volver' : 'Back'}
                            </button>
                            <span />
                            <span>{cc.startVideo}</span>
                        </div>

                        <Field label={cc.fields.name}>
                            <input
                                name="name"
                                defaultValue={participant?.name ?? ''}
                                className="border rounded"
                                data-error={errors.name ? 'true' : undefined}
                                style={{ padding: '8px 12px', width: '100%', ...(errors.name ? ERR_STYLE : {}) }}
                                onChange={() => clearError('name')}
                            />
                            {errors.name && <div style={ERR_TEXT}>{lang === 'es' ? 'Este campo es obligatorio.' : 'This field is required.'}</div>}
                        </Field>
                        <Field label={cc.fields.id}>
                            <input
                                name="idDoc"
                                defaultValue={participant?.idDoc ?? ''}
                                className="border rounded"
                                autoCapitalize="characters"
                                data-error={errors.idDoc ? 'true' : undefined}
                                style={{ padding: '8px 12px', width: '100%', ...(errors.idDoc ? ERR_STYLE : {}) }}
                                onChange={() => clearError('idDoc')}
                            />
                            {errors.idDoc && (
                                <div style={ERR_TEXT}>
                                    {typeof errors.idDoc === 'string'
                                        ? errors.idDoc
                                        : (lang === 'es' ? 'Este campo es obligatorio.' : 'This field is required.')}
                                </div>
                            )}
                        </Field>
                        <Field label={cc.fields.company}>
                            <input
                                name="company"
                                defaultValue={participant?.company ?? ''}
                                className="border rounded"
                                data-error={errors.company ? 'true' : undefined}
                                style={{ padding: '8px 12px', width: '100%', ...(errors.company ? ERR_STYLE : {}) }}
                                onChange={() => clearError('company')}
                            />
                            {errors.company && <div style={ERR_TEXT}>{lang === 'es' ? 'Este campo es obligatorio.' : 'This field is required.'}</div>}
                        </Field>
                        <Field label={cc.fields.email}>
                            <input
                                type="email"
                                name="email"
                                defaultValue={participant?.email ?? ''}
                                className="border rounded"
                                data-error={errors.email ? 'true' : undefined}
                                style={{ padding: '8px 12px', width: '100%', ...(errors.email ? ERR_STYLE : {}) }}
                                onChange={() => clearError('email')}
                            />
                            {errors.email && (
                                <div style={ERR_TEXT}>
                                    {errors.email === 'format'
                                        ? (lang === 'es' ? 'Introduce un email válido.' : 'Enter a valid email.')
                                        : (lang === 'es' ? 'Este campo es obligatorio.' : 'This field is required.')}
                                </div>
                            )}
                        </Field>

                        {/* GDPR (sin previsualización: solo botón que abre en pestaña) */}
                        <div style={{ display: 'grid', gap: 8 }}>
                            {privacyUrlAbs && (
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        className="btn btn-outline"
                                        onClick={() => window.open(privacyUrlAbs, '_blank', 'noopener,noreferrer')}
                                    >
                                        {cc.privacy?.openDoc ?? (lang === 'es' ? 'Abrir aviso' : 'Open notice')}
                                    </button>
                                    <span style={{ fontSize: 13, color: '#64748b' }}>
                                        {cc.privacy?.mustRead ?? (lang === 'es' ? 'Debes revisar el aviso completo.' : 'You must review the entire notice.')}
                                    </span>
                                </div>
                            )}
                            <label
                                data-error={errors.privacyOk ? 'true' : undefined}
                                style={{ display: 'flex', gap: 8, alignItems: 'center', padding: (errors.privacyOk || privacyOk) ? 6 : 0, ...(errors.privacyOk ? ERR_STYLE : (privacyOk ? OK_STYLE : {})) }}
                            >
                                <input
                                    type="checkbox"
                                    checked={privacyOk}
                                    onChange={(e) => { setPrivacyOk(e.target.checked); clearError('privacyOk'); }}
                                />
                                <span>
                                    {cc.privacy?.ackLabel ??
                                        (lang === 'es' ? 'He leído y acepto el Aviso de privacidad (RGPD).' : 'I have read and accept the Privacy Notice (GDPR).')}
                                </span>
                            </label>
                            {errors.privacyOk && <div style={ERR_TEXT}>{lang === 'es' ? 'Debes aceptar el Aviso de privacidad para continuar.' : 'You must accept the Privacy Notice to continue.'}</div>}
                        </div>

                        {/* Check extra */}
                        <div style={{ display: 'grid', gap: 4 }}>
                            <label
                                data-error={errors.ackExtra ? 'true' : undefined}
                                style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: (errors.ackExtra || ackExtra) ? 6 : 0, ...(errors.ackExtra ? ERR_STYLE : (ackExtra ? OK_STYLE : {})) }}
                            >
                                <input
                                    type="checkbox"
                                    checked={ackExtra}
                                    onChange={(e) => { setAckExtra(e.target.checked); clearError('ackExtra'); }}
                                />
                                <span style={{ lineHeight: 1.35 }}>
                                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{tAck.title}</div>
                                    <ul style={{ margin: 0, paddingLeft: '1.2em' }}>
                                        <li>{tAck.lines[0]}</li>
                                        <li>{tAck.lines[1]}</li>
                                    </ul>
                                </span>
                            </label>
                            {errors.ackExtra && <div style={ERR_TEXT}>{tAck.mustAck}</div>}
                        </div>

                        {/* Política (CON previsualización del PDF embebido y lectura obligatoria) */}
                        {policyUrlAbs && (
                            <div style={{ display: 'grid', gap: 8 }}>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        className="btn btn-outline"
                                        onClick={() => setShowPolicy((v) => !v)}
                                    >
                                        {showPolicy
                                            ? (lang === 'es' ? 'Ocultar política' : 'Hide policy')
                                            : (lang === 'es' ? 'Abrir política' : 'Open policy')}
                                    </button>
                                    <label
                                        data-error={errors.policyOk ? 'true' : undefined}
                                        title={policyMustRead && !policyRead
                                            ? (lang === 'es' ? 'Lee la política completa para poder aceptarla.' : 'Read the full policy to accept it.')
                                            : undefined}
                                        style={{
                                            display: 'flex', gap: 8, alignItems: 'center',
                                            padding: (errors.policyOk || policyOk) ? 6 : 0,
                                            borderRadius: 6,
                                            opacity: (policyMustRead && !policyRead) ? 0.55 : 1,
                                            cursor: (policyMustRead && !policyRead) ? 'not-allowed' : 'pointer',
                                            ...(errors.policyOk ? ERR_STYLE : (policyOk ? OK_STYLE : {}))
                                        }}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={policyOk}
                                            disabled={policyMustRead && !policyRead}
                                            onChange={(e) => { setPolicyOk(e.target.checked); clearError('policyOk'); }}
                                        />
                                        <span>{policyTitle}</span>
                                        {policyOk && <span style={{ color: '#16a34a', fontWeight: 700 }}>✓</span>}
                                    </label>
                                </div>

                                {policyMustRead && !policyRead && (
                                    <div style={{ fontSize: 13, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: '6px 10px' }}>
                                        {lang === 'es'
                                            ? '📖 Debes abrir y leer la política hasta el final para poder aceptarla.'
                                            : '📖 You must open and read the policy to the end before you can accept it.'}
                                    </div>
                                )}
                                {policyMustRead && policyRead && !policyOk && (
                                    <div style={{ fontSize: 13, color: '#16a34a' }}>
                                        {lang === 'es'
                                            ? '✓ Documento leído. Ya puedes marcar la casilla de aceptación.'
                                            : '✓ Document read. You can now tick the acceptance box.'}
                                    </div>
                                )}
                                {errors.policyOk && <div style={ERR_TEXT}>{lang === 'es' ? 'Debes leer y aceptar la Política para continuar.' : 'You must read and accept the Policy to continue.'}</div>}

                                {showPolicy && (
                                    <div style={{ marginTop: 4 }}>
                                        {isMobile() ? (
                                            // MÓVIL: tarjeta "tocar para abrir" (usa el visor nativo del móvil)
                                            <a
                                                href={policyUrlAbs}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={() => setPolicyRead(true)}
                                                style={{
                                                    display: 'flex', alignItems: 'center', gap: 12,
                                                    textDecoration: 'none', color: '#0f172a',
                                                    border: '1px solid #e2e8f0', borderRadius: 12,
                                                    padding: '16px', background: '#f8fafc'
                                                }}
                                            >
                                                <span style={{ fontSize: 30 }}>📄</span>
                                                <span style={{ display: 'grid', gap: 2 }}>
                                                    <strong>{policyTitle}</strong>
                                                    <span style={{ fontSize: 13, color: '#2563eb' }}>
                                                        {lang === 'es' ? 'Toca para abrir el documento (PDF)' : 'Tap to open the document (PDF)'}
                                                    </span>
                                                </span>
                                            </a>
                                        ) : (
                                            // ESCRITORIO: iframe embebido con detección de scroll
                                            <div
                                                onScroll={handlePolicyScroll}
                                                style={{ height: '70vh', maxHeight: 640, overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}
                                            >
                                                <iframe
                                                    src={`${policyUrlAbs}#toolbar=1&view=FitH`}
                                                    title={policyTitle}
                                                    style={{ width: '100%', height: 1400, border: 'none', display: 'block' }}
                                                />
                                            </div>
                                        )}
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                                            <div style={{ fontSize: 12, color: '#64748b' }}>
                                                {lang === 'es' ? '¿No se ve el documento? ' : 'Cannot see the document? '}
                                                <a href={policyUrlAbs} target="_blank" rel="noopener noreferrer"
                                                    onClick={() => setPolicyRead(true)}>
                                                    {lang === 'es' ? 'Ábrelo en una pestaña nueva.' : 'Open it in a new tab.'}
                                                </a>
                                            </div>
                                            {policyMustRead && !policyRead && (
                                                <button
                                                    type="button"
                                                    className="btn btn-outline"
                                                    style={{ fontSize: 13 }}
                                                    onClick={() => setPolicyRead(true)}
                                                >
                                                    {lang === 'es' ? 'He leído la política' : 'I have read the policy'}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <button
                            className="btn"
                            type="submit"
                            disabled={submitting}
                            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: submitting ? 0.8 : 1 }}
                        >
                            {submitting && <Spinner />}
                            {submitting
                                ? (lang === 'es' ? 'Comprobando registro…' : 'Checking record…')
                                : cc.startVideo}
                        </button>
                    </form>
                </div>
            )}

            {route === 'video' && type && (
                <div className="card" style={{ marginTop: 24 }}>
                    <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{cc.videoTitle?.[type]}</h3>
                    <p style={{ color: '#475569', marginBottom: 12 }}>{cc.mustWatch}</p>
                    <VideoGate
                        src={videoUrl}
                        mobileSrc={mobileVideoUrl}
                        tracks={subTracks}
                        allowSeek={!!cfg.allowSeek}
                        allowSubtitles={!!cfg.allowSubtitles}
                        onDone={onVideoFinished}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
                        <button className="btn btn-outline" onClick={() => setRoute('form')}>← {lang === 'es' ? 'Atrás' : 'Back'}</button>
                        <span style={{ fontSize: 14, color: '#64748b' }}>
                            {(fallbackVideos?.[type]?.minutes ?? cfg?.videos?.[type]?.minutes ?? 0)} min
                        </span>
                    </div>
                </div>
            )}

            {route === 'quiz' && (
                <div className="card" style={{ marginTop: 24 }}>
                    <h3 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{cc.quizTitle}</h3>
                    <Quiz
                        items={cc.questions?.[type] ?? []}
                        checkLabel={cc.checkBtn}
                        wrongLabel={cc.wrong}
                        onPass={onQuizPassed}
                        onRetry={() => { setRoute('home'); setType(null); }}
                        retryLabel={cc.finishAndRetry ?? (lang === 'es' ? 'Finalizar y nuevo intento' : 'Finish & New attempt')}
                    />
                    {generating && (
                        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8, color: '#0ea5e9', fontSize: 14 }}>
                            <Spinner size={16} color="#0ea5e9" />
                            {lang === 'es' ? 'Generando certificado…' : 'Generating certificate…'}
                        </div>
                    )}
                </div>
            )}

            {route === 'done' && (
                <div className="card" style={{ marginTop: 24 }}>
                    <Banner />
                    <p style={{ fontSize: 18 }}>{cc.done}</p>
                    <p style={{ color: '#475569' }}>{cc.verifyHint}</p>

                    {certificateBlob && (
                        <div style={{ marginTop: 12 }}>
                            <WalletButtons
                                blob={certificateBlob}
                                fileName={`certificado-${certificateId}.pdf`}
                                lang={lang}
                                walletCfg={cfg?.wallet}
                            />
                        </div>
                    )}

                    <button className="btn" style={{ marginTop: 12 }} onClick={() => { setRoute('home'); setType(null); }}>
                        {cc.finish ?? (lang === 'es' ? 'Finalizar' : 'Finish')}
                    </button>
                </div>
            )}
        </div>
    );
}

function Field({ label, children }) {
    return (
        <label style={{ display: 'grid', gap: 4 }}>
            <span style={{ fontSize: 14, color: '#334155' }}>{label}</span>
            {children}
        </label>
    );
}

function LangPicker({ lang, setLang, langs }) {
    return (
        <select value={lang} onChange={(e) => setLang(e.target.value)} className="border rounded" style={{ padding: '4px 8px' }}>
            {langs.map((l) => (
                <option key={l} value={l}>{LANG_LABEL[l]}</option>
            ))}
        </select>
    );
}

function SitePicker({ cfg, site, setSite }) {
    const sites = Object.keys(cfg?.sites ?? {});
    if (!sites.length) return null;
    return (
        <select value={site} onChange={(e) => setSite(e.target.value)} className="border rounded" style={{ padding: '4px 8px' }}>
            {sites.map((s) => (
                <option key={s} value={s}>{s}</option>
            ))}
        </select>
    );
}

function AdminBtn({ onClick }) {
    return (
        <button className="btn" style={{ marginLeft: 'auto' }} onClick={onClick}>
            Admin
        </button>
    );
}

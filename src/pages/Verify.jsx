
import React, { useEffect, useMemo, useState } from 'react';
import { useConfig } from '../hooks/useConfig';
import { checkRemote } from '../lib/registry.remote';

function daysLeft(expiryISO) {
    if (!expiryISO) return null;
    const end = new Date(expiryISO).getTime();
    const now = Date.now();
    return Math.ceil((end - now) / (1000 * 60 * 60 * 24));
}

export default function Verify({ c }) {
    const { cfg } = useConfig();

    // Lee ?id=... de la URL
    const id = useMemo(() => {
        try {
            const p = new URLSearchParams(window.location.search);
            return (p.get('id') || '').trim();
        } catch {
            return '';
        }
    }, []);

    // phase: 'idle' | 'loading' | 'ok' | 'error'
    const [state, setState] = useState({ phase: 'idle', data: null, error: '' });

    useEffect(() => {
        // 1) AÃºn no hay config -> esperamos (no mostramos error)
        if (!cfg) return;

        const apiBase = cfg.registry?.apiBase || '';
        const apiKey = cfg.registry?.apiKey || '';

        // 2) Ya hay config y sigue sin apiBase -> ahora sÃ­, error
        if (!apiBase) {
            setState({ phase: 'error', data: null, error: 'Falta apiBase (configuraciÃ³n no inicializada)' });
            return;
        }

        // 3) Falta el parÃ¡metro id
        if (!id) {
            setState({ phase: 'error', data: null, error: 'Falta id en la URL (?id=...)' });
            return;
        }

        // 4) Consultamos sÃ³lo cuando cfg + id estÃ¡n listos
        let cancelled = false;
        setState({ phase: 'loading', data: null, error: '' });

        checkRemote({ apiBase, months: cfg?.registry?.months ?? 12, certId: id, apiKey })
            .then((res) => {
                if (cancelled) return;
                if (!res || res.error) {
                    setState({ phase: 'error', data: null, error: res?.error || 'Error desconocido en verificaciÃ³n' });
                    return;
                }
                if (!res.found) {
                    setState({ phase: 'error', data: null, error: 'No encontrado' });
                    return;
                }
                setState({ phase: 'ok', data: res, error: '' });
            })
            .catch((e) => {
                if (cancelled) return;
                setState({ phase: 'error', data: null, error: String(e?.message || e) });
            });

        return () => { cancelled = true; };
    }, [cfg, id]);

    // ====== Render ======

    // AÃºn cargando la config -> nada de errores
    if (!cfg) {
        return (
            <section className="card" style={{ background: '#eef2ff' }}>
                <p style={{ fontSize: 16, color: '#334155' }}>Cargando configuraciÃ³nâ€¦</p>
            </section>
        );
    }

    if (state.phase === 'error') {
        return (
            <section className="card" style={{ border: '1px solid #fecaca', background: '#fee2e2' }}>
                <p style={{ fontSize: 16, color: '#991b1b' }}>Error</p>
                <p style={{ color: '#7f1d1d' }}>{state.error}</p>
                <button
                    className="btn"
                    style={{ marginTop: 12 }}
                    onClick={() => window.location.replace(window.location.pathname)}
                >
                    Nuevo intento
                </button>
            </section>
        );
    }

    if (state.phase === 'loading' || state.phase === 'idle') {
        return (
            <section className="card" style={{ background: '#ecfeff', border: '1px solid #bae6fd' }}>
                <p style={{ fontSize: 16, color: '#0c4a6e' }}>Comprobandoâ€¦</p>
            </section>
        );
    }

    // OK
    const rec = state.data?.record ?? {};
    const dleft = daysLeft(rec.expiryISO);
    const validBadge = state.data?.isValid ? 'âœ“ Certificado vÃ¡lido' : 'âš  Certificado caducado';

    return (
        <section className="card" style={{ border: '1px solid #86efac', background: '#ecfdf5' }}>
            <p style={{ fontSize: 16, color: '#166534' }}>{validBadge}</p>
            <div style={{ display: 'grid', gap: 4, fontSize: 14, color: '#065f46' }}>
                <span><strong>DNI:</strong> {rec.dni || 'â€”'}</span>
                <span><strong>Email:</strong> {rec.email || 'â€”'}</span>
                <span><strong>Nombre:</strong> {rec.name || 'â€”'}</span>
                <span><strong>Empresa:</strong> {rec.company || 'â€”'}</span>
                <span><strong>Sitio:</strong> {rec.site || 'â€”'}</span>
                <span><strong>Tipo:</strong> {rec.type || 'â€”'}</span>
                <span><strong>Emitido:</strong> {rec.issueISO ? new Date(rec.issueISO).toLocaleDateString() : 'â€”'}</span>
                <span>
                    <strong>Caducidad:</strong> {rec.expiryISO ? new Date(rec.expiryISO).toLocaleDateString() : 'â€”'}
                    {typeof dleft === 'number' && <> Â· {dleft} dÃ­as restantes</>}
        </span>
                <span><strong>CertId:</strong> {rec.certId || id}</span>
            </div>

            <button
                className="btn"
                style={{ marginTop: 12 }}
                onClick={() => window.location.replace(window.location.pathname)}
            >
                Nuevo intento
            </button>
        </section>
    );
}



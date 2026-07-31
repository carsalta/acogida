// src/lib/registry.remote.js
/**
 * Cliente del Web App de Google Apps Script (GAS).
 *
 * Mejoras respecto a la versión anterior (misma API pública):
 *   - Timeout por intento (evita quedarse colgado con mala cobertura).
 *   - Reintentos automáticos con backoff exponencial (mala red en la entrada de fábrica).
 *   - upsert con cola de respaldo en localStorage si todos los intentos fallan
 *     (para no perder registros; se pueden reintentar más tarde con flushPendingUpserts).
 */

// ------- Configuración de reintentos -------
const DEFAULT_TIMEOUT_MS = 12000;   // 12 s por intento
const DEFAULT_RETRIES = 3;          // nº de reintentos (además del primer intento)
const BACKOFF_BASE_MS = 800;        // 0.8s, 1.6s, 3.2s...
const PENDING_KEY = 'acg_pending_upserts';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch con timeout usando AbortController */
async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(id);
    }
}

/**
 * Ejecuta una función async con reintentos y backoff exponencial.
 * onlyRetryNetwork=true -> reintenta solo errores de red/timeout/5xx, no 4xx.
 */
async function withRetries(fn, { retries = DEFAULT_RETRIES, base = BACKOFF_BASE_MS, label = 'request' } = {}) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            return await fn(attempt);
        } catch (err) {
            lastErr = err;
            // No reintentar si es un error "definitivo" (4xx marcado como noRetry)
            if (err && err.noRetry) throw err;
            if (attempt < retries) {
                const wait = base * Math.pow(2, attempt); // exponencial
                console.warn(`[${label}] intento ${attempt + 1} falló, reintentando en ${wait}ms`, err?.message || err);
                await sleep(wait);
            }
        }
    }
    throw lastErr;
}

/**
 * Consulta (GET) al Web App de Google Apps Script.
 * - Si se pasa certId -> busca por certId
 * - Si no -> dni/email normalizados en servidor
 * - months controla fallback si no hay expiryISO en el registro
 * - apiKey se envía en query (el servidor la exige si la tiene configurada)
 *
 * @param {object} p
 * @param {number} [p.timeoutMs] - timeout por intento (ms)
 * @param {number} [p.retries]   - nº de reintentos
 */
export async function checkRemote({ apiBase, months, dni, email, certId, apiKey, timeoutMs = DEFAULT_TIMEOUT_MS, retries = DEFAULT_RETRIES }) {
    if (!apiBase) throw new Error('checkRemote: missing apiBase');

    const buildUrl = () => {
        const url = new URL(apiBase);
        if (certId) url.searchParams.set('certId', certId);
        else {
            url.searchParams.set('dni', dni ?? '');
            url.searchParams.set('email', email ?? '');
        }
        url.searchParams.set('months', (months ?? 36).toString());
        if (apiKey) url.searchParams.set('apiKey', apiKey);
        return url.toString();
    };

    return withRetries(async () => {
        const res = await fetchWithTimeout(buildUrl(), {
            method: 'GET',     // simple request -> sin preflight
            cache: 'no-store'
        }, timeoutMs);

        if (!res.ok) {
            const text = await res.text().catch(() => '');
            const err = new Error(`checkRemote failed: ${res.status} ${text}`);
            // 4xx (salvo 429) -> error definitivo, no reintentar
            if (res.status >= 400 && res.status < 500 && res.status !== 429) err.noRetry = true;
            throw err;
        }
        return await res.json(); // { found, isValid, monthsElapsed, record }
    }, { retries, label: 'checkRemote' });
}

/**
 * Inserción/actualización (POST) en Google Apps Script.
 * - Body como text/plain con JSON para evitar preflight CORS
 * - apiKey en el cuerpo
 * - Reintentos automáticos; si todo falla, guarda en cola local (no perder el registro).
 *
 * @param {object} p
 * @param {boolean} [p.queueOnFailure=true] - si true, guarda en localStorage cuando fallan todos los intentos
 */
export async function upsertRemote({ apiBase, payload, timeoutMs = DEFAULT_TIMEOUT_MS, retries = DEFAULT_RETRIES, queueOnFailure = true }) {
    if (!apiBase) throw new Error('upsertRemote: missing apiBase');
    if (!payload) throw new Error('upsertRemote: missing payload');

    try {
        return await withRetries(async () => {
            const res = await fetchWithTimeout(apiBase, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' }, // evita OPTIONS
                body: JSON.stringify(payload),
                cache: 'no-store'
            }, timeoutMs);

            if (!res.ok) {
                const text = await res.text().catch(() => '');
                const err = new Error(`upsertRemote failed: ${res.status} ${text}`);
                if (res.status >= 400 && res.status < 500 && res.status !== 429) err.noRetry = true;
                throw err;
            }
            return await res.json(); // { ok, rowUpdated }
        }, { retries, label: 'upsertRemote' });
    } catch (err) {
        // Último recurso: guardar en cola local para no perder el registro
        if (queueOnFailure) {
            try {
                queuePendingUpsert({ apiBase, payload, ts: Date.now() });
                console.warn('upsertRemote: guardado en cola local tras fallos', err?.message || err);
            } catch (e) {
                console.error('No se pudo encolar el upsert fallido', e);
            }
        }
        throw err;
    }
}

/* =================== Cola de respaldo (localStorage) =================== */

function readQueue() {
    try {
        return JSON.parse(localStorage.getItem(PENDING_KEY) ?? '[]');
    } catch {
        return [];
    }
}

function writeQueue(arr) {
    try {
        localStorage.setItem(PENDING_KEY, JSON.stringify(arr ?? []));
    } catch (e) {
        console.error('No se pudo escribir la cola de upserts', e);
    }
}

/** Añade un upsert fallido a la cola local */
export function queuePendingUpsert(item) {
    const q = readQueue();
    q.push(item);
    writeQueue(q);
}

/** ¿Cuántos registros pendientes hay? */
export function pendingUpsertCount() {
    return readQueue().length;
}

/**
 * Reintenta enviar los upserts pendientes (llámalo al cargar la app o cuando vuelva la conexión).
 * Devuelve { sent, remaining }.
 */
export async function flushPendingUpserts({ timeoutMs = DEFAULT_TIMEOUT_MS, retries = 1 } = {}) {
    const q = readQueue();
    if (!q.length) return { sent: 0, remaining: 0 };

    const stillPending = [];
    let sent = 0;

    for (const item of q) {
        try {
            await upsertRemote({
                apiBase: item.apiBase,
                payload: item.payload,
                timeoutMs,
                retries,
                queueOnFailure: false // ya está en cola; no re-encolar aquí
            });
            sent++;
        } catch {
            stillPending.push(item); // sigue fallando -> lo mantenemos
        }
    }

    writeQueue(stillPending);
    return { sent, remaining: stillPending.length };
}

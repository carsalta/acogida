// src/lib/appUrl.js
/**
 * Resuelve la URL base "canónica" de la aplicación de verificación.
 *
 * Prioridad:
 *   1) VITE_APP_URL (definida en .env)  -> p.ej. https://danone.github.io/se-bs.induccion/
 *   2) location.origin + BASE_URL de Vite (fallback runtime)
 *
 * Así, migrar de GitHub personal a Danone (o a Azure) solo requiere
 * cambiar VITE_APP_URL, sin tocar el código ni invalidar certificados antiguos.
 */
export function resolveAppBase() {
    const envUrl = import.meta.env.VITE_APP_URL;
    if (envUrl && typeof envUrl === 'string' && envUrl.trim()) {
        return withTrailingSlash(envUrl.trim());
    }
    // Fallback: origen + base de Vite (p.ej. https://host/acogida/)
    try {
        const base = import.meta.env.BASE_URL || '/';
        return withTrailingSlash(new URL(base, window.location.origin).href);
    } catch {
        return withTrailingSlash(window.location.origin + (import.meta.env.BASE_URL || '/'));
    }
}

/**
 * Construye la URL de verificación completa para un certId dado.
 *   -> https://danone.github.io/se-bs.induccion/?id=CODIGO
 */
export function buildVerifyUrl(certId) {
    const base = resolveAppBase();
    const url = new URL(base);
    url.searchParams.set('id', String(certId ?? ''));
    return url.toString();
}

function withTrailingSlash(u) {
    return u.endsWith('/') ? u : u + '/';
}

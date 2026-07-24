// src/lib/wallet.js
//
// Utilidades para compartir el certificado PDF y (opcionalmente) añadirlo
// a la Wallet nativa de iOS / Android.
//
// ⚠️ IMPORTANTE:
//  - "Compartir / Guardar" (navigator.share) FUNCIONA HOY en móvil sin backend.
//  - Apple Wallet requiere un fichero .pkpass FIRMADO en tu servidor.
//  - Google Wallet requiere un "Save URL" con un JWT FIRMADO en tu servidor.
//    Hasta que montes esos endpoints, los botones de Wallet mostrarán un aviso.

export function getPlatform() {
    const ua = navigator.userAgent || '';
    // iPadOS moderno se identifica como Mac con pantalla táctil
    const isIpadOS = /Macintosh/.test(ua) && 'ontouchend' in document;
    if (/iPad|iPhone|iPod/.test(ua) || isIpadOS) return 'ios';
    if (/Android/i.test(ua)) return 'android';
    return 'desktop';
}

export function getWalletButtons(lang = 'es') {
    const platform = getPlatform();
    const labels = lang === 'es'
        ? {
            share: 'Compartir / Guardar',
            appleWallet: 'Añadir a Apple Wallet',
            googleWallet: 'Guardar en Google Wallet'
        }
        : {
            share: 'Share / Save',
            appleWallet: 'Add to Apple Wallet',
            googleWallet: 'Save to Google Wallet'
        };
    return {
        platform,
        showShareButton: platform !== 'desktop',
        showAppleWallet: platform === 'ios',
        showGoogleWallet: platform === 'android',
        labels
    };
}

// ✅ Funciona hoy: hoja nativa de compartir (iOS / Android).
// Permite guardar el PDF en Archivos/Fotos, enviarlo por WhatsApp/Mail, etc.
export async function sharePDF(blob, fileName = 'certificado.pdf') {
    try {
        const file = new File([blob], fileName, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: 'Certificado' });
            return true;
        }
        // Fallback: si no hay Web Share con ficheros, forzamos descarga
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        return true;
    } catch {
        // El usuario canceló el diálogo o no está soportado
        return false;
    }
}

// 🍎 Apple Wallet: necesita un .pkpass FIRMADO en servidor.
// walletCfg = { apiBase, apiKey } (endpoint /passkit que devuelve application/vnd.apple.pkpass)
export async function addToAppleWallet({ walletCfg, payload, lang = 'es' }) {
    const apiBase = walletCfg?.apiBase;
    if (!apiBase) {
        alert(lang === 'es'
            ? 'La integración con Apple Wallet aún no está configurada en el servidor.'
            : 'Apple Wallet integration is not configured on the server yet.');
        return false;
    }
    try {
        const url = apiBase.replace(/\/$/, '') + '/passkit';
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(walletCfg?.apiKey ? { 'X-API-KEY': walletCfg.apiKey } : {}) },
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error('passkit failed');
        const passBlob = await res.blob(); // application/vnd.apple.pkpass
        const url2 = URL.createObjectURL(passBlob);
        window.location.href = url2; // iOS abre Wallet automáticamente
        return true;
    } catch (e) {
        console.error('addToAppleWallet error', e);
        alert(lang === 'es' ? 'No se pudo generar el pase de Apple Wallet.' : 'Could not generate Apple Wallet pass.');
        return false;
    }
}

// 🤖 Google Wallet: necesita un "Save URL" con JWT FIRMADO en servidor.
// walletCfg = { apiBase, apiKey } (endpoint /googlepass que devuelve { saveUrl })
export async function addToGoogleWallet({ walletCfg, payload, lang = 'es' }) {
    const apiBase = walletCfg?.apiBase;
    if (!apiBase) {
        alert(lang === 'es'
            ? 'La integración con Google Wallet aún no está configurada en el servidor.'
            : 'Google Wallet integration is not configured on the server yet.');
        return false;
    }
    try {
        const url = apiBase.replace(/\/$/, '') + '/googlepass';
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(walletCfg?.apiKey ? { 'X-API-KEY': walletCfg.apiKey } : {}) },
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error('googlepass failed');
        const { saveUrl } = await res.json();
        window.open(saveUrl, '_blank', 'noopener'); // https://pay.google.com/gp/v/save/JWT
        return true;
    } catch (e) {
        console.error('addToGoogleWallet error', e);
        alert(lang === 'es' ? 'No se pudo generar el pase de Google Wallet.' : 'Could not generate Google Wallet pass.');
        return false;
    }
}

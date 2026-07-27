// src/lib/email.js

// Envía el correo con el certificado adjunto.
// Lanza un error si algo falla (para poder verlo y avisar al usuario).
export async function sendMail({ apiBase, apiKey, to, cc = [], subject, html, attachment }) {
    if (!apiBase) throw new Error('Falta apiBase (config.mail.apiBase)');
    if (!to) throw new Error('Falta el email destinatario');

    const url = apiBase.replace(/\/$/, '') + '/sendMail';

    const res = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { 'X-API-KEY': apiKey } : {})
        },
        body: JSON.stringify({ to, cc, subject, html, attachment })
    });

    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Error ${res.status} al enviar el correo: ${text}`);
    }

    return res.json().catch(() => ({ ok: true }));
}

// Convierte un Blob (PDF) a base64 por trozos (evita desbordar la pila con ficheros grandes)
export function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('No se pudo leer el PDF'));
        reader.onload = () => {
            const result = reader.result || '';
            // Quita el prefijo "data:application/pdf;base64,"
            const base64 = String(result).split(',')[1] || '';
            resolve(base64);
        };
        reader.readAsDataURL(blob);
    });
}
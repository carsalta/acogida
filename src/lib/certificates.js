// src/lib/certificates.js
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { logEvent } from './analytics';

/**
 * Certificado: una columna + logo proporcional arriba-derecha + estilo simple/moderno.
 *
 * - El QR contiene ÚNICAMENTE el certId (para lectores de terceros).
 * - Además se muestra un ENLACE CLICABLE con la URL de verificación,
 *   para que el propio usuario pueda consultar el estado de su certificado.
 */
export async function buildCertificate({
    lang,
    name,
    idDoc,
    company,
    type,
    certId,
    issueDate,
    expiryDate,
    verifyUrl,   // URL de verificación (se muestra como enlace clicable)
    logoUrl
}) {
    const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });

    // Página y espaciado
    const pageW = doc.internal.pageSize.getWidth();   // ~595 pt
    const pageH = doc.internal.pageSize.getHeight();  // ~842 pt
    const M = 40;                                     // margen exterior
    const LINE = 20;                                  // altura de línea

    // ===== 1) Logo arriba-derecha (PROPORCIONAL, sin deformar) =====
    const LOGO_MAX_W = 110; // pt (~39 mm)
    const LOGO_MAX_H = 50;  // pt (~18 mm)

    const yLine = M + 36; // misma coordenada que la línea bajo el título
    const GAP = 6;        // separación visual entre logo y línea

    if (logoUrl) {
        try {
            const dataUrl = await toDataUrl(logoUrl);
            const { wPt, hPt } = await scaledPtSize(dataUrl, LOGO_MAX_W, LOGO_MAX_H);
            const logoX = pageW - M - wPt;
            const logoY = yLine - GAP - hPt;
            doc.addImage(dataUrl, 'PNG', logoX, logoY, wPt, hPt);
        } catch (e) {
            console.warn('Logo no cargado en el certificado:', e);
        }
    }

    // ===== 2) Título simple y limpio =====
    const titleES =
        type === 'contrata'
            ? 'Certificado Video Acogida Empresas Externas'
            : 'Certificado Video Acogida Visitas';
    const titleEN =
        type === 'contrata'
            ? 'Induction Certificate for External Companies'
            : 'Induction Certificate for Visitors';
    const title = lang === 'es' ? titleES : titleEN;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(17, 24, 39); // slate-900
    doc.text(title, M, M + 30);

    // Regla fina bajo el título
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(0.6);
    doc.line(M, yLine, pageW - M, yLine);

    // ===== 3) Datos en UNA columna =====
    let y = M + 60; // base bajo el título

    const labelValue = (labelEs, labelEn, value) => {
        const label = (lang === 'es' ? labelEs : labelEn) + ': ';
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(51, 65, 85); // slate-700
        doc.text(label, M, y);
        const off = doc.getTextWidth(label);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(15, 23, 42); // slate-900
        doc.text(String(value ?? '—'), M + off, y);
        y += LINE;
    };

    labelValue('Nombre', 'Name', name);
    labelValue('Documento', 'ID', idDoc);
    labelValue('Empresa', 'Company', company);
    labelValue('Tipo', 'Type', type);
    labelValue('Emitido', 'Issued', issueDate);
    labelValue('Caducidad', 'Expiry', expiryDate);
    labelValue('ID', 'ID', certId);

    // ===== 4) QR (solo el certId, sin URL) =====
    const QR_SIZE = 150; // pt (~53 mm)
    const qrY = y + 12;

    const qr = await QRCode.toDataURL(String(certId ?? ''), {
        errorCorrectionLevel: 'M',
        margin: 1,
        scale: 4
    });

    doc.addImage(qr, 'PNG', M, qrY, QR_SIZE, QR_SIZE);

    // Columna derecha del QR: código + enlace clicable
    const rightX = M + QR_SIZE + 16;
    const rightMaxW = pageW - rightX - M;

    // Código de verificación (texto)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(51, 65, 85); // slate-700
    doc.text(
        lang === 'es' ? 'Código de verificación:' : 'Verification code:',
        rightX,
        qrY + 18
    );
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(71, 85, 105); // slate-600
    doc.text(
        doc.splitTextToSize(String(certId ?? ''), rightMaxW),
        rightX,
        qrY + 38
    );

    // ===== 5) Enlace clicable para consultar el estado del certificado =====
    if (verifyUrl) {
        // Etiqueta
        doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(51, 65, 85);
        doc.text(
            lang === 'es' ? 'Consultar estado del certificado:' : 'Check certificate status:',
            rightX,
            qrY + 72
        );

        // Enlace azul, subrayado y CLICABLE (se ajusta a varias líneas si es largo)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(37, 99, 235); // blue-600
        const urlLines = doc.splitTextToSize(String(verifyUrl), rightMaxW);
        let linkY = qrY + 88;
        const lineH = 12;
        urlLines.forEach((ln) => {
            // Texto con hipervínculo real
            doc.textWithLink(ln, rightX, linkY, { url: verifyUrl });
            // Subrayado manual
            const w = doc.getTextWidth(ln);
            doc.setDrawColor(37, 99, 235);
            doc.setLineWidth(0.5);
            doc.line(rightX, linkY + 1.5, rightX + w, linkY + 1.5);
            linkY += lineH;
        });

        // Además: hacemos que el propio QR sea clicable hacia la URL de verificación
        doc.link(M, qrY, QR_SIZE, QR_SIZE, { url: verifyUrl });
    }

    // ===== 6) Pie (ligero) =====
    doc.setDrawColor(226, 232, 240);
    doc.line(M, pageH - 82, pageW - M, pageH - 82);
    doc.setTextColor(120);
    doc.setFontSize(10);
    doc.text(
        lang === 'es'
            ? 'Escanee el código QR o pulse el enlace para verificar la validez del certificado.'
            : 'Scan the QR code or click the link to verify the certificate validity.',
        M,
        pageH - 64
    );

    logEvent('cert_issued', { certId, type, lang });

    return doc.output('blob');
}

/* =================== helpers =================== */

/** Carga una URL (misma-origen o pública) a dataURL */
async function toDataUrl(url) {
    const res = await fetch(url, { cache: 'no-store' });
    const blob = await res.blob();
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(blob);
    });
}

/**
 * Devuelve tamaño en pt manteniendo proporción dentro de [maxWpt, maxHpt] (sin deformar)
 */
function scaledPtSize(dataUrl, maxWpt, maxHpt) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const px2pt = 0.75; // jsPDF ~72 dpi ⇒ 1 px ≈ 0.75 pt
            const wPt = (img.naturalWidth || img.width) * px2pt;
            const hPt = (img.naturalHeight || img.height) * px2pt;
            const ratio = Math.min(maxWpt / wPt, maxHpt / hPt, 1);
            resolve({ wPt: wPt * ratio, hPt: hPt * ratio });
        };
        img.onerror = reject;
        img.src = dataUrl;
    });
}

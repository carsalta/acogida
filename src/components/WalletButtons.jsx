// src/components/WalletButtons.jsx
import React from 'react';
import { addToAppleWallet, addToGoogleWallet, sharePDF, getWalletButtons } from '../lib/wallet';

export default function WalletButtons({ blob, fileName, lang = 'es', walletCfg }) {
    const { showShareButton, showAppleWallet, showGoogleWallet, labels } = getWalletButtons(lang);

    // Si estamos en escritorio no mostramos nada (la descarga ya ocurre automáticamente)
    if (!showShareButton && !showAppleWallet && !showGoogleWallet) return null;

    const handleShare = async () => {
        const ok = await sharePDF(blob, fileName);
        if (!ok) {
            alert(lang === 'es' ? 'No se pudo compartir el archivo' : 'Could not share file');
        }
    };

    const handleAppleWallet = () =>
        addToAppleWallet({ walletCfg, payload: { fileName }, lang });

    const handleGoogleWallet = () =>
        addToGoogleWallet({ walletCfg, payload: { fileName }, lang });

    return (
        <div className="wallet-buttons">
            {showShareButton && (
                <button className="btn" onClick={handleShare}>
                    📤 {labels.share}
                </button>
            )}
            {showAppleWallet && (
                <button className="btn btn-outline" onClick={handleAppleWallet}>
                    🍎 {labels.appleWallet}
                </button>
            )}
            {showGoogleWallet && (
                <button className="btn btn-outline" onClick={handleGoogleWallet}>
                    🔵 {labels.googleWallet}
                </button>
            )}
        </div>
    );
}

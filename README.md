<div align="center">

# 🏭 Acogida – Danone Aldaya

**Aplicación web de inducción visual para visitas y empresas externas**

Formación de seguridad multi‑idioma con control de visionado, test de comprensión y emisión de certificado en PDF con código QR verificable.

[![Producción](https://img.shields.io/badge/Producción-online-brightgreen)](https://carsalta.github.io/acogida/)
[![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-7-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8)](#-pwa-y-modo-kiosco)
[![Licencia](https://img.shields.io/badge/Uso-Interno%20Danone-lightgrey)](#-licencia-y-uso)

[**🌐 Ver en producción**](https://carsalta.github.io/acogida/) · [**🚀 Instalación**](#-instalación-y-desarrollo) · [**🧩 Configuración**](#-configuración) · [**❓ FAQ**](#-preguntas-frecuentes)

</div>

---

## 📖 Descripción

**Acogida** es una aplicación de página única (SPA) que digitaliza el proceso de **inducción de seguridad** para las personas que acceden a la planta de **Danone Aldaya**. Guía al usuario a través de un flujo controlado —datos → vídeo → test → certificado— y emite un **certificado PDF** con un **código QR** que permite verificar su validez en cualquier momento.

Está diseñada para funcionar tanto en **dispositivos móviles** (autoservicio del visitante) como en un **tótem/kiosco** en el control de accesos.

---

## ✨ Características

| | Funcionalidad | Detalle |
|:--:|:--|:--|
| 🌐 | **Multi‑idioma** | Español, Inglés, Francés, Alemán y Portugués (ES/EN/FR/DE/PT) |
| 🎬 | **Reproductor controlado** | Vídeos MP4 y YouTube con visionado obligatorio (sin adelantar) |
| 📝 | **Test de comprensión** | Cuestionario configurable con reintento |
| 🪪 | **Certificado PDF + QR** | Emisión automática con código verificable y caducidad |
| ♻️ | **Exención inteligente** | Detecta certificados vigentes y evita repetir la formación |
| 🧩 | **Multi‑site + branding** | Logo, colores y contenidos por planta |
| 🛠️ | **Panel de administración** | Edición de configuración, idiomas, vídeos y generación de QR de acceso |
| 🖥️ | **Modo kiosco** | Pantalla completa para tótems de recepción |
| 📱 | **PWA instalable** | Funciona como app y con estrategia de caché controlada |
| 🔐 | **Registro remoto (RGPD)** | Backend en Google Apps Script para trazabilidad de certificados |

---

## 🧭 Flujo de la aplicación

```mermaid
flowchart LR
    A[🏠 Inicio<br/>Visita / Externo] --> B[📋 Datos + RGPD]
    B --> C{¿Certificado<br/>vigente?}
    C -- Sí --> D[⬇️ Descarga directa]
    C -- No --> E[🎬 Vídeo obligatorio]
    E --> F[📝 Test]
    F -- Aprobado --> G[🪪 Certificado PDF + QR]
    G --> H[☁️ Registro remoto]
```

---

## 🗂️ Estructura del proyecto

```text
induccion-visual-branding/
├── docs/                      # 📦 Build de producción (GitHub Pages)
├── public/                    # Recursos estáticos
│   ├── config.json            #   Configuración base
│   ├── overrides.json         #   Overrides compartidos (opcional)
│   ├── brand/                 #   Logos por marca/site
│   ├── videos/                #   Vídeos por tipo e idioma
│   └── subtitles/             #   Subtítulos .vtt
├── src/
│   ├── App.jsx                # Componente raíz y enrutado por estado
│   ├── main.jsx               # Punto de entrada + ErrorBoundary
│   ├── index.css              # Estilos base (responsive + kiosco)
│   ├── i18n/                  # Contenidos por idioma
│   ├── components/            # Stepper, VideoGate, Quiz, WalletButtons…
│   ├── pages/
│   │   └── Verify.jsx         # Pantalla de verificación (?id=…)
│   ├── admin/                 # Panel de administración
│   ├── hooks/
│   │   └── useConfig.js       # Carga y merge de configuración
│   └── lib/
│       ├── certificates.js    # Generación del PDF + QR
│       ├── registry.remote.js # Cliente del backend (GAS)
│       ├── langs.js           # Idiomas disponibles
│       └── admin.js           # Control de acceso admin
├── index.html
├── vite.config.js
├── package.json
└── .env.local                 # 🔒 Variables sensibles (NO se versiona)
```

---

## 🚀 Instalación y desarrollo

### Requisitos previos
- **Node.js** 18 o superior
- **npm** 9 o superior

### Puesta en marcha

```bash
# 1) Clonar el repositorio
git clone https://github.com/carsalta/acogida.git
cd acogida

# 2) Instalar dependencias
npm install

# 3) Crear el fichero de entorno (ver sección Configuración)
#    -> .env.local

# 4) Arrancar en modo desarrollo
npm run dev
```

### Scripts disponibles

| Comando | Descripción |
|:--|:--|
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Compila la app de producción en `docs/` |
| `npm run preview` | Sirve localmente el build de producción |

---

## 🧩 Configuración

### Variables de entorno (`.env.local`)

> ⚠️ Este fichero contiene credenciales. **Nunca** debe subirse al repositorio (ya está en `.gitignore`).

```bash
# .env.local

# Backend de registro (Web App de Google Apps Script — endpoint /exec)
VITE_REGISTRY_API_BASE="https://script.google.com/macros/s/XXXXXXXX/exec"

# Clave de API del backend
VITE_REGISTRY_API_KEY="tu_clave_secreta"
```

### Configuración funcional (`public/config.json`)

La app carga la configuración en cascada, permitiendo personalizar sin tocar el código:

```text
config.json  (base)  ◄─  overrides.json  (compartido)  ◄─  localStorage  (por navegador)
```

Desde el **panel Admin** se pueden ajustar en caliente:
- Idiomas habilitados e idioma por defecto
- Rutas de vídeos por tipo (`visita` / `contrata`) e idioma
- Branding por site (nombre, color primario, logo)
- Permitir adelantar vídeo y subtítulos
- Generación de **QR de acceso** por tipo/idioma/site

---

## 🪪 Certificados y verificación

Al superar el test, la app genera un **PDF** que incluye:

- Datos del participante (nombre, documento, empresa, tipo)
- Fechas de **emisión** y **caducidad**
- **Identificador único** del certificado (`certId`)
- **Código QR** para verificación

La verificación se realiza abriendo la app con el parámetro `?id=<certId>`, que consulta el backend y muestra el estado (**válido / caducado**) junto con los días restantes.

---

## 📱 PWA y modo kiosco

- **PWA:** instalable en móvil y escritorio; el HTML se sirve sin caché y los recursos con hash de versión para evitar problemas de actualización.
- **Modo kiosco:** añade `?kiosk=1` a la URL para lanzar la app a pantalla completa, ideal para tótems en recepción.

```text
https://carsalta.github.io/acogida/?kiosk=1&site=Aldaya&lang=es
```

---

## 🛠️ Stack tecnológico

| Capa | Tecnología |
|:--|:--|
| **Frontend** | React 18 · Vite 7 · Tailwind CSS |
| **PDF / QR** | jsPDF · qrcode |
| **Backend** | Google Apps Script (Web App) + Google Sheets |
| **Despliegue** | GitHub Pages (carpeta `docs/`) |
| **PWA** | Service Worker + Web App Manifest |

---

## 🚢 Despliegue

El proyecto se publica en **GitHub Pages** desde la carpeta `docs/`:

```bash
npm run build          # genera /docs
git add docs
git commit -m "build: nueva versión"
git push
```

> El `base` de Vite está configurado como `/acogida/`. Si el repositorio cambia de nombre u organización, deberá ajustarse en `vite.config.js`.

---

## ❓ Preguntas frecuentes

<details>
<summary><strong>El vídeo no permite avanzar</strong></summary>

Es intencionado: el visionado es obligatorio. Un administrador puede habilitar el adelantado (*seek*) desde el panel Admin.
</details>

<details>
<summary><strong>Un visitante ya tiene certificado, ¿debe repetir?</strong></summary>

No. La app detecta certificados vigentes por DNI/email y ofrece la descarga directa sin repetir la formación.
</details>

<details>
<summary><strong>¿Cómo cambio los textos o idiomas?</strong></summary>

Los idiomas se gestionan desde el panel Admin. Los textos base están en `src/i18n/`.
</details>

<details>
<summary><strong>¿Dónde se guardan los certificados emitidos?</strong></summary>

En el backend de Google Apps Script (Google Sheets), que actúa como registro de trazabilidad.
</details>

---

## 🔐 Licencia y uso

Proyecto de **uso interno de Danone**. Todos los derechos reservados. No distribuir fuera de la organización sin autorización.

---

<div align="center">

**Desarrollado para Danone Aldaya** · Mantenido por el equipo de OT/Digitalización

</div>

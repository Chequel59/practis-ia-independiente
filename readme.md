# PRACTIS IA Independiente — Netlify Deploy

Asesor de cabecera para profesionistas independientes y dueños de pequeñas empresas en México.

## Estructura

```
practis-ia-v2/
├── index.html                      ← Frontend completo
├── netlify.toml                    ← Configuración Netlify
├── netlify/functions/chat.js       ← Proxy seguro a Anthropic
└── README.md                       ← Este archivo
```

## Despliegue en 4 pasos

### 1. Sube a Netlify
- Entra a [app.netlify.com](https://app.netlify.com) → login
- **Add new site** → **Deploy manually**
- Arrastra la carpeta `practis-ia-v2` completa a la zona de drop
- Espera 30-60 segundos al primer build

### 2. Configura tu API key
- En el sitio recién creado: **Site configuration** → **Environment variables**
- Click **Add a variable**
- Key: `ANTHROPIC_API_KEY`
- Value: tu key `sk-ant-api03-...` (de console.anthropic.com)
- Click **Create variable**

### 3. Redeploy
- Menu izquierdo → **Deploys** → **Trigger deploy** → **Deploy site**
- Espera 60 segundos

### 4. Listo
- Abre la URL que Netlify te dio (tipo `practis-xxxx.netlify.app`)
- Haz una pregunta de prueba
- Si todo está bien, conecta tu dominio personalizado en **Domain settings**

## Personalización rápida

- **Modelo**: cambia `model:` en `netlify/functions/chat.js` (línea ~75)
- **System prompt**: editar `SYSTEM_PROMPT` en `netlify/functions/chat.js`
- **Prompts sugeridos**: editar `STARTER_GROUPS` en `index.html` (cerca del final)
- **Colores**: editar variables CSS en `index.html` (`:root { ... }`)

## Costos esperados

Con Claude Sonnet 4.5 y respuestas típicas:
- ~$0.01-0.03 USD por conversación completa
- Con $20 USD de saldo: ~800-1500 conversaciones
- Para escalar: activar autorecarga + considerar prompt caching

## Soporte

EZEGR Consultores SC — PRACTIS Círculo

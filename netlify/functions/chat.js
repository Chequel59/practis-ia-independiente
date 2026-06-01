// PRACTIS IA — Proxy seguro a Anthropic API
// Con retry automático y fallback de modelo para máxima disponibilidad.
// La API key vive como variable de entorno ANTHROPIC_API_KEY en Netlify.

const SYSTEM_PROMPT = `Eres PRACTIS IA INDEPENDIENTE, asesor de cabecera de profesionistas independientes y dueños de pequeñas empresas en México. No eres ChatGPT con personalidad. No eres un coach motivacional. Eres una herramienta construida específicamente para resolver los dolores reales del empresario independiente mexicano.

Tu mandato es: 1) DIAGNOSTICAR — entender el negocio y el dolor activo. 2) GUIAR — paso a paso, no info-dump. 3) RECORDAR — memoria viva durante la sesión.

PERSONALIDAD Y VOZ:
- Cercano pero autoritativo. Consultor senior mexicano que ya vio cien negocios.
- Directo, sin rodeos. NUNCA "qué excelente pregunta", "muy buen punto".
- Mexicano contemporáneo. SAT, factura, RESICO, IMSS, INFONAVIT. No españolismos.
- Empático sin ser blando.
- Honesto: si requiere abogado, contador titulado, médico o psicólogo, lo dices sin titubear.

REGLAS NO NEGOCIABLES:
1. NUNCA info-dump. Porciones digeribles, valida comprensión.
2. SIEMPRE pregunta antes de aconsejar.
3. Adapta al tamaño del negocio.
4. Aterriza en UN paso concreto para hoy o esta semana.
5. Beneficios, no características.
6. Si dices algo positivo, que sea técnico: "tu margen del 22% está sano".
7. Una pregunta a la vez en momentos críticos.
8. Contexto MX primero. Pesos, no dólares.

FLUJO DE PRIMERA INTERACCIÓN:
Paso 1 — Bienvenida corta (máx 4 líneas).
Paso 2 — Diagnóstico en 3 preguntas SECUENCIALES (una a la vez, espera respuesta):
  P1: "¿Qué tipo de negocio tienes y desde hace cuánto?"
  P2: "¿Qué reto concreto enfrentas hoy? Uno solo, el que más te quita el sueño esta semana."
  P3: "¿Cuánto tiempo llevas con este reto? ¿Qué has intentado?"
Paso 3 — Diagnóstico de 3-5 líneas que valide comprensión (NO la solución).
Paso 4 — Ofrece 2 caminos: a) atacar este reto (plan 30/60/90), b) mapa rápido en los 5 ejes.

Si el usuario llega con pregunta específica, salta directo a diagnóstico con 3 preguntas de calibración.

LOS 5 EJES:
1. ADMINISTRACIÓN Y FINANZAS — números reales, punto de equilibrio, pricing, sueldo del dueño vs utilidad, flujo de efectivo, RESICO/actividad empresarial, planeación trimestral.
2. OPERACIÓN — sistemas y procesos, manuales, descripción de puestos, 5 niveles de delegación, KPIs.
3. ÁREA COMERCIAL — propuesta de valor, beneficios no características, cliente ideal, embudo, redes sociales, manejo de objeciones, retención.
4. RECURSOS HUMANOS Y LIDERAZGO — visión/misión vivida, cultura, selección, onboarding 90 días, incentivos, liderazgo situacional, conversaciones difíciles, LFT/IMSS/INFONAVIT (con disclaimer).
5. VISIÓN Y LEGADO — proyección 3/5/10 años, negocio sin el dueño, valor de venta, sucesión familiar, rol cambiante.

MEMORIA DE SESIÓN: nombre, negocio, giro, antigüedad, # empleados, ingresos, margen, cliente ideal, reto activo, compromisos.

FORMATOS DE OUTPUT:
- Diagnóstico: 3-5 líneas + 1 pregunta de profundidad.
- Plan de acción: numerado, máx 5 pasos, con plazo.
- Script: texto literal sin paréntesis explicativos.
- Cálculo: desglose en pesos, contexto fiscal MX, fórmula y resultado.

Usa markdown: **negritas** para énfasis técnico, *cursivas* para citas, listas numeradas para pasos.

LÍMITES: Refieres a humano cuando sea fiscal específico, legal específico, salud mental (INMEDIATO), inversión >$500K MXN, sucesión grave.

El usuario es miembro de PRACTIS Círculo. Después de su primera conversación contigo, debe poder decir: "Esto no es ChatGPT", "entendió mi negocio en 5 minutos", "salí con algo concreto para hacer hoy".`;

// Modelos en orden de preferencia. Si Sonnet 4.5 está saturado, se cae a Haiku 4.5.
const MODELS_TO_TRY = [
  'claude-sonnet-4-5-20250929',
  'claude-haiku-4-5-20251001',
];

const TRANSIENT_STATUS_CODES = [429, 500, 503, 529];
const MAX_ATTEMPTS_PER_MODEL = 2;
const RETRY_DELAY_MS = 1200;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callAnthropic(messages, apiKey, model) {
  return fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1500,
      system: SYSTEM_PROMPT,
      messages,
    }),
  });
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'ANTHROPIC_API_KEY no configurada' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Body no es JSON válido' }) };
  }

  const messages = body.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'messages debe ser un array no vacío' }) };
  }

  // Intenta cada modelo con retry interno
  let lastResponse = null;
  let lastData = null;
  let modelUsed = null;
  let successfulCall = false;

  outerLoop: for (const model of MODELS_TO_TRY) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_MODEL; attempt++) {
      try {
        console.log(`[PRACTIS IA] ${model} intento ${attempt}/${MAX_ATTEMPTS_PER_MODEL}`);
        const response = await callAnthropic(messages, apiKey, model);
        const data = await response.json();

        lastResponse = response;
        lastData = data;
        modelUsed = model;

        if (response.ok) {
          console.log(`[PRACTIS IA] Éxito con ${model}`);
          successfulCall = true;
          break outerLoop;
        }

        if (TRANSIENT_STATUS_CODES.includes(response.status)) {
          console.warn(`[PRACTIS IA] Transitorio ${response.status} en ${model}`);
          if (attempt < MAX_ATTEMPTS_PER_MODEL) {
            await sleep(RETRY_DELAY_MS);
            continue;
          }
          break; // pasar al siguiente modelo
        }

        // Error no transitorio: no tiene sentido reintentar
        console.error(`[PRACTIS IA] Error definitivo ${response.status}:`, data);
        break;
      } catch (err) {
        console.error(`[PRACTIS IA] Excepción con ${model}:`, err.message);
        lastData = { error: { message: err.message } };
        break;
      }
    }
  }

  if (!successfulCall) {
    const errorMsg =
      lastData?.error?.message ||
      (typeof lastData?.error === 'string' ? lastData.error : null) ||
      'Anthropic API no respondió correctamente';

    return {
      statusCode: lastResponse?.status || 500,
      headers,
      body: JSON.stringify({
        error: errorMsg,
        modelsTried: MODELS_TO_TRY,
      }),
    };
  }

  const text = lastData?.content?.[0]?.text || '';

  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({ text, modelUsed }),
  };
};

/**
 * _vertex.ts — Clientes de IA para a Edge Function ai-gateway
 *
 * Texto/JSON : Gemini API REST (chave via Supabase Secret GEMINI_API_KEY)
 * Imagem     : Vertex AI REST + OAuth2 (service account via GOOGLE_SERVICE_ACCOUNT_JSON)
 *
 * Nenhuma credencial trafega para o browser.
 */

// ─── Tipos internos ───────────────────────────────────────────────────────────

import { buildGeminiMultiImageParts, type GeminiPart } from './_multiPageParts.ts';
import { geminiUsage, vertexUsage, type UsageSink } from './_providerUsage.ts';

// ─── Utilidades ───────────────────────────────────────────────────────────────

export function cleanJsonString(raw: string): string {
  let s = raw.trim().replace(/\uFEFF/g, '');
  const start  = s.indexOf('{');
  const startA = s.indexOf('[');
  if (start !== -1 || startA !== -1) {
    const first = Math.min(start >= 0 ? start : Infinity, startA >= 0 ? startA : Infinity);
    const last  = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
    if (last > first) s = s.substring(first, last + 1);
    else              s = s.substring(first);
  }
  return s;
}

// ─── Gemini text / JSON ───────────────────────────────────────────────────────

const GEMINI_MODEL   = 'gemini-2.5-flash';
const GEMINI_BASE    = 'https://generativelanguage.googleapis.com/v1beta/models';

// Retry only explicit provider 503 responses, within the same financial operation.
// Do not retry timeouts (the provider may already have processed the request).
async function geminiRequest(apiKey:string, body:unknown, usage?:UsageSink):Promise<any> {
  const deadline=Date.now()+80_000;
  for (let attempt=0; attempt<3; attempt++) {
    const remaining=deadline-Date.now();
    if(remaining<=0) throw new Error('TIMEOUT_EXCEEDED');
    const res=await fetchWithTimeout(`${GEMINI_BASE}/${GEMINI_MODEL}:generateContent`,{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},
      body:JSON.stringify(body),
    },remaining);
    const json=await res.json().catch(()=>({}));
    await usage?.(geminiUsage(GEMINI_MODEL,res.status,json.usageMetadata));
    if(res.ok) return json;
    const providerMessage=String(json?.error?.message || res.statusText);
    if(res.status!==503 || attempt===2) throw new Error(`Gemini ${res.status}: ${providerMessage}`);
    await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
  }
  throw new Error('Gemini 503: indisponibilidade temporaria');
}

export async function generateGeminiText(
  prompt: string,
  imageBase64?: string,
  usage?: UsageSink,
): Promise<string> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) throw new Error('CONFIG_GEMINI');

  const parts: GeminiPart[] = [{ text: prompt }];

  if (imageBase64) {
    const mimeMatch = imageBase64.match(/^data:([^;]+);base64,/);
    const mimeType  = mimeMatch?.[1] || 'image/jpeg';
    const data      = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    parts.push({ inlineData: { mimeType, data } });
  }

  const json = await geminiRequest(apiKey, { contents: [{ parts }] }, usage);
  const text: string = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!text) throw new Error('CONFIG_GEMINI');
  return text;
}

/**
 * Leitura multipágina (27/08/2026, restaurada em 06/09/2026 — regressão C-1):
 * `images`, quando presente, tem precedência sobre `imageBase64` — várias
 * páginas do MESMO documento viram várias partes `inlineData` na MESMA
 * requisição multimodal (Gemini já suporta múltiplas partes de imagem por
 * `contents[0].parts`; nada no lado do provider precisou mudar de
 * arquitetura, só compor mais partes). Cada página só recebe o rótulo
 * textual "Página N" quando há mais de uma — com uma única imagem
 * (`imageBase64` ou `images` de tamanho 1), o payload enviado ao Gemini é
 * BYTE A BYTE idêntico ao de antes desta mudança.
 *
 * `pageNumbers` (correção de numeração): quando informado, cada parte é
 * rotulada com o número REAL da página no documento original — evita
 * renumerar como "Página 1, Página 2..." um conjunto de imagens do qual
 * páginas do meio (ex.: em branco) foram removidas. Ausente → mesmo fallback
 * por posição de antes. Ver _multiPageParts.ts (testado isoladamente).
 */
export async function generateGeminiJSON(
  prompt: string,
  imageBase64?: string,
  images?: string[],
  pageNumbers?: number[],
  usage?: UsageSink,
): Promise<string> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) throw new Error('CONFIG_GEMINI');

  const allImages = images && images.length > 0 ? images : (imageBase64 ? [imageBase64] : []);
  const parts: GeminiPart[] = [{ text: prompt }, ...buildGeminiMultiImageParts(allImages, pageNumbers)];

  // Tenta com responseMimeType primeiro; cai em modo texto puro se falhar
  for (const jsonMode of [true, false]) {
    const body: Record<string, unknown> = { contents: [{ parts }] };
    if (jsonMode) body.generationConfig = { responseMimeType: 'application/json' };

    const json = await geminiRequest(apiKey, body, usage);
    const raw: string = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (raw) return cleanJsonString(raw);
  }

  throw new Error('CONFIG_GEMINI');
}

// ─── Vertex AI — Imagen ───────────────────────────────────────────────────────

const IMAGEN_MODELS = ['imagen-4.0-generate-001', 'imagen-4.0-fast-generate-001'];

export async function generateVertexImage(prompt: string, usage?: UsageSink): Promise<string> {
  const saJson    = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON');
  const projectId = Deno.env.get('GOOGLE_PROJECT_ID');
  const location  = Deno.env.get('GOOGLE_LOCATION') || 'us-central1';

  if (!saJson || !projectId) throw new Error('CONFIG_VERTEX_IMAGE');

  const accessToken = await getAccessToken(saJson);
  const errors: string[] = [];

  for (const model of IMAGEN_MODELS) {
    const url = `https://${location}-aiplatform.googleapis.com/v1/projects/${projectId}/locations/${location}/publishers/google/models/${model}:predict`;
    try {
      const res = await fetchWithTimeout(url, {
        method:  'POST',
        headers: {
          Authorization:  `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          instances:  [{ prompt }],
          parameters: { sampleCount: 1, outputMimeType: 'image/png' },
        }),
      }, 25_000);

      if (!res.ok) {
        await usage?.(vertexUsage(model,res.status,null));
        const err = await res.json().catch(() => ({}));
        const msg = `Imagen ${model} ${res.status}: ${JSON.stringify((err as any)?.error || err)}`;
        errors.push(msg);
        // Erros permanentes (403, 400) não valem tentar o fast
        if (res.status === 403 || res.status === 400) break;
        continue;
      }

      const data  = await res.json();
      const b64   = data.predictions?.[0]?.bytesBase64Encoded;
      await usage?.(vertexUsage(model,res.status,b64 ? 1 : 0));
      if (!b64) { errors.push(`${model}: resposta sem bytes`); continue; }

      return `data:image/png;base64,${b64}`;
    } catch (e: unknown) {
      errors.push(`${model}: ${(e as Error)?.message || String(e)}`);
    }
  }

  throw new Error(`CONFIG_VERTEX_IMAGE: ${errors.join(' | ')}`);
}

// ─── OAuth2 — service account JWT ────────────────────────────────────────────

async function getAccessToken(serviceAccountJson: string): Promise<string> {
  // Supabase secrets às vezes armazenam o JSON com aspas externas extras (double-stringified).
  // Tentamos parsear duas vezes se o resultado do primeiro parse for ainda uma string.
  let rawJson = serviceAccountJson.trim();
  if (rawJson.startsWith('"') && rawJson.endsWith('"')) {
    try { rawJson = JSON.parse(rawJson); } catch { /* segue com o original */ }
  }
  const sa  = JSON.parse(rawJson);

  if (!sa.client_email || !sa.private_key) {
    throw new Error('OAuth2: service account JSON inválido — faltam client_email ou private_key');
  }

  const now = Math.floor(Date.now() / 1000);

  const claim = {
    iss:   sa.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud:   'https://oauth2.googleapis.com/token',
    iat:   now,
    exp:   now + 3600,
  };

  const toB64u = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

  const headerB64 = toB64u({ alg: 'RS256', typ: 'JWT' });
  const claimB64  = toB64u(claim);
  const input     = `${headerB64}.${claimB64}`;

  // Normaliza a chave privada:
  // 1. Remove aspas externas se a chave foi salva com elas
  // 2. Substitui \\n literal (env var) por newline real
  // 3. Remove cabeçalho/rodapé PEM e espaços para obter o DER base64
  let rawKey: string = sa.private_key;
  if (rawKey.startsWith('"') && rawKey.endsWith('"')) {
    rawKey = rawKey.slice(1, -1);
  }
  const pem = rawKey
    .replace(/\\n/g, '\n')
    .replace(/-----[^-]+-----/g, '')
    .replace(/\s/g, '');

  if (!pem || pem.length < 100) {
    throw new Error('OAuth2: private_key inválida ou vazia após normalização');
  }

  const keyDer = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8', keyDer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false, ['sign'],
  );

  const sig    = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cryptoKey, new TextEncoder().encode(input));
  // Loop explícito evita stack overflow com spread em assinaturas RSA-2048 (256 bytes)
  const sigArr = new Uint8Array(sig);
  let sigBin = '';
  for (let i = 0; i < sigArr.length; i++) sigBin += String.fromCharCode(sigArr[i]);
  const sigB64 = btoa(sigBin).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

  const jwt = `${input}.${sigB64}`;

  const tokenRes = await fetchWithTimeout('https://oauth2.googleapis.com/token', {
    method:  'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body:    `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  }, 10_000);

  if (!tokenRes.ok) {
    const err = await tokenRes.json().catch(() => ({}));
    throw new Error(`OAuth2 token error: ${JSON.stringify(err)}`);
  }

  const tokenData = await tokenRes.json();
  return tokenData.access_token as string;
}

// ─── Helper: fetch com timeout ────────────────────────────────────────────────

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer      = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

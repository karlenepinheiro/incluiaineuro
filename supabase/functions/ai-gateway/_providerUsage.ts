export type ProviderUsage = {
  provider: 'gemini' | 'vertex'; model: string; http_status: number;
  input_tokens: number | null; output_tokens: number | null; reasoning_tokens: number | null;
  cached_tokens: number | null; total_tokens: number | null; images_count: number | null;
  estimated_usd: number | null;
};
export type UsageSink = (event: ProviderUsage) => Promise<void>;
function token(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
export function geminiUsage(model: string, status: number, metadata?: any): ProviderUsage {
  const input = token(metadata?.promptTokenCount);
  const output = token(metadata?.candidatesTokenCount);
  const reasoning = metadata ? token(metadata.thoughtsTokenCount ?? 0) : null;
  const cached = metadata ? token(metadata.cachedContentTokenCount ?? 0) : null;
  // Standard paid-tier list price, text/image input and output including thinking.
  // Conservative estimate: no cache discount, no taxes, no free-tier credit.
  const cost = model === 'gemini-2.5-flash' && input !== null && output !== null && reasoning !== null
    ? (input * 0.30 + (output + reasoning) * 2.50) / 1_000_000 : null;
  return { provider:'gemini', model, http_status:status, input_tokens:input, output_tokens:output,
    reasoning_tokens:reasoning, cached_tokens:cached, total_tokens:token(metadata?.totalTokenCount),
    images_count:null, estimated_usd:cost };
}
export function vertexUsage(model:string,status:number,images:number|null): ProviderUsage {
  return {provider:'vertex',model,http_status:status,input_tokens:null,output_tokens:null,reasoning_tokens:null,
    cached_tokens:null,total_tokens:null,images_count:images,estimated_usd:null};
}

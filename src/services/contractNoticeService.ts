import { supabase } from './supabase';
export interface ContractNotice {
 purchase_id:string; order_id:string; email:string; plan:string; cycle:'monthly'|'annual';
 price_brl:number|null; paid_at:string; activated_at:string; period_end:string|null; term_version:string; notice:string[];
}
export async function getPendingContractNotice():Promise<ContractNotice|null>{
 const {data,error}=await supabase.rpc('get_pending_subscription_notice');
 if(error)throw error;
 return data as ContractNotice|null;
}
export async function acceptContractNotice(snapshot:ContractNotice){
 const {data,error}=await supabase.rpc('accept_subscription_notice',{p_snapshot:snapshot});
 if(error||!data?.ok||!data?.accepted_at)throw new Error('Não foi possível registrar a ciência. Atualize a página e tente novamente.');
 return data.accepted_at as string;
}
export const contractDate=(value:string|null)=>value?new Date(value).toLocaleDateString('pt-BR',{timeZone:'America/Fortaleza'}):'Não informado';
export const contractMoney=(value:number|null)=>value==null?'Consulte o comprovante':Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

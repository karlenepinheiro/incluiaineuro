import React, { useState } from 'react';
import { ShieldCheck, FileText, Lock } from 'lucide-react';
import { type ContractNotice, contractDate, contractMoney } from '../services/contractNoticeService';

interface Props {
  onAccept: () => void | Promise<void>;
  requiresPrivacy?: boolean;
  contract?: ContractNotice | null;
  onAcceptContract?: () => Promise<void>;
  onDismissContract?: () => void;
  simulation?: boolean;
  onCloseSimulation?: () => void;
}

export const LGPDModal: React.FC<Props> = ({ onAccept, requiresPrivacy=true, contract, onAcceptContract, onDismissContract, simulation=false, onCloseSimulation }) => {
  const [privacyChecked,setPrivacyChecked]=useState(false);
  const [contractChecked,setContractChecked]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const finish=async(confirmContract:boolean)=>{
    if(busy||(requiresPrivacy&&!privacyChecked)||(confirmContract&&!contractChecked))return;
    setBusy(true);setError('');
    try{
      if(simulation){ if(confirmContract && contract) await onAcceptContract?.(); if(requiresPrivacy)await onAccept(); if(contract&&!confirmContract)onDismissContract?.(); return; }
      if(confirmContract && contract) await onAcceptContract?.();
      if(requiresPrivacy)await onAccept();
      if(contract&&!confirmContract)onDismissContract?.();
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível registrar. Tente novamente.');}
    finally{setBusy(false);}
  };
  return (
    <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-label={simulation ? "Simulação da contratação" : "Privacidade e sua assinatura"} className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full flex flex-col max-h-[90vh] overflow-hidden animate-fade-in-up">
        
        <div className="p-6 border-b border-gray-100 bg-gray-50 flex items-center gap-3">
           <div className="bg-brand-100 p-2 rounded-lg text-brand-600">
               <ShieldCheck size={24} />
           </div>
           <div>
               <h2 className="text-xl font-bold text-gray-900">{contract ? 'Privacidade e sua assinatura' : 'Privacidade e Segurança (LGPD)'}</h2>
               <p className="text-sm text-gray-500">Confira as informações antes de continuar.</p>
           </div>
        </div>

        {simulation&&<div className="flex items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900"><strong>SIMULAÇÃO — sem cobrança e sem aceite real</strong><button type="button" className="underline" onClick={onCloseSimulation}>Fechar</button></div>}
        <div className="p-8 overflow-y-auto text-sm text-gray-600 space-y-4 leading-relaxed">
            {requiresPrivacy&&<>
            <p>
                Bem-vindo ao <strong>IncluiAI</strong>. Para garantir a segurança dos dados sensíveis dos alunos e a conformidade com a 
                <strong> Lei Geral de Proteção de Dados (Lei nº 13.709/2018)</strong>, precisamos que você aceite nossos termos.
            </p>
            
            <h3 className="font-bold text-gray-800 flex items-center gap-2"><Lock size={14}/> 1. Proteção de Dados</h3>
            <p>
                Todos os dados inseridos (nomes, laudos, diagnósticos) são criptografados de ponta a ponta. 
                Nós atuamos como <strong>Operadores</strong> e você (ou sua instituição) como <strong>Controlador</strong> dos dados.
            </p>

            <h3 className="font-bold text-gray-800 flex items-center gap-2"><FileText size={14}/> 2. Uso da Inteligência Artificial</h3>
            <p>
                Ao utilizar nossos recursos de IA, os dados são anonimizados antes do processamento. 
                Não utilizamos dados de alunos para treinar modelos públicos.
            </p>

            <h3 className="font-bold text-gray-800 flex items-center gap-2"><ShieldCheck size={14}/> 3. Responsabilidade Técnica</h3>
            <p>
                Os documentos gerados (PEI, PAEE, PDI) são sugestões técnicas baseadas nos dados fornecidos. 
                A validação final e assinatura é de responsabilidade do profissional de educação.
            </p>
            
            <div className="bg-blue-50 p-4 rounded-lg border border-blue-100 text-blue-800 text-xs">
                <strong>Auditoria:</strong> O aceite de privacidade é registrado com data, hora e versão.
            </div>
            <label className="flex items-start gap-3 rounded-lg border p-3 text-gray-900"><input type="checkbox" checked={privacyChecked} disabled={busy} onChange={e=>setPrivacyChecked(e.target.checked)} className="mt-1"/>Li e aceito as condições de privacidade apresentadas.</label>
            </>}
            {contract&&<section className="space-y-3 rounded-xl border border-teal-200 p-4">
              <h3 className="font-bold text-lg text-gray-900">Sua contratação — {contract.plan} {contract.cycle==='annual'?'Anual':'Mensal'}</h3>
              <dl className="grid grid-cols-2 gap-3 text-gray-800">
                <div><dt className="text-xs text-gray-500">Período contratado</dt><dd className="font-semibold">{contract.cycle==='annual'?'12 meses':'1 mês'}</dd></div>
                <div><dt className="text-xs text-gray-500">Valor registrado</dt><dd className="font-semibold">{contractMoney(contract.price_brl)}</dd></div>
                <div><dt className="text-xs text-gray-500">Pagamento aprovado</dt><dd>{contractDate(contract.paid_at)}</dd></div>
                <div><dt className="text-xs text-gray-500">Ativação no sistema</dt><dd>{contractDate(contract.activated_at)}</dd></div>
                <div><dt className="text-xs text-gray-500">Fim do período registrado</dt><dd>{contractDate(contract.period_end)}</dd></div>
              </dl>
              {contract.notice.map((paragraph,i)=><p key={i}>{paragraph}</p>)}
              <p><a className="underline text-brand-600" href="https://ajuda.kiwify.com.br/pt-br/article/como-cancelar-a-assinatura-do-produto-que-comprei-19d0my1/" target="_blank" rel="noreferrer">Como gerenciar sua assinatura na Kiwify</a></p>
              <label className="flex items-start gap-3 rounded-lg border p-3 text-gray-900"><input type="checkbox" checked={contractChecked} disabled={busy} onChange={e=>setContractChecked(e.target.checked)} className="mt-1"/>Li e compreendi as informações sobre minha contratação. Esta confirmação não implica renúncia a direitos legais.</label>
            </section>}
            {error&&<p role="alert" className="text-red-700 font-medium">{error}</p>}
        </div>

        <div className="p-6 border-t border-gray-100 bg-gray-50 flex flex-wrap justify-end items-center gap-3">
            {contract&&<button type="button" disabled={busy||(requiresPrivacy&&!privacyChecked)} onClick={()=>void finish(false)} className="text-sm underline text-gray-600 disabled:opacity-40">Continuar sem confirmar contratação</button>}
            <button type="button" disabled={busy||(requiresPrivacy&&!privacyChecked)||(!!contract&&!contractChecked)}
                onClick={()=>void finish(!!contract)}
                className="bg-brand-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-brand-700 disabled:opacity-40">
                {busy?'Registrando...':contract?'Confirmar ciência e continuar':'Li e aceito os termos'}
            </button>
        </div>
      </div>
    </div>
  );
};

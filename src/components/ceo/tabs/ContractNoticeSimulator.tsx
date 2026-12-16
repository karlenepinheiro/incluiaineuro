import React,{useState} from 'react';
import { LGPDModal } from '../../LGPDModal';
import { buildSimulationNotice, SIMULATION_PRICES } from '../../../services/contractNoticeSimulation';
import { contractMoney } from '../../../services/contractNoticeService';
export function ContractNoticeSimulator(){
 const [plan,setPlan]=useState<'PRO'|'Premium'>('PRO');
 const [cycle,setCycle]=useState<'monthly'|'annual'>('monthly');
 const [privacy,setPrivacy]=useState(true);
 const [preview,setPreview]=useState<ReturnType<typeof buildSimulationNotice>|null>(null);
 const [result,setResult]=useState('');
 const complete=(accepted:boolean)=>{setPreview(null);setResult(accepted?'Simulação concluída: ciência comercial confirmada apenas nesta prévia.':'Simulação concluída sem confirmar contratação.');};
 return <section className="rounded-xl border p-4 space-y-3" aria-label="Simulador de contratação"><div><h3 className="font-bold text-lg">Simular contratação</h3><p className="text-sm opacity-75">Teste a janela real de LGPD e contratação com dados fictícios. Não altera contas, créditos, pagamentos nem aceites.</p></div><div className="grid gap-3 sm:grid-cols-3"><label className="text-sm">Plano<select className="block w-full border rounded-lg p-2 bg-white text-gray-900" value={plan} onChange={e=>setPlan(e.target.value as typeof plan)}><option>PRO</option><option>Premium</option></select></label><label className="text-sm">Modalidade<select className="block w-full border rounded-lg p-2 bg-white text-gray-900" value={cycle} onChange={e=>setCycle(e.target.value as typeof cycle)}><option value="monthly">Mensal</option><option value="annual">Anual</option></select></label><div className="text-sm">Valor ilustrativo<strong className="block text-lg">{contractMoney(SIMULATION_PRICES[plan][cycle])}</strong></div></div><label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/> Simular primeiro acesso (LGPD ainda não aceita)</label><button className="rounded-lg bg-[#1F4E5F] px-4 py-2 text-white font-semibold" onClick={()=>{setResult('');setPreview(buildSimulationNotice(plan,cycle));}}>Abrir prévia</button>{result&&<p role="status" className="text-sm font-semibold">{result}</p>}{preview&&<LGPDModal key={plan+cycle+String(privacy)} simulation requiresPrivacy={privacy} contract={preview} onCloseSimulation={()=>setPreview(null)} onAccept={()=>{}} onAcceptContract={async()=>{complete(true);}} onDismissContract={()=>complete(false)}/>}</section>;
}

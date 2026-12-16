import {describe,it,expect} from 'vitest';
import {buildSimulationNotice} from '../services/contractNoticeSimulation';
describe('simulador de contratação',()=>{
 for(const [plan,cycle,price] of [['PRO','monthly',79],['PRO','annual',708],['Premium','monthly',147],['Premium','annual',1188]] as const){
 it(plan+' '+cycle,()=>{const s=buildSimulationNotice(plan,cycle,new Date('2026-12-14T13:00:00Z'));expect(s.price_brl).toBe(price);expect(s.purchase_id).toBe('SIMULACAO');expect(s.email).toBe('cliente@example.invalid');expect(s.notice).toHaveLength(5);expect(s.period_end).toBe(cycle==='monthly'?'2027-01-14T13:00:00.000Z':'2027-12-14T13:00:00.000Z');});
 }
 it('preserva fim de mês',()=>expect(buildSimulationNotice('PRO','monthly',new Date('2026-01-31T13:00:00Z')).period_end).toBe('2026-02-28T13:00:00.000Z'));
});

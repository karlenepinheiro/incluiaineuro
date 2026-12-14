import { describe, it, expect } from 'vitest';
import { getPlanLimits, PlanTier } from '../types';
describe('Registro de Atendimento por plano', () => {
  it('libera PRO e Premium e mantém Free bloqueado', () => {
    expect(getPlanLimits(PlanTier.PRO).attendance_control).toBe(true);
    expect(getPlanLimits(PlanTier.PREMIUM).attendance_control).toBe(true);
    expect(getPlanLimits(PlanTier.FREE).attendance_control).toBe(false);
  });
});

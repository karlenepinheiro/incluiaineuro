import {describe,it,expect} from 'vitest';
import {geminiUsage} from '../../supabase/functions/ai-gateway/_providerUsage';
describe('provider usage',()=>{
 it('includes reasoning in output cost without doubling total tokens',()=>{
 const x=geminiUsage('gemini-2.5-flash',200,{promptTokenCount:1000,candidatesTokenCount:200,thoughtsTokenCount:100,totalTokenCount:1300});
 expect(x.total_tokens).toBe(1300); expect(x.estimated_usd).toBeCloseTo(.00105);
 });
 it('does not fabricate tokens or costs for failed calls',()=>{
 const x=geminiUsage('gemini-2.5-flash',503);expect(x.total_tokens).toBeNull();expect(x.estimated_usd).toBeNull();
 });
});
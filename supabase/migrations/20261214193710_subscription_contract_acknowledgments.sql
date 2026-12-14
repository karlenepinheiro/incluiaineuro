create table if not exists public.subscription_contract_acknowledgments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tenant_id uuid not null,
  purchase_id uuid not null references public.kiwify_purchases(id),
  term_version text not null,
  snapshot jsonb not null,
  accepted_at timestamptz not null default now(),
  unique(user_id,purchase_id,term_version)
);
alter table public.subscription_contract_acknowledgments enable row level security;
revoke all on public.subscription_contract_acknowledgments from public,anon,authenticated;
grant select on public.subscription_contract_acknowledgments to authenticated;
create policy contract_ack_read on public.subscription_contract_acknowledgments for select to authenticated
using (user_id=(select auth.uid()) or public.is_super_admin() or public.is_ceo_admin(array['super_admin','financeiro','auditoria']));
create index contract_ack_accepted_at_idx on public.subscription_contract_acknowledgments(accepted_at desc);

create or replace function public.get_pending_subscription_notice()
returns jsonb language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object(
  'purchase_id',p.id,'order_id',p.provider_order_id,'email',p.email,'plan',case when upper(p.plan_code) in ('MASTER','PREMIUM') then 'Premium' else 'PRO' end,
  'cycle',k.billing_cycle,'price_brl',p.price_brl,'paid_at',p.paid_at,'activated_at',p.activated_at,
  'period_end',(select s.current_period_end from public.subscriptions s where s.tenant_id=p.tenant_id and s.provider='kiwify' and s.current_period_start=p.paid_at and s.billing_cycle=k.billing_cycle order by s.created_at desc limit 1),
  'term_version','contratacao-v1',
  'notice',jsonb_build_array(
   'O período contratado é mensal (1 mês) ou anual (12 meses), conforme o plano indicado acima. As datas e o valor registrado são informações do sistema; o comprovante da Kiwify contém os valores efetivamente cobrados, inclusive eventuais juros.',
   case when k.billing_cycle='annual' then 'O plano anual corresponde à contratação do período de 12 meses. Quando houver parcelamento no cartão, as parcelas se referem ao período integral, e não a uma assinatura mensal. Cancelar a renovação não estorna automaticamente as parcelas da contratação original.'
   else 'O plano mensal corresponde a um mês de acesso. A renovação e a forma de cobrança seguem a modalidade contratada. Cancelar a renovação evita novas cobranças automáticas de períodos futuros.' end,
   'Nas contratações pela internet, o consumidor pode exercer o direito de arrependimento em até sete dias, contados conforme o artigo 49 do Código de Defesa do Consumidor, da assinatura ou do recebimento do produto ou serviço. Solicitações posteriores serão analisadas conforme o contrato e a legislação aplicável.',
   'Para gerenciar a assinatura ou solicitar cancelamento ou reembolso, utilize o link de gerenciamento do e-mail de pagamento da Kiwify ou entre em contato com o suporte do IncluiAI. Cancelamento de renovação e solicitação de reembolso são procedimentos distintos.',
   'Esta confirmação registra a ciência das informações apresentadas nesta data. Não modifica retroativamente a contratação, não é uma nova cobrança e não implica renúncia aos direitos legais.'
  )
 )
 from public.kiwify_purchases p
 join public.users u on u.id=auth.uid() and u.tenant_id=p.tenant_id and lower(trim(u.email))=lower(trim(p.email)) and u.is_active=true
 join public.kiwify_products k on k.kiwify_product_id=p.catalog_product_id and k.product_type='subscription' and k.billing_cycle in ('monthly','annual')
 where p.status='APPROVED' and p.activated_at is not null and p.paid_at >= '2026-12-14 00:00:00-03'::timestamptz and upper(p.plan_code) in ('PRO','MASTER','PREMIUM')
 and not exists(select 1 from public.subscription_contract_acknowledgments a where a.user_id=u.id and a.purchase_id=p.id and a.term_version='contratacao-v1')
 order by p.paid_at desc,p.id desc limit 1
$$;
revoke all on function public.get_pending_subscription_notice() from public,anon;
grant execute on function public.get_pending_subscription_notice() to authenticated;

create or replace function public.accept_subscription_notice(p_snapshot jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare current_notice jsonb; uid uuid:=auth.uid(); tid uuid; purchase uuid; accepted timestamptz;
begin
 if uid is null then raise exception 'Sessão necessária' using errcode='42501'; end if;
 if p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' then raise exception 'Aviso inválido'; end if;
 select tenant_id into tid from public.users where id=uid and is_active=true;
 if tid is null then raise exception 'Conta não identificada' using errcode='42501'; end if;
 purchase:=(p_snapshot->>'purchase_id')::uuid;
 select accepted_at into accepted from public.subscription_contract_acknowledgments where user_id=uid and tenant_id=tid and purchase_id=purchase and term_version=p_snapshot->>'term_version' and snapshot=p_snapshot;
 if found then return jsonb_build_object('ok',true,'accepted_at',accepted); end if;
 current_notice:=public.get_pending_subscription_notice();
 if current_notice is null or current_notice is distinct from p_snapshot then raise exception 'O resumo mudou ou não está disponível. Atualize a página.'; end if;
 insert into public.subscription_contract_acknowledgments(user_id,tenant_id,purchase_id,term_version,snapshot)
 values(uid,tid,purchase,current_notice->>'term_version',current_notice)
 on conflict(user_id,purchase_id,term_version) do nothing;
 select accepted_at into accepted from public.subscription_contract_acknowledgments where user_id=uid and purchase_id=purchase and term_version=current_notice->>'term_version';
 return jsonb_build_object('ok',true,'accepted_at',accepted);
end $$;
revoke all on function public.accept_subscription_notice(jsonb) from public,anon;
grant execute on function public.accept_subscription_notice(jsonb) to authenticated;

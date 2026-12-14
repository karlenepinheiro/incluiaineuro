create table if not exists public.ai_provider_usage (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null, user_id uuid not null, operation_id text not null, operation text not null,
 provider text not null, model text not null, http_status integer not null,
 input_tokens integer check(input_tokens>=0), output_tokens integer check(output_tokens>=0),
 reasoning_tokens integer check(reasoning_tokens>=0), cached_tokens integer check(cached_tokens>=0),
 total_tokens integer check(total_tokens>=0), images_count integer check(images_count>=0),
 estimated_usd numeric(18,8) check(estimated_usd>=0), created_at timestamptz not null default now()
);
alter table public.ai_provider_usage enable row level security;
revoke all on public.ai_provider_usage from public, anon, authenticated;
grant select, insert on public.ai_provider_usage to service_role;
create index if not exists ai_provider_usage_created_idx on public.ai_provider_usage(created_at);
create index if not exists ai_provider_usage_client_idx on public.ai_provider_usage(tenant_id,user_id,created_at);
create or replace function public.ceo_ai_usage_report(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb; cutoff timestamptz;
begin
 if auth.uid() is null or not (public.is_super_admin() or public.is_ceo_admin(array['super_admin','financeiro','auditoria'])) then
   raise exception 'Acesso administrativo necessario' using errcode='42501';
 end if;
 if p_days is null or p_days not in (1,7,30,90) then raise exception 'Periodo invalido'; end if;
 cutoff:=now()-make_interval(days=>p_days);
 with j as (
  select tenant_id,user_id,operation,count(*) filter(where status='succeeded') as succeeded,
    count(*) filter(where status='failed') as failed,
    count(*) filter(where status not in ('succeeded','failed')) as other_jobs,
    coalesce(sum(amount) filter(where status='succeeded'),0) as credits
  from public.ai_financial_jobs where created_at>=cutoff group by 1,2,3
 ), e as (
  select tenant_id,user_id,operation,provider,model,count(*) as calls,
    count(*) filter(where http_status>=400 or http_status=0) as errors,
    count(*) filter(where total_tokens is not null) as measured,
    sum(input_tokens) as input_tokens,sum(output_tokens) as output_tokens,
    sum(reasoning_tokens) as reasoning_tokens,sum(cached_tokens) as cached_tokens,
    sum(total_tokens) as total_tokens,sum(images_count) as images,
    sum(estimated_usd) as estimated_usd,
    count(*) filter(where estimated_usd is not null) as priced
  from public.ai_provider_usage where created_at>=cutoff group by 1,2,3,4,5
 ), clients as (select tenant_id,user_id from j union select tenant_id,user_id from e)
 select jsonb_build_object('since',cutoff,'until',now(),'clients',coalesce(jsonb_agg(
  jsonb_build_object('tenant_id',c.tenant_id,'user_id',c.user_id,'name',coalesce(u.full_name,u.nome,'Usuário sem cadastro'),
  'email',u.email,'tenant',t.name,'internal',coalesce(t.is_internal,false),
  'jobs',coalesce((select jsonb_agg(to_jsonb(j)-'tenant_id'-'user_id' order by operation) from j where j.tenant_id=c.tenant_id and j.user_id=c.user_id),'[]'::jsonb),
  'usage',coalesce((select jsonb_agg(to_jsonb(e)-'tenant_id'-'user_id' order by provider,model,operation) from e where e.tenant_id=c.tenant_id and e.user_id=c.user_id),'[]'::jsonb))
  order by coalesce(u.full_name,u.nome,'Usuário sem cadastro')),'[]'::jsonb)) into result
 from clients c left join public.users u on u.id=c.user_id left join public.tenants t on t.id=c.tenant_id;
 return result;
end $$;
revoke all on function public.ceo_ai_usage_report(integer) from public,anon;
grant execute on function public.ceo_ai_usage_report(integer) to authenticated;

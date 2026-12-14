create or replace function public.activate_admin_created_customer(p_purchase_id uuid,p_user_id uuid,p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare purchase public.kiwify_purchases; buyer public.users; admin_email text; result jsonb;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Backend only' using errcode='42501'; end if;
 select a.email into admin_email from auth.users a join public.admin_users ad on lower(trim(ad.email))=lower(trim(a.email)) where a.id=p_admin_id and ad.active and ad.role='super_admin';
 if admin_email is null then raise exception 'Admin not authorized' using errcode='42501'; end if;
 select * into strict purchase from public.kiwify_purchases where id=p_purchase_id for update;
 select u.* into strict buyer from public.users u join auth.users a on a.id=u.id where u.id=p_user_id and lower(trim(a.email))=lower(trim(purchase.email)) and u.must_change_password=true;
 if purchase.status<>'APPROVED' or (purchase.tenant_id is not null and purchase.tenant_id<>buyer.tenant_id) or buyer.tenant_id is null then raise exception 'Purchase conflict'; end if;
 if purchase.activated_at is not null then return jsonb_build_object('ok',true,'idempotent',true); end if;
 result:=public.apply_verified_kiwify_purchase(purchase.id,buyer.tenant_id);
 insert into public.admin_audit_log(admin_name,admin_email,admin_role,action_type,target_type,target_id,target_name,description,after_value)
 values(admin_email,admin_email,'super_admin','manual_paid_customer_activation','kiwify_purchase',purchase.id::text,purchase.email,'Ativação da compra vinculada ao cadastro administrativo.',jsonb_build_object('user_id',buyer.id,'tenant_id',buyer.tenant_id,'result',result));
 return result;
end $$;
revoke all on function public.activate_admin_created_customer(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.activate_admin_created_customer(uuid,uuid,uuid) to service_role;

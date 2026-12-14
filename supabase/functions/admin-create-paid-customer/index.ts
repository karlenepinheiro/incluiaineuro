import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'Método não permitido'},405);
 try{
  const jwt=req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if(!jwt)return reply({error:'Sessão administrativa necessária'},401);
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user:caller},error:authError}=await db.auth.getUser(jwt);
  if(authError||!caller?.email)return reply({error:'Sessão inválida'},401);
  const {data:admin,error:adminError}=await db.from('admin_users').select('id,role').eq('email',caller.email.toLowerCase().trim()).eq('active',true).maybeSingle();
  if(adminError||admin?.role!=='super_admin')return reply({error:'Apenas super_admin pode criar contas de compradores'},403);
  const body=await req.json().catch(()=>null);
  const purchaseId=body?.purchaseId; const password=body?.password;
  if(typeof purchaseId!=='string'||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(purchaseId)||typeof password!=='string'||password.length<12||password.length>72||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))return reply({error:'Informe uma senha temporária de 12 a 72 caracteres, com maiúscula, minúscula e número.'},400);
  const {data:p,error:purchaseError}=await db.from('kiwify_purchases').select('id,email,status,activated_at,tenant_id,provider_order_id,catalog_product_id,paid_at,plan_code,product_key').eq('id',purchaseId).maybeSingle();
  if(purchaseError||!p)return reply({error:'Compra não encontrada'},404);
  if(p.status!=='APPROVED'||p.activated_at||p.tenant_id||!p.catalog_product_id||!p.paid_at)return reply({error:'Compra não elegível. Confira o pagamento ou reconcilie a conta existente.'},409);
  const {data:product,error:productError}=await db.from('kiwify_products').select('product_type,billing_cycle,plan_code,is_active').eq('kiwify_product_id',p.catalog_product_id).eq('is_active',true).maybeSingle();
  if(productError||!product||product.product_type!=='subscription'||!['monthly','annual'].includes(product.billing_cycle)||product.plan_code!==p.plan_code)return reply({error:'Produto da compra não é uma assinatura válida.'},409);
  const start=new Date(p.paid_at);if(!Number.isFinite(start.getTime())||start.getTime()>Date.now())return reply({error:'Data de pagamento inválida'},409);
  const end=new Date(start);const day=end.getUTCDate();end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+(product.billing_cycle==='annual'?12:1));const last=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();end.setUTCDate(Math.min(day,last));
  if(end.getTime()<=Date.now())return reply({error:'Período pago expirado. Confira a renovação antes de criar a conta.'},409);
  const email=String(p.email).trim().toLowerCase();
  const {data:existing,error:existingError}=await db.from('users').select('id').eq('email',email).maybeSingle();
  if(existingError||existing)return reply({error:'Já existe cadastro ou não foi possível verificar duplicidade. Use Reconciliar.'},409);
  // A senha nunca é persistida no banco da aplicação ou na auditoria.
  // A identidade é criada pela Admin API oficial, com a senha temporária escolhida pela proprietária.
  const {data:created,error:createError}=await db.auth.admin.createUser({email,password,email_confirm:true});
  if(createError||!created.user)return reply({error:'Não foi possível criar a conta. Verifique se o e-mail já existe na autenticação.'},409);
  const uid=created.user.id;
  const {data:profile,error:profileError}=await db.from('users').update({must_change_password:true,password_changed_at:null}).eq('id',uid).select('id,tenant_id,must_change_password').maybeSingle();
  if(profileError||!profile?.tenant_id||!profile.must_change_password)return reply({error:'Identidade criada, mas perfil ou troca obrigatória não confirmados. Não compartilhe a senha; procure suporte.',partial:true},500);
  const {error:auditError}=await db.from('admin_audit_log').insert({admin_name:caller.email,admin_email:caller.email,admin_role:admin.role,action_type:'manual_paid_customer_create',target_type:'kiwify_purchase',target_id:p.id,target_name:email,description:'Conta de comprador criada com senha temporária e troca obrigatória.',after_value:{user_id:uid,tenant_id:profile.tenant_id,plan:p.plan_code}});
  if(auditError)return reply({error:'Conta criada, mas auditoria não confirmada. Não repita o cadastro; use suporte.',partial:true},500);
  // Reutiliza o procedimento transacional e idempotente de uma compra já aprovada.
  const {data:activated,error:activationError}=await db.rpc('process_verified_kiwify_event',{p_order_id:p.provider_order_id,p_event:'paid',p_email:email,p_product_id:p.catalog_product_id,p_paid_at:p.paid_at});
  const {data:finalPurchase,error:finalError}=await db.from('kiwify_purchases').select('activated_at,tenant_id').eq('id',p.id).maybeSingle();
  if(activationError||finalError||!activated?.ok||!finalPurchase?.activated_at||finalPurchase.tenant_id!==profile.tenant_id)return reply({ok:true,activated:false,message:'Conta criada com troca de senha obrigatória. A compra ainda precisa ser conciliada; não crie outra conta.'});
  return reply({ok:true,activated:true,message:'Conta criada e compra vinculada. A cliente deve trocar a senha no primeiro acesso.'});
 }catch{return reply({error:'Falha ao processar cadastro administrativo. Confira se a conta já foi criada antes de tentar novamente.'},500);}
});
import { createClient } from 'npm:@supabase/supabase-js@2';

function defaultProjectKey(currentKeyEnv: string, legacyKeyEnv: string) {
  const currentKeys = Deno.env.get(currentKeyEnv);
  if (currentKeys) {
    try {
      const keys = JSON.parse(currentKeys) as Record<string, unknown>;
      if (typeof keys.default === 'string') return keys.default;
    } catch {
      return null;
    }
  }
  return Deno.env.get(legacyKeyEnv) ?? null;
}

Deno.serve(async (request) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: corsHeaders });
  const authorization = request.headers.get('Authorization');
  const projectUrl = Deno.env.get('SUPABASE_URL');
  const publishableKey = defaultProjectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
  const secretKey = defaultProjectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
  if (!authorization || !projectUrl || !publishableKey || !secretKey) return new Response('Not configured', { status: 503, headers: corsHeaders });

  const userClient = createClient(projectUrl, publishableKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });

  const admin = createClient(projectUrl, secretKey, { auth: { persistSession: false } });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return Response.json({ error: 'Account deletion failed' }, { status: 500, headers: corsHeaders });
  return Response.json({ deleted: true }, { headers: corsHeaders });
});

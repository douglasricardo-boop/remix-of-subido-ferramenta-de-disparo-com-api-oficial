import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { LogoDoCanal } from './LogoDoCanal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

/** RPCs criadas por migração ainda não constam no `types.ts` gerado. */
const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string, args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

export const callbackUrlMetaWebhook = `https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co/functions/v1/meta-webhook`;

const copiar = (texto: string, rotulo: string) => {
  navigator.clipboard.writeText(texto);
  toast.success(`${rotulo} copiado`);
};

/**
 * O que colar no Meta App Dashboard para as respostas chegarem: aparece nas
 * Configurações do canal e no fim do cadastro, que é onde o aluno precisa dele.
 */
export function MetaWebhookSetup({ conexaoId }: { conexaoId?: string }) {
  const queryClient = useQueryClient();

  // A meta-webhook compara com o token que vive no Vault; a RPC (só admin) devolve esse mesmo.
  const { data: verifyToken, isError: verifyTokenError } = useQuery({
    queryKey: ['meta-webhook-verify-token'],
    queryFn: async () => {
      const { data, error } = await rpc('meta_webhook_verify_token');
      if (error) throw new Error(error.message);
      return data as string;
    },
  });

  // Sem o App Secret o webhook não consegue provar que o evento veio da Meta e recusa tudo.
  const [appSecret, setAppSecret] = useState('');
  const [salvandoAppSecret, setSalvandoAppSecret] = useState(false);
  const { data: appSecretSalvo } = useQuery({
    queryKey: ['meta-app-secret-salvo'],
    queryFn: async () => {
      const { data, error } = await rpc('tem_secret', { p_service: 'meta:app_secret' });
      if (error) throw new Error(error.message);
      return data === true;
    },
  });

  const salvarAppSecret = async () => {
    setSalvandoAppSecret(true);
    const { error } = await rpc('salvar_app_secret_meta', { p_valor: appSecret });
    setSalvandoAppSecret(false);
    if (error) {
      toast.error(error.message.includes('app_secret_invalido')
        ? 'App Secret inválido: são 32 caracteres (0-9 e a-f).'
        : 'Não foi possível salvar o App Secret.');
      return;
    }
    setAppSecret('');
    toast.success('App Secret guardado no Vault');
    queryClient.invalidateQueries({ queryKey: ['meta-app-secret-salvo'] });
  };

  // Opcional: só a mídia de template usa. Nas Configurações ele já fica em Dados da conexão.
  const [appId, setAppId] = useState('');
  const [salvandoAppId, setSalvandoAppId] = useState(false);

  const salvarAppId = async () => {
    if (!/^\d+$/.test(appId.trim())) {
      toast.error('App ID tem só números.');
      return;
    }
    setSalvandoAppId(true);
    const { error } = await supabase.from('meta_connections').update({ app_id: appId.trim() }).eq('id', conexaoId!);
    setSalvandoAppId(false);
    if (error) {
      toast.error('Não foi possível salvar o App ID.');
      return;
    }
    toast.success('App ID salvo');
    queryClient.invalidateQueries({ queryKey: ['meta-connection', conexaoId] });
  };

  return (
    <div className="space-y-3 rounded-[var(--via-radius-md)] border border-border p-5 bg-[var(--via-navy-02)]">
      <h3 className="flex items-center gap-2 text-sm font-medium text-foreground"><LogoDoCanal provedor="official" className="w-4 h-4" />Webhook (Recebimento de mensagens)</h3>
      <p className="text-[0.8125rem] text-muted-foreground">
        No Meta App Dashboard → WhatsApp → Configuração, cole a Callback URL e o Verify Token, clique em
        "Verificar e salvar" e assine o campo <strong>messages</strong>.
      </p>
      <div className="space-y-2.5 text-sm">
        <div>
          <span className="text-[0.8125rem] text-muted-foreground block mb-1">Callback URL</span>
          <div className="flex items-center gap-1.5">
            <code className="text-[0.8125rem] font-mono text-foreground bg-muted px-2 py-1 rounded break-all flex-1">
              {callbackUrlMetaWebhook}
            </code>
            <button onClick={() => copiar(callbackUrlMetaWebhook, 'Webhook URL')} className="text-muted-foreground hover:text-foreground shrink-0"><Copy className="w-3.5 h-3.5" /></button>
          </div>
        </div>
        <div>
          <span className="text-[0.8125rem] text-muted-foreground block mb-1">Verify Token</span>
          <div className="flex items-center gap-1.5">
            <code className="text-[0.8125rem] font-mono text-foreground bg-muted px-2 py-1 rounded break-all flex-1">
              {verifyToken ?? (verifyTokenError ? 'Não foi possível carregar o token' : 'Carregando…')}
            </code>
            <button disabled={!verifyToken} onClick={() => verifyToken && copiar(verifyToken, 'Verify Token')} className="text-muted-foreground hover:text-foreground shrink-0 disabled:opacity-40"><Copy className="w-3.5 h-3.5" /></button>
          </div>
        </div>
        <div>
          <span className="text-[0.8125rem] text-muted-foreground block mb-1">App Secret do app da Meta</span>
          {appSecretSalvo ? (
            <p className="text-[0.8125rem] text-foreground">Guardado no Vault — o webhook só aceita eventos assinados pela Meta.</p>
          ) : (
            <p className="text-[0.8125rem] text-destructive">
              Sem o App Secret o webhook recusa todos os eventos. Ele fica em Meta App Dashboard → Configurações do app → Básico.
            </p>
          )}
          <div className="flex items-center gap-1.5 mt-1.5">
            <Input
              type="password"
              autoComplete="off"
              aria-label="App Secret do app da Meta"
              value={appSecret}
              onChange={(e) => setAppSecret(e.target.value)}
              placeholder={appSecretSalvo ? 'Trocar App Secret' : 'Cole o App Secret'}
              className="h-8 text-[0.8125rem]"
            />
            <Button size="sm" disabled={!appSecret.trim() || salvandoAppSecret} onClick={() => void salvarAppSecret()}>
              Salvar
            </Button>
          </div>
        </div>
        {conexaoId && (
          <div>
            <span className="text-[0.8125rem] text-muted-foreground block mb-1">App ID do app da Meta (opcional)</span>
            <p className="text-[0.8125rem] text-muted-foreground">
              Só é preciso para enviar template com mídia. Ele fica em Meta App Dashboard → Configurações do app → Básico.
            </p>
            <div className="flex items-center gap-1.5 mt-1.5">
              <Input
                inputMode="numeric"
                autoComplete="off"
                aria-label="App ID do app da Meta"
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                placeholder="Ex: 1234567890123456"
                className="h-8 text-[0.8125rem]"
              />
              <Button size="sm" disabled={!appId.trim() || salvandoAppId} onClick={() => void salvarAppId()}>
                Salvar
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

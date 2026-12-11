import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { Plus, RefreshCw, Wifi, WifiOff, Trash2, Star, MoreVertical, Smartphone, Settings2, Power, Copy, Activity } from 'lucide-react';
import { LogoDoCanal } from './LogoDoCanal';
import { useWhatsAppInstances, WhatsAppInstance } from '@/hooks/useWhatsAppInstances';
import { AddInstanceDialog } from './AddInstanceDialog';
import { MetaWebhookSetup } from './MetaWebhookSetup';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageTitle } from '@/components/layout/PageTitle';
import { EmptyState } from '@/components/patterns/Estados';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from
'@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from
'@/components/ui/alert-dialog';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from
'@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { zernio } from '@/lib/zernio';
import { invocar } from '@/lib/funcoes';
import { avisarErro } from '@/lib/erros';
import { formatarTelefone } from '@/lib/phoneUtils';

/** Selo de status de um canal; também usado em Configurações › WhatsApp e Meta. */
export function StatusDoCanal({ status }: { status: string }) {
  switch (status) {
    // Selo sem semáforo: conectado é navy; o resto, neutro.
    case 'connected':return <Badge className="gap-1"><Wifi className="w-3 h-3" />conectado</Badge>;
    case 'connecting':return <Badge variant="secondary" className="gap-1"><RefreshCw className="w-3 h-3 animate-spin" />conectando</Badge>;
    default:return <Badge variant="secondary" className="gap-1"><WifiOff className="w-3 h-3" />desconectado</Badge>;
  }
}

const providerLabels: Record<string, string> = {
  official: 'API Oficial (Meta)',
  zernio: 'Zernio',
};

interface InstanceSettings {
  webhook_enabled: boolean;
}

export function WhatsAppInstancesManager() {
  const { instances, isLoading, refetch, deleteInstance, setDefaultInstance } = useWhatsAppInstances();
  const queryClient = useQueryClient();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [deleteDialogInstance, setDeleteDialogInstance] = useState<WhatsAppInstance | null>(null);

  // Settings modal state
  const [settingsInstance, setSettingsInstance] = useState<WhatsAppInstance | null>(null);
  const [settingsValues, setSettingsValues] = useState<InstanceSettings>({
    webhook_enabled: true
  });
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Fetch meta_connection data when settings modal opens
  const { data: metaConnection } = useQuery({
    queryKey: ['meta-connection', settingsInstance?.meta_connection_id],
    queryFn: async () => {
      if (!settingsInstance?.meta_connection_id) return null;
      const { data, error } = await supabase
        .from('meta_connections')
        .select('*')
        .eq('id', settingsInstance.meta_connection_id)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!settingsInstance?.meta_connection_id,
  });

  // O App ID vai na sessão de upload da mídia dos templates; canais antigos não o têm.
  const [appId, setAppId] = useState('');
  useEffect(() => setAppId(metaConnection?.app_id ?? ''), [metaConnection]);

  // Refaz na Meta o teste do cadastro: o canal só fica "Conectado" se o token e o número respondem.
  const [testando, setTestando] = useState<string | null>(null);
  const testarConexao = async (instance: WhatsAppInstance) => {
    setTestando(instance.id);
    try {
      const r = await invocar<{ ok: boolean; motivo?: string; phone_number?: string; verified_name?: string }>(
        'test-meta-connection', { instance_id: instance.id });
      if (r.ok) toast.success(`Conexão OK${r.verified_name ? ` — ${r.verified_name}` : ''}${r.phone_number ? ` (${r.phone_number})` : ''}`);
      else toast.error(r.motivo ?? 'A Meta recusou as credenciais deste canal.');
    } catch (e) {
      avisarErro('Não foi possível testar a conexão.', e);
    } finally {
      setTestando(null);
      await refetch();
    }
  };

  // Volta do login da Meta na janela da Zernio: traz o número conectado para cá.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('zernio') !== 'connected') return;
    setSearchParams({}, { replace: true });
    zernio<{ total: number }>({ action: 'sync' })
      .then(({ total }) => {
        queryClient.invalidateQueries({ queryKey: ['whatsapp-instances'] });
        if (total) toast.success(`${total} número(s) da Zernio sincronizado(s)`);
        else toast.info('A Zernio ainda não mostra nenhum número conectado.');
      })
      .catch((e: Error) => avisarErro('Não foi possível trazer os números da Zernio.', e));
  }, [searchParams, setSearchParams, queryClient]);

  const openSettingsModal = (instance: WhatsAppInstance) => {
    const meta = instance.metadata as Record<string, unknown> ?? {};
    setSettingsInstance(instance);
    setSettingsValues({
      webhook_enabled: meta.webhook_enabled !== false
    });
  };

  const handleSaveSettings = async () => {
    if (!settingsInstance) return;
    setIsSavingSettings(true);
    try {
      const { error } = await supabase.
      from('whatsapp_instances').
      update({
        metadata: {
          ...(settingsInstance.metadata as Record<string, unknown> ?? {}),
          webhook_enabled: settingsValues.webhook_enabled
        }
      }).
      eq('id', settingsInstance.id);

      if (error) throw error;

      if (metaConnection && appId.trim() !== (metaConnection.app_id ?? '')) {
        if (!/^\d+$/.test(appId.trim())) throw new Error('App ID tem só números');
        const { error: erroAppId } = await supabase.from('meta_connections')
          .update({ app_id: appId.trim() }).eq('id', metaConnection.id);
        if (erroAppId) throw erroAppId;
        await queryClient.invalidateQueries({ queryKey: ['meta-connection', metaConnection.id] });
      }

      await queryClient.invalidateQueries({ queryKey: ['whatsapp-instances'] });
      toast.success('Configurações salvas com sucesso');
      setSettingsInstance(null);
    } catch (err) {
      avisarErro('Não foi possível salvar as configurações.', err);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleDelete = async () => {
    if (deleteDialogInstance) {
      await deleteInstance.mutateAsync(deleteDialogInstance);
      setDeleteDialogInstance(null);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado`);
  };


  return (
    <div className="space-y-6">
      <PageTitle
        eyebrow="Cadastros"
        title="Canais de WhatsApp"
        description="Os números por onde as campanhas saem e as respostas chegam."
        className="mb-2"
        actions={
          // Sem número, a ação dominante é a do estado vazio; o botão do topo recua.
          <Button variant={!isLoading && instances.length === 0 ? 'outline' : 'default'} onClick={() => setIsAddDialogOpen(true)}><Plus className="w-4 h-4" />Conectar número</Button>
        }
      />

      {isLoading ?
      <div className="flex items-center justify-center p-8"><RefreshCw className="w-6 h-6 animate-spin text-muted-foreground" /></div> :
      instances.length === 0 ?
      <EmptyState
          icon={Smartphone}
          titulo="Nenhum número conectado ainda"
          descricao="É por esse número que as campanhas saem e as respostas chegam. Pela Zernio, com o login da Meta, leva poucos minutos."
          acao={<Button onClick={() => setIsAddDialogOpen(true)}><Plus className="w-4 h-4" />Conectar primeiro número</Button>} /> :

      <div className="space-y-3">
          {instances.map((instance) =>
        <div key={instance.id} className="glass-card p-5">
              {/* No celular o nome encolhe e quebra; o selo e o ⋮ nunca saem do card. */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--via-radius-sm)] border border-[var(--via-border-soft)] bg-white"><LogoDoCanal provedor={instance.provider_type} /></span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium text-foreground">{instance.name}</span>
                      {instance.is_default && <Star className="w-4 h-4 text-warning fill-warning" />}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-[0.8125rem] text-muted-foreground">
                      <span>{providerLabels[instance.provider_type] ?? instance.provider_type}</span>
                      {instance.phone_number && <><span>•</span><span>{formatarTelefone(instance.phone_number)}</span></>}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <StatusDoCanal status={instance.status} />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Mais ações do canal" className="h-8 w-8"><MoreVertical className="w-4 h-4" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => openSettingsModal(instance)}>
                        <Settings2 className="w-4 h-4 mr-2" />Configurações
                      </DropdownMenuItem>
                      {instance.provider_type === 'official' &&
                  <DropdownMenuItem disabled={testando === instance.id} onClick={() => void testarConexao(instance)}>
                          <Activity className="w-4 h-4 mr-2" />{testando === instance.id ? 'Testando…' : 'Testar conexão'}
                        </DropdownMenuItem>
                  }
                      <DropdownMenuSeparator />
                      {!instance.is_default &&
                  <DropdownMenuItem onClick={() => setDefaultInstance.mutate(instance.id)}>
                          <Star className="w-4 h-4 mr-2" />Definir como padrão
                        </DropdownMenuItem>
                  }
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeleteDialogInstance(instance)}>
                        <Trash2 className="w-4 h-4 mr-2" />Remover
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
        )}
        </div>
      }

      <AddInstanceDialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen} />

      {/* Settings Modal */}
      <Dialog open={!!settingsInstance} onOpenChange={(open) => !open && setSettingsInstance(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Configurações — {settingsInstance?.name}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {/* Instance Info */}
            <div className="space-y-3 rounded-lg border border-border p-4 bg-muted/30">
              <h3 className="text-sm font-medium text-foreground">Dados da conexão</h3>

              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Nome</span>
                  <span className="font-medium text-foreground">{settingsInstance?.name}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Provedor</span>
                  <span className="font-medium text-foreground">{providerLabels[settingsInstance?.provider_type ?? ''] ?? settingsInstance?.provider_type}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Status</span>
                  {settingsInstance && <StatusDoCanal status={settingsInstance.status} />}
                </div>

                {settingsInstance?.phone_number && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Telefone</span>
                    <span className="font-medium text-foreground">{settingsInstance.phone_number}</span>
                  </div>
                )}

                {metaConnection && (
                  <>
                    <div className="h-px bg-border my-1" />

                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">WABA ID</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[0.8125rem] text-foreground">{metaConnection.waba_id}</span>
                        <button onClick={() => copyToClipboard(metaConnection.waba_id, 'WABA ID')} className="text-muted-foreground hover:text-foreground"><Copy className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Phone Number ID</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[0.8125rem] text-foreground">{metaConnection.phone_number_id}</span>
                        <button onClick={() => copyToClipboard(metaConnection.phone_number_id, 'Phone Number ID')} className="text-muted-foreground hover:text-foreground"><Copy className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <span className="text-muted-foreground shrink-0">App ID</span>
                      <Input
                        aria-label="App ID do app da Meta"
                        value={appId}
                        onChange={(e) => setAppId(e.target.value)}
                        placeholder="Necessário para template com mídia"
                        className="h-8 text-[0.8125rem] font-mono max-w-[220px]"
                      />
                    </div>

                    {/* O access token fica no Vault e não volta para o
                        navegador: a tela só confirma que existe. Para trocar,
                        cadastre o canal de novo. */}
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Access Token</span>
                      <span className="text-[0.8125rem] text-foreground">Guardado no Vault</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Webhook URL */}
            {settingsInstance?.provider_type === 'zernio' ? (
              <div className="rounded-lg border border-border p-4 bg-muted/30 text-[0.8125rem] text-muted-foreground">
                Este número foi conectado pela Zernio: respostas e status de entrega chegam pelo webhook da Zernio,
                registrado automaticamente. Não é preciso configurar nada no painel da Meta.
              </div>
            ) : (
            <MetaWebhookSetup />
            )}

            {/* Webhook Enabled */}
            <div className="divide-y divide-border rounded-lg border border-border">
              <div className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-muted"><Power className="w-4 h-4 text-muted-foreground" /></div>
                  <div>
                    <p className="text-sm font-medium text-foreground">Webhook ativo</p>
                    <p className="text-[0.8125rem] text-muted-foreground">Desative para pausar o recebimento de mensagens desta instância</p>
                  </div>
                </div>
                <Switch
                  checked={settingsValues.webhook_enabled}
                  onCheckedChange={(val) => setSettingsValues((prev) => ({ ...prev, webhook_enabled: val }))} />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSettingsInstance(null)} disabled={isSavingSettings}>Cancelar</Button>
            <Button onClick={handleSaveSettings} disabled={isSavingSettings}>
              {isSavingSettings ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Salvando...</> : 'Salvar configurações'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteDialogInstance} onOpenChange={(open) => !open && setDeleteDialogInstance(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover conexão?</AlertDialogTitle>
            <AlertDialogDescription>O número "{deleteDialogInstance?.name}" para de enviar e de receber mensagens por aqui. Campanhas nele param.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Remover número</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>);

}
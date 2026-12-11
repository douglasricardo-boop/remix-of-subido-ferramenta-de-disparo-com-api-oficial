import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { zernio } from '@/lib/zernio';
import { toast } from 'sonner';
import { avisarErro } from '@/lib/erros';

export type ProviderType = 'official' | 'zernio';
export type InstanceStatus = 'connected' | 'connecting' | 'disconnected' | 'qr_required';

export interface WhatsAppInstance {
  id: string;
  user_id: string | null;
  name: string;
  instance_name: string;
  provider_type: ProviderType;
  instance_id_external: string | null;
  phone_number: string | null;
  status: InstanceStatus;
  qr_code: string | null;
  is_default: boolean;
  is_active: boolean;
  reply_to_groups: boolean;
  meta_connection_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export function useWhatsAppInstances() {
  const queryClient = useQueryClient();

  const instancesQuery = useQuery({
    queryKey: ['whatsapp-instances'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('whatsapp_instances')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data as unknown as WhatsAppInstance[];
    },
  });

  const deleteInstance = useMutation({
    mutationFn: async ({ id, provider_type, meta_connection_id }: Pick<WhatsAppInstance, 'id' | 'provider_type' | 'meta_connection_id'>) => {
      // Canal Zernio é desconectado lá também; senão a conta segue ativa (e cobrada) na Zernio.
      if (provider_type === 'zernio') {
        await zernio({ action: 'disconnect', instanceId: id });
        return id;
      }
      const { error } = await supabase
        .from('whatsapp_instances')
        .update({ is_active: false, status: 'disconnected' })
        .eq('id', id);
      if (error) throw error;
      // Sem isto o token seguia ativo no Vault e a conexão continuava valendo para o webhook.
      if (meta_connection_id) {
        const { error: erroConexao } = await supabase.from('meta_connections')
          .update({ is_active: false }).eq('id', meta_connection_id);
        if (erroConexao) throw erroConexao;
        const { error: erroSegredo } = await supabase.rpc('delete_secret', { p_service: `meta:${meta_connection_id}:access_token` });
        if (erroSegredo) throw erroSegredo;
      }
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['whatsapp-instances'] });
      toast.success('Conexão removida com sucesso');
    },
    onError: (error: Error) => {
      avisarErro('Não foi possível remover o canal.', error);
    },
  });

  const setDefaultInstance = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('whatsapp_instances')
        .update({ is_default: true })
        .eq('id', id);
      if (error) throw error;
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['whatsapp-instances'] });
      toast.success('Instância padrão definida');
    },
    onError: (error: Error) => {
      avisarErro('Não foi possível definir o canal padrão.', error);
    },
  });

  return {
    instances: instancesQuery.data ?? [],
    isLoading: instancesQuery.isLoading,
    error: instancesQuery.error,
    refetch: instancesQuery.refetch,
    deleteInstance,
    setDefaultInstance,
  };
}

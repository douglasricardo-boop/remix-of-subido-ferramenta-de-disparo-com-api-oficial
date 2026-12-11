import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useEffect } from 'react';
import { avisarErro } from '@/lib/erros';

export interface BroadcastCampaign {
  id: string;
  user_id: string;
  name: string;
  message_template: string;
  message_type: string;
  media_url: string | null;
  instance_id: string;
  instance_ids: string[];
  delay_min_ms: number;
  delay_max_ms: number;
  batch_size: number;
  delay_between_batches: number;
  delay_between_batches_max: number;
  rotation_strategy: string;
  next_batch_at: string | null;
  column_mapping: Record<string, string>;
  custom_fields: string[];
  status: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  flow_id: string | null;
  media_urls: string[] | null;
  media_rotation_mode: string | null;
  template_name: string | null;
  template_language: string | null;
  template_header_media: { type?: string; url?: string } | null;
  meta_connection_id: string | null;
}

export interface BroadcastRecipient {
  id: string;
  campaign_id: string;
  phone_number: string;
  variables: Record<string, unknown>;
  status: string;
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
  variation_indices?: number[] | null;
  sent_media_url?: string | null;
}

export interface CreateCampaignInput {
  name: string;
  message_template: string;
  message_type?: string;
  media_url?: string;
  media_urls?: string[];
  media_rotation_mode?: string;
  instance_id?: string;
  delay_min_ms: number;
  delay_max_ms: number;
  batch_size: number;
  delay_between_batches: number;
  delay_between_batches_max?: number;
  column_mapping: Record<string, string>;
  custom_fields: string[];
  rotation_strategy?: string;
  instance_ids?: string[];
  flow_id?: string;
  template_name?: string;
  template_language?: string;
  template_header_media?: { type?: string; url?: string };
  meta_connection_id?: string;
  recipients: Array<{
    phone_number: string;
    variables: Record<string, string>;
  }>;
}

export function useBroadcasts() {
  const queryClient = useQueryClient();

  const campaignsQuery = useQuery({
    queryKey: ['broadcast-campaigns'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('broadcast_campaigns')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as unknown as BroadcastCampaign[];
    },
  });

  useEffect(() => {
    // Nome único: com nome fixo, fechar o wizard ou os detalhes derrubava o canal da lista.
    const channel = supabase
      .channel(`broadcast-campaigns-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'broadcast_campaigns' }, () => {
        queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  const createCampaign = useMutation({
    mutationFn: async (input: CreateCampaignInput) => {
      const { recipients, rotation_strategy, instance_ids, media_urls, media_rotation_mode, flow_id, template_name, template_language, template_header_media, meta_connection_id, ...campaignData } = input;

      const { data: campaign, error: campaignError } = await supabase
        .from('broadcast_campaigns')
        .insert({
          ...campaignData,
          user_id: '00000000-0000-0000-0000-000000000000', // placeholder until auth
          total_recipients: recipients.length,
          status: 'draft',
          rotation_strategy: rotation_strategy || 'single',
          instance_ids: instance_ids || [],
          media_urls: media_urls || [],
          media_rotation_mode: media_rotation_mode || 'random',
          flow_id: flow_id || null,
          template_name: template_name || null,
          template_language: template_language || 'pt_BR',
          template_header_media: template_header_media || {},
          meta_connection_id: meta_connection_id || null,
        })
        .select()
        .single();

      if (campaignError) throw campaignError;

      const BATCH = 500;
      for (let i = 0; i < recipients.length; i += BATCH) {
        const batch = recipients.slice(i, i + BATCH).map(r => ({
          campaign_id: campaign.id,
          phone_number: r.phone_number,
          variables: r.variables,
        }));
        const { error: recipientsError } = await supabase.from('broadcast_recipients').insert(batch);
        if (recipientsError) {
          // Campanha pela metade nunca chegava a 100%: desfaz (os destinatários vão em cascata).
          await supabase.from('broadcast_campaigns').delete().eq('id', campaign.id);
          throw recipientsError;
        }
      }

      return campaign as unknown as BroadcastCampaign;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      toast.success('Campanha criada com sucesso');
    },
    onError: (error: Error) => {
      avisarErro('Não foi possível criar a campanha.', error);
    },
  });

  const startCampaign = useMutation({
    mutationFn: async (campaignId: string) => {
      const { data, error } = await supabase.functions.invoke('broadcast-processor', {
        body: { campaign_id: campaignId },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      toast.success('Disparo iniciado');
    },
    onError: (error: Error) => {
      avisarErro('Não foi possível iniciar o disparo.', error);
    },
  });

  const pauseCampaign = useMutation({
    mutationFn: async (campaignId: string) => {
      const { error } = await supabase.from('broadcast_campaigns')
        .update({ status: 'paused' }).eq('id', campaignId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      toast.success('Campanha pausada');
    },
    onError: (error: Error) => avisarErro('Não foi possível pausar a campanha.', error),
  });

  const resumeCampaign = useMutation({
    mutationFn: async (campaignId: string) => {
      const { error: updErr } = await supabase.from('broadcast_campaigns').update({ status: 'processing' }).eq('id', campaignId);
      if (updErr) throw updErr;
      const { data, error } = await supabase.functions.invoke('broadcast-processor', {
        body: { campaign_id: campaignId },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      toast.success('Campanha retomada');
    },
    onError: (error: Error) => avisarErro('Não foi possível retomar a campanha.', error),
  });

  const cancelCampaign = useMutation({
    mutationFn: async (campaignId: string) => {
      const { error } = await supabase.from('broadcast_campaigns')
        .update({ status: 'failed', completed_at: new Date().toISOString() }).eq('id', campaignId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      toast.success('Campanha cancelada');
    },
    onError: (error: Error) => avisarErro('Não foi possível cancelar a campanha.', error),
  });

  const resetCampaign = useMutation({
    mutationFn: async (campaignId: string) => {
      // Reset all recipients to pending
      const { error: recipientsError } = await supabase
        .from('broadcast_recipients')
        .update({ status: 'pending', error_message: null, sent_at: null })
        .eq('campaign_id', campaignId);
      if (recipientsError) throw recipientsError;

      // Reset campaign counters
      const { error: campaignError } = await supabase
        .from('broadcast_campaigns')
        .update({
          status: 'draft',
          sent_count: 0,
          failed_count: 0,
          started_at: null,
          completed_at: null,
          next_batch_at: null,
        })
        .eq('id', campaignId);
      if (campaignError) throw campaignError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      queryClient.invalidateQueries({ queryKey: ['broadcast-recipients'] });
      toast.success('Campanha resetada! Pronta para disparar novamente.');
    },
    onError: (error: Error) => {
      avisarErro('Não foi possível reiniciar a campanha.', error);
    },
  });

  const duplicateCampaign = useMutation({
    mutationFn: async (campaign: BroadcastCampaign) => {
      const { data, error } = await supabase
        .from('broadcast_campaigns')
        .insert({
          name: `${campaign.name} (cópia)`,
          message_template: campaign.message_template,
          message_type: campaign.message_type,
          media_url: campaign.media_url,
          instance_id: campaign.instance_id,
          delay_min_ms: campaign.delay_min_ms,
          delay_max_ms: campaign.delay_max_ms,
          batch_size: campaign.batch_size,
          delay_between_batches: campaign.delay_between_batches,
          delay_between_batches_max: campaign.delay_between_batches_max,
          column_mapping: campaign.column_mapping,
          custom_fields: campaign.custom_fields,
          rotation_strategy: campaign.rotation_strategy,
          instance_ids: campaign.instance_ids,
          flow_id: campaign.flow_id,
          // Sem estes, a cópia de uma campanha de template saía sem template e falhava inteira.
          media_urls: campaign.media_urls,
          media_rotation_mode: campaign.media_rotation_mode,
          template_name: campaign.template_name,
          template_language: campaign.template_language,
          template_header_media: campaign.template_header_media,
          meta_connection_id: campaign.meta_connection_id,
          user_id: campaign.user_id,
          status: 'draft',
          total_recipients: 0,
          sent_count: 0,
          failed_count: 0,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      toast.success('Campanha duplicada com sucesso');
    },
    onError: (error: Error) => {
      avisarErro('Não foi possível duplicar a campanha.', error);
    },
  });

  const deleteCampaign = useMutation({
    mutationFn: async (campaignId: string) => {
      const { error } = await supabase.from('broadcast_campaigns').delete().eq('id', campaignId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broadcast-campaigns'] });
      toast.success('Campanha removida');
    },
    onError: (error: Error) => {
      avisarErro('Não foi possível remover a campanha.', error);
    },
  });

  return {
    campaigns: campaignsQuery.data ?? [],
    isLoading: campaignsQuery.isLoading,
    createCampaign,
    startCampaign,
    pauseCampaign,
    resumeCampaign,
    cancelCampaign,
    resetCampaign,
    duplicateCampaign,
    deleteCampaign,
  };
}
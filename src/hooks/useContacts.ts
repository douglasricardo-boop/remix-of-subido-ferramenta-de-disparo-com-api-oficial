import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useEffect } from 'react';
import { buscarTodas } from '@/lib/paginar';
import { avisarErro } from '@/lib/erros';
import type { Tables } from '@/integrations/supabase/types';

export interface Contact {
  id: string;
  name: string;
  phone: string;
  company: string;
  city: string;
  status: string;
  score: number;
  tags: string[];
  is_blacklisted: boolean;
  whatsapp_valid: boolean | null;
  created_at: string;
  updated_at: string;
  list_ids?: string[];
}

export interface ContactList {
  id: string;
  name: string;
  source: string;
  created_at: string;
  updated_at: string;
  contact_count?: number;
}

export function useContacts(listId?: string | null) {
  const queryClient = useQueryClient();

  const contactsQuery = useQuery({
    queryKey: ['contacts', listId],
    queryFn: async () => {
      const CHUNK = 200; // .in() com muitos ids estoura o tamanho da URL
      let contacts: Tables<'contacts'>[];

      if (listId) {
        const members = await buscarTodas<{ contact_id: string }>((de, ate) =>
          supabase.from('contact_list_members').select('contact_id')
            .eq('list_id', listId).order('contact_id').range(de, ate));
        const contactIds = members.map(m => m.contact_id);
        contacts = [];
        for (let i = 0; i < contactIds.length; i += CHUNK) {
          const { data, error } = await supabase.from('contacts').select('*').in('id', contactIds.slice(i, i + CHUNK));
          if (error) throw error;
          contacts.push(...(data || []));
        }
        contacts.sort((a, b) => b.created_at.localeCompare(a.created_at));
      } else {
        contacts = await buscarTodas<Tables<'contacts'>>((de, ate) =>
          supabase.from('contacts').select('*')
            .order('created_at', { ascending: false }).order('id').range(de, ate));
      }

      // Fetch list memberships for all contacts
      const ids = contacts.map(c => c.id);
      const membershipMap: Record<string, string[]> = {};
      if (ids.length > 0) {
        for (let i = 0; i < ids.length; i += CHUNK) {
          const chunk = ids.slice(i, i + CHUNK);
          const { data: members, error: mErr } = await supabase
            .from('contact_list_members')
            .select('contact_id, list_id')
            .in('contact_id', chunk);
          if (mErr) throw mErr;
          (members || []).forEach((m) => {
            if (!membershipMap[m.contact_id]) membershipMap[m.contact_id] = [];
            membershipMap[m.contact_id].push(m.list_id);
          });
        }
      }

      return contacts.map(c => ({
        ...c,
        company: c.company || '',
        city: c.city || '',
        tags: c.tags || [],
        list_ids: membershipMap[c.id] || [],
      })) as Contact[];
    },
  });

  const listsQuery = useQuery({
    queryKey: ['contact-lists'],
    queryFn: async () => {
      // A contagem sai do banco: trazer todos os vínculos e contar aqui parava em 1000.
      const { data: lists, error } = await supabase
        .from('contact_lists')
        .select('*, contact_list_members(count)')
        .order('created_at', { ascending: false });
      if (error) throw error;

      return (lists || []).map(({ contact_list_members, ...l }) => ({
        ...l,
        contact_count: contact_list_members?.[0]?.count ?? 0,
      })) as ContactList[];
    },
  });

  // Realtime
  useEffect(() => {
    // Nome único por uso do hook: com nome fixo a biblioteca devolve o mesmo
    // canal, e a tela que fecha derruba o tempo real das outras.
    const channel = supabase
      .channel(`contacts-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "contacts" }, () => {
        queryClient.invalidateQueries({ queryKey: ["contacts"] });
        queryClient.invalidateQueries({ queryKey: ["contact-lists"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "contact_lists" }, () => {
        queryClient.invalidateQueries({ queryKey: ["contact-lists"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "contact_list_members" }, () => {
        queryClient.invalidateQueries({ queryKey: ["contacts"] });
        queryClient.invalidateQueries({ queryKey: ["contact-lists"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  const addContact = useMutation({
    mutationFn: async (contact: { name: string; phone: string; company?: string; city?: string; tags?: string[]; status?: string; score?: number; list_ids?: string[] }) => {
      const { list_ids, ...rest } = contact;
      const { data, error } = await supabase.from('contacts').insert({
        name: rest.name,
        phone: rest.phone,
        company: rest.company || '',
        city: rest.city || '',
        tags: rest.tags || [],
        status: rest.status || 'novo',
        score: rest.score || 0,
      }).select().single();
      if (error) throw error;

      // Insert junction records
      if (list_ids && list_ids.length > 0) {
        const { error: jErr } = await supabase.from('contact_list_members').insert(
          list_ids.map(lid => ({ contact_id: data.id, list_id: lid }))
        );
        if (jErr) throw jErr;
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['contact-lists'] });
      toast.success('Contato adicionado');
    },
    onError: (err: Error) => {
      if (err.message.includes('idx_contacts_phone')) {
        toast.error('Esse telefone já está cadastrado');
      } else {
        avisarErro('Não foi possível adicionar o contato.', err);
      }
    },
  });

  const updateContact = useMutation({
    mutationFn: async ({ id, list_ids, ...updates }: Partial<Contact> & { id: string; list_ids?: string[] }) => {
      const { error } = await supabase.from('contacts').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;

      // Update list memberships if provided
      if (list_ids !== undefined) {
        // Delete existing
        const { error: dErr } = await supabase.from('contact_list_members').delete().eq('contact_id', id);
        if (dErr) throw dErr;
        // Insert new
        if (list_ids.length > 0) {
          const { error: jErr } = await supabase.from('contact_list_members').insert(
            list_ids.map(lid => ({ contact_id: id, list_id: lid }))
          );
          if (jErr) throw jErr;
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['contact-lists'] });
      toast.success('Contato atualizado');
    },
    onError: (err: Error) => avisarErro('Não foi possível salvar o contato.', err),
  });

  const deleteContact = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('contacts').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['contact-lists'] });
      toast.success('Contato removido');
    },
    onError: (err: Error) => avisarErro('Não foi possível remover o contato.', err),
  });

  const addList = useMutation({
    mutationFn: async (list: { name: string; source: string }) => {
      const { data, error } = await supabase.from('contact_lists').insert(list).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contact-lists'] });
      toast.success('Lista criada');
    },
    onError: (err: Error) => avisarErro('Não foi possível criar a lista.', err),
  });

  const importContacts = useMutation({
    mutationFn: async (contacts: Array<{ name?: string; phone: string; company?: string; city?: string; tags?: string[]; list_ids?: string[]; status?: string; custom_fields?: Record<string, string> }>) => {
      // importar_contatos() só altera o que veio preenchido (o upsert antigo
      // apagava nome, empresa, tags e campos de quem já existia) e aceita
      // telefone repetido no lote.
      const importar = supabase.rpc.bind(supabase) as unknown as (
        fn: 'importar_contatos', args: { p_contatos: unknown },
      ) => Promise<{ data: { id: string; phone: string }[] | null; error: Error | null }>;

      const BATCH = 500;
      let total = 0;
      for (let i = 0; i < contacts.length; i += BATCH) {
        const batch = contacts.slice(i, i + BATCH);
        const { data, error } = await importar('importar_contatos', {
          p_contatos: batch.map(({ list_ids, ...c }) => c),
        });
        if (error) throw error;
        total += data?.length || 0;

        const idPorTelefone = new Map((data || []).map(c => [c.phone, c.id]));
        const junctionRows = batch.flatMap(c => {
          const contactId = idPorTelefone.get(c.phone);
          return contactId ? (c.list_ids || []).map(lid => ({ contact_id: contactId, list_id: lid })) : [];
        });
        if (junctionRows.length > 0) {
          const { error: jErr } = await supabase.from('contact_list_members')
            .upsert(junctionRows, { onConflict: 'contact_id,list_id', ignoreDuplicates: true });
          if (jErr) throw jErr;
        }
      }
      return total;
    },
    onSuccess: (count) => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['contact-lists'] });
      toast.success(`${count} contatos importados`);
    },
    onError: (err: Error) => avisarErro('Não foi possível importar os contatos.', err),
  });

  return {
    contacts: contactsQuery.data ?? [],
    lists: listsQuery.data ?? [],
    isLoading: contactsQuery.isLoading,
    listsLoading: listsQuery.isLoading,
    addContact,
    updateContact,
    deleteContact,
    addList,
    importContacts,
    refetch: contactsQuery.refetch,
  };
}

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { avisarErro } from "@/lib/erros";
import type { Json } from "@/integrations/supabase/types";

export interface Flow {
  id: string;
  name: string;
  description: string;
  trigger_type: string;
  trigger_config: Json;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface FlowNode {
  id: string;
  flow_id: string;
  type: string;
  position_x: number;
  position_y: number;
  config: Json;
  created_at: string;
}

export interface FlowEdge {
  id: string;
  flow_id: string;
  source_node_id: string;
  source_handle: string;
  target_node_id: string;
  created_at: string;
}

export function useFlows() {
  return useQuery({
    queryKey: ["flows"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("flows")
        .select("*")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data as Flow[];
    },
  });
}

export function useFlow(id: string | undefined) {
  return useQuery({
    queryKey: ["flows", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("flows")
        .select("*")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data as Flow;
    },
  });
}

export function useFlowNodes(flowId: string | undefined) {
  return useQuery({
    queryKey: ["flow_nodes", flowId],
    enabled: !!flowId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("flow_nodes")
        .select("*")
        .eq("flow_id", flowId!);
      if (error) throw error;
      return data as FlowNode[];
    },
  });
}

export function useFlowEdges(flowId: string | undefined) {
  return useQuery({
    queryKey: ["flow_edges", flowId],
    enabled: !!flowId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("flow_edges")
        .select("*")
        .eq("flow_id", flowId!);
      if (error) throw error;
      return data as FlowEdge[];
    },
  });
}

export function useCreateFlow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (flow: { name: string; description?: string; trigger_type?: string }) => {
      const { data, error } = await supabase
        .from("flows")
        .insert(flow)
        .select()
        .single();
      if (error) throw error;
      return data as Flow;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["flows"] });
      toast.success("Fluxo criado com sucesso");
    },
    onError: (e: Error) => avisarErro("Não foi possível criar o fluxo.", e),
  });
}

export function useUpdateFlow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Flow> & { id: string }) => {
      const { error } = await supabase
        .from("flows")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["flows"] });
    },
  });
}

export function useDeleteFlow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("flows").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["flows"] });
      toast.success("Fluxo excluído");
    },
    onError: (e: Error) => avisarErro("Não foi possível excluir o fluxo.", e),
  });
}

export function useResetFlowExecutions() {
  return useMutation({
    mutationFn: async (flowId: string) => {
      // Delete execution logs first (FK dependency)
      // Cada passo checa o erro: antes a tela dizia "resetadas" mesmo quando nada saía.
      const { data: execs, error: selErr } = await supabase
        .from("flow_executions")
        .select("id")
        .eq("flow_id", flowId);
      if (selErr) throw selErr;

      if (execs && execs.length > 0) {
        const execIds = execs.map((e) => e.id);
        for (let i = 0; i < execIds.length; i += 200) {
          const { error } = await supabase.from("flow_execution_logs").delete().in("execution_id", execIds.slice(i, i + 200));
          if (error) throw error;
        }
        const { error } = await supabase.from("flow_executions").delete().eq("flow_id", flowId);
        if (error) throw error;
      }

      // Also clean dedup entries for this flow
      const { error: dedupErr } = await supabase.from("webhook_message_dedup").delete().eq("flow_id", flowId);
      if (dedupErr) throw dedupErr;
    },
    onSuccess: () => toast.success("Execuções resetadas! O fluxo pode ser testado novamente."),
    onError: (e: Error) => avisarErro("Não foi possível reiniciar as execuções.", e),
  });
}

async function apagarForaDaLista(tabela: "flow_edges" | "flow_nodes", flowId: string, ids: string[]) {
  let consulta = supabase.from(tabela).delete().eq("flow_id", flowId);
  if (ids.length > 0) consulta = consulta.not("id", "in", `(${ids.join(",")})`);
  const { error } = await consulta;
  if (error) throw error;
}

export function useSaveFlowCanvas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      flowId,
      nodes,
      edges,
    }: {
      flowId: string;
      nodes: { id: string; type: string; position_x: number; position_y: number; config: Json }[];
      edges: { id: string; source_node_id: string; source_handle: string; target_node_id: string }[];
    }) => {
      // Upsert pelo id e apaga só o que saiu do canvas. Apagar tudo e reinserir
      // zerava (ON DELETE SET NULL) a posição de quem estava no meio do fluxo,
      // e essa execução parava para sempre.
      if (nodes.length > 0) {
        const { error: nErr } = await supabase
          .from("flow_nodes")
          .upsert(nodes.map((n) => ({ ...n, flow_id: flowId })));
        if (nErr) throw nErr;
      }

      await apagarForaDaLista("flow_edges", flowId, edges.map((e) => e.id));
      if (edges.length > 0) {
        const { error: eErr } = await supabase
          .from("flow_edges")
          .upsert(edges.map((e) => ({ ...e, flow_id: flowId })));
        if (eErr) throw eErr;
      }
      await apagarForaDaLista("flow_nodes", flowId, nodes.map((n) => n.id));

      await supabase
        .from("flows")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", flowId);
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["flow_nodes", vars.flowId] });
      qc.invalidateQueries({ queryKey: ["flow_edges", vars.flowId] });
      toast.success("Fluxo salvo");
    },
    onError: (e: Error) => avisarErro("Não foi possível salvar o fluxo.", e),
  });
}

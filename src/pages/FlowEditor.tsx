import { useParams, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  SelectionMode,
  ConnectionLineType,
  type Connection,
  type Node,
  type Edge,
  type OnConnectEnd,
  type ReactFlowInstance,
  Panel,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ArrowLeft, Save, Play, Pause, RotateCcw, Undo2, Redo2, CircleHelp } from "lucide-react";
import { useFlow, useFlowNodes, useFlowEdges, useSaveFlowCanvas, useUpdateFlow, useResetFlowExecutions, type Flow } from "@/hooks/useFlows";
import { Input } from "@/components/ui/input";
import FlowNodeCard from "@/components/flow/FlowNodeCard";
import InsertableEdge from "@/components/flow/InsertableEdge";
import FlowNodeConfigPanel from "@/components/flow/FlowNodeConfigPanel";
import HelperLines from "@/components/flow/HelperLines";
import { useHelperLines } from "@/components/flow/useHelperLines";
import { useUndoRedo } from "@/components/flow/useUndoRedo";
import NodeContextMenu from "@/components/flow/NodeContextMenu";
import EdgeContextMenu from "@/components/flow/EdgeContextMenu";
import InsertNodeMenu from "@/components/flow/InsertNodeMenu";
import FlowTour, { tourDoFluxoVisto } from "@/components/flow/FlowTour";
import PaletaDeCards, { ARRASTO_DE_CARD } from "@/components/flow/PaletaDeCards";
import { CARD_INICIO, TIPOS_DE_CARD, configInicial, saidasDoCard, type ConfigDoCard, type DadosDoCard } from "@/components/flow/tiposDeCard";
import { toast } from "sonner";

// No meio de uma ligação só cabe card com saída: o Fim não continua.
const CARDS_COM_SAIDA = TIPOS_DE_CARD.filter((t) => saidasDoCard(t.type, configInicial(t.type)).length > 0);

// Todo tipo de card usa o mesmo componente; o visual sai de tiposDeCard.
const customNodeTypes = Object.fromEntries(
  [CARD_INICIO, ...TIPOS_DE_CARD].map((t) => [t.type, FlowNodeCard]),
);

export default function FlowEditor() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: flow } = useFlow(id);
  const { data: dbNodes } = useFlowNodes(id);
  const { data: dbEdges } = useFlowEdges(id);
  const saveCanvas = useSaveFlowCanvas();
  const updateFlow = useUpdateFlow();
  const resetExecutions = useResetFlowExecutions();

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [flowName, setFlowName] = useState("");
  const [loaded, setLoaded] = useState(false);
  const { helperLineH, helperLineV, applyChangesWithSnap } = useHelperLines();
  const { takeSnapshot, undo, redo, canUndo, canRedo } = useUndoRedo();
  const clipboardRef = useRef<{ nodes: Node[]; edges: Edge[] } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null);
  const [edgeContextMenu, setEdgeContextMenu] = useState<{ edgeId: string; x: number; y: number } | null>(null);
  const [insertNodeMenu, setInsertNodeMenu] = useState<{ edgeId: string; x: number; y: number; position: { x: number; y: number } } | null>(null);
  const [proximoMenu, setProximoMenu] = useState<{ source: string; sourceHandle: string | null; x: number; y: number } | null>(null);
  const [rf, setRf] = useState<ReactFlowInstance | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [tourAberto, setTourAberto] = useState(() => !tourDoFluxoVisto());

  // Load from DB
  useEffect(() => {
    if (loaded) return;
    if (!dbNodes || !dbEdges) return;

    const hasNodes = dbNodes.length > 0;

    const rfNodes: Node[] = hasNodes
      ? dbNodes.map((n) => ({
          id: n.id,
          type: n.type,
          position: { x: n.position_x, y: n.position_y },
          data: { config: n.config, type: n.type, flowId: id },
        }))
      : [
          {
            id: crypto.randomUUID(),
            type: "trigger",
            position: { x: 400, y: 80 },
            data: { config: { label: "Início do fluxo" }, type: "trigger", flowId: id },
          },
        ];

    const rfEdges: Edge[] = dbEdges.map((e) => ({
      id: e.id,
      source: e.source_node_id,
      sourceHandle: e.source_handle || undefined,
      target: e.target_node_id,
      markerEnd: { type: MarkerType.ArrowClosed },
      style: { strokeWidth: 2 },
      
    }));

    setNodes(rfNodes);
    setEdges(rfEdges);
    setLoaded(true);
  }, [dbNodes, dbEdges, loaded]);

  useEffect(() => {
    if (flow) setFlowName(flow.name);
  }, [flow]);

  const wouldCreateCycle = useCallback((connection: Connection) => {
    const target = connection.target;
    const source = connection.source;
    if (!target || !source) return false;

    // BFS from target following existing edges to see if we can reach source
    const visited = new Set<string>();
    const queue = [target];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === source) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const edge of edges) {
        if (edge.source === current) {
          queue.push(edge.target);
        }
      }
    }
    return false;
  }, [edges]);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (wouldCreateCycle(connection)) {
        toast.error("Conexão bloqueada: criaria um ciclo no fluxo");
        return;
      }
      takeSnapshot(nodes, edges);
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: crypto.randomUUID(),
            markerEnd: { type: MarkerType.ArrowClosed },
            style: { strokeWidth: 2 },
          },
          eds
        )
      );
    },
    [setEdges, takeSnapshot, nodes, edges, wouldCreateCycle]
  );

  // Soltar a linha de uma ponta fora de outro card abre a lista; o card escolhido nasce ali, já ligado.
  const onConnectEnd: OnConnectEnd = useCallback((event, conn) => {
    if (conn.isValid || conn.fromHandle?.type !== "source" || !conn.fromNode) return;
    const { clientX, clientY } = "changedTouches" in event ? event.changedTouches[0] : event;
    setProximoMenu({ source: conn.fromNode.id, sourceHandle: conn.fromHandle.id ?? null, x: clientX, y: clientY });
  }, []);

  const handleAddNext = useCallback((type: string) => {
    if (!proximoMenu || !rf) return;
    takeSnapshot(nodes, edges);
    const pos = rf.screenToFlowPosition({ x: proximoMenu.x, y: proximoMenu.y });
    const newNodeId = crypto.randomUUID();
    setNodes((nds) => [
      ...nds,
      { id: newNodeId, type, position: { x: pos.x - 110, y: pos.y }, data: { config: configInicial(type), type, flowId: id } },
    ]);
    setEdges((eds) => [
      ...eds,
      {
        id: crypto.randomUUID(),
        source: proximoMenu.source,
        sourceHandle: proximoMenu.sourceHandle ?? undefined,
        target: newNodeId,
        markerEnd: { type: MarkerType.ArrowClosed },
        style: { strokeWidth: 2 },
      },
    ]);
    setProximoMenu(null);
  }, [proximoMenu, rf, takeSnapshot, nodes, edges, setNodes, setEdges, id]);

  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedNode(node);
  }, []);

  const onBeforeDelete = useCallback(async ({ nodes: nodesToDelete }: { nodes: Node[]; edges: Edge[] }) => {
    const hasTrigger = nodesToDelete.some((n) => n.type === "trigger");
    if (hasTrigger) {
      toast.error("O node de Início não pode ser excluído");
      return false;
    }
    return true;
  }, []);

  const onPaneClick = useCallback(() => {
    setSelectedNode(null);
    setContextMenu(null);
    setEdgeContextMenu(null);
    setInsertNodeMenu(null);
    setProximoMenu(null);
  }, []);

  // Listen for custom events from InsertableEdge
  useEffect(() => {
    const onInsert = (e: Event) => {
      const { edgeId, clientX, clientY } = (e as CustomEvent).detail;
      setInsertNodeMenu({
        edgeId,
        x: clientX,
        y: clientY,
        position: { x: 0, y: 0 }, // will compute from nodes
      });
    };
    const onCtx = (e: Event) => {
      const { edgeId, clientX, clientY } = (e as CustomEvent).detail;
      setEdgeContextMenu({ edgeId, x: clientX, y: clientY });
    };
    window.addEventListener("flow-edge-insert", onInsert);
    window.addEventListener("flow-edge-context", onCtx);
    return () => {
      window.removeEventListener("flow-edge-insert", onInsert);
      window.removeEventListener("flow-edge-context", onCtx);
    };
  }, []);


  const handleDeleteEdge = useCallback((edgeId: string) => {
    takeSnapshot(nodes, edges);
    setEdges((eds) => eds.filter((e) => e.id !== edgeId));
  }, [takeSnapshot, nodes, edges, setEdges]);

  const handleInsertNodeBetween = useCallback((type: string) => {
    if (!insertNodeMenu) return;
    const edge = edges.find((e) => e.id === insertNodeMenu.edgeId);
    if (!edge) return;

    takeSnapshot(nodes, edges);

    // Find source and target node positions to place new node in between
    const sourceNode = nodes.find((n) => n.id === edge.source);
    const targetNode = nodes.find((n) => n.id === edge.target);
    const midX = sourceNode && targetNode
      ? (sourceNode.position.x + targetNode.position.x) / 2
      : insertNodeMenu.position.x;
    const midY = sourceNode && targetNode
      ? (sourceNode.position.y + targetNode.position.y) / 2
      : insertNodeMenu.position.y;

    const newNodeId = crypto.randomUUID();
    const newNode: Node = {
      id: newNodeId,
      type,
      position: { x: midX, y: midY },
      data: { config: configInicial(type), type, flowId: id },
    };

    // Remove old edge, add two new edges
    const newEdge1: Edge = {
      id: crypto.randomUUID(),
      source: edge.source,
      sourceHandle: edge.sourceHandle || undefined,
      target: newNodeId,
      markerEnd: { type: MarkerType.ArrowClosed },
      style: { strokeWidth: 2 },
    };
    // Sai pela primeira ponta do card novo (na Condição, "Sim"): sem o id, o executor não acha a ligação.
    const newEdge2: Edge = {
      id: crypto.randomUUID(),
      source: newNodeId,
      sourceHandle: saidasDoCard(type, configInicial(type))[0]?.id,
      target: edge.target,
      markerEnd: { type: MarkerType.ArrowClosed },
      style: { strokeWidth: 2 },
    };

    setNodes((nds) => [...nds, newNode]);
    setEdges((eds) => [
      ...eds.filter((e) => e.id !== edge.id),
      newEdge1,
      newEdge2,
    ]);

    setInsertNodeMenu(null);
    toast.success("Node inserido");
  }, [insertNodeMenu, edges, nodes, takeSnapshot, setNodes, setEdges, id]);

  const onNodeContextMenu = useCallback((e: React.MouseEvent, node: Node) => {
    e.preventDefault();
    setContextMenu({ nodeId: node.id, x: e.clientX, y: e.clientY });
  }, []);

  const handleContextCopy = useCallback((nodeId: string) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    clipboardRef.current = {
      nodes: [JSON.parse(JSON.stringify(node))],
      edges: [],
    };
    toast.success("Node copiado");
  }, [nodes]);

  const handleContextDuplicate = useCallback((nodeId: string) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    takeSnapshot(nodes, edges);
    const newId = crypto.randomUUID();
    const newNode: Node = {
      ...JSON.parse(JSON.stringify(node)),
      id: newId,
      position: { x: node.position.x + 50, y: node.position.y + 50 },
      selected: false,
      data: { ...node.data, flowId: id },
    };
    setNodes((nds) => [...nds, newNode]);
    toast.success("Node duplicado");
  }, [nodes, edges, takeSnapshot, setNodes, id]);

  const handleContextRename = useCallback((nodeId: string, newLabel: string) => {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === nodeId
          ? { ...n, data: { ...n.data, config: { ...(n.data as DadosDoCard).config, label: newLabel } } }
          : n
      )
    );
    setSelectedNode((prev) =>
      prev && prev.id === nodeId
        ? { ...prev, data: { ...prev.data, config: { ...(prev.data as DadosDoCard).config, label: newLabel } } }
        : prev
    );
  }, [setNodes]);

  // Delete selected nodes/edges with Delete/Backspace key - handled by React Flow's deleteKeyCode

  // Sem posição (clique no painel), o card nasce no meio da área visível.
  const handleAddNode = (type: string, ponto?: { x: number; y: number }) => {
    const r = canvasRef.current?.getBoundingClientRect();
    const tela = ponto ?? (r && { x: r.left + r.width / 2, y: r.top + r.height / 3 });
    const pos = rf && tela ? rf.screenToFlowPosition(tela) : { x: 510, y: (nodes.length + 1) * 150 };
    takeSnapshot(nodes, edges);
    const newNode: Node = {
      id: crypto.randomUUID(),
      type,
      position: { x: pos.x - 110, y: pos.y },
      data: { config: configInicial(type), type, flowId: id },
    };
    setNodes((nds) => [...nds, newNode]);
  };

  const handleUpdateNodeConfig = (nodeId: string, config: ConfigDoCard) => {
    // Caminho removido no Randomizador ou na Multicondição leva junto a ligação que saía dele.
    const tipo = nodes.find((n) => n.id === nodeId)?.type;
    if (tipo === "randomizer" || tipo === "switch") {
      const pontas = new Set(saidasDoCard(tipo, config).map((s) => s.id));
      setEdges((eds) => eds.filter((e) => e.source !== nodeId || pontas.has(e.sourceHandle ?? undefined)));
    }
    setNodes((nds) =>
      nds.map((n) =>
        n.id === nodeId ? { ...n, data: { ...n.data, config } } : n
      )
    );
    setSelectedNode((prev) =>
      prev && prev.id === nodeId ? { ...prev, data: { ...prev.data, config } } : prev
    );
  };

  const handleDeleteNode = (nodeId: string) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (node?.type === "trigger") {
      toast.error("O node de Início não pode ser excluído");
      return;
    }
    takeSnapshot(nodes, edges);
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    if (selectedNode?.id === nodeId) setSelectedNode(null);
  };

  const handleSave = async () => {
    if (!id) return;

    // Sync trigger_type from trigger node config to flows table
    const triggerNode = nodes.find((n) => n.type === "trigger");
    const triggerConfig: ConfigDoCard = (triggerNode?.data as DadosDoCard)?.config || {};
    const updates: Partial<Flow> = {};
    if (flowName !== flow?.name) updates.name = flowName;
    if (triggerConfig.trigger_type && triggerConfig.trigger_type !== flow?.trigger_type) {
      updates.trigger_type = triggerConfig.trigger_type;
    }
    updates.trigger_config = triggerConfig;
    if (Object.keys(updates).length > 0) {
      updateFlow.mutate({ id, ...updates });
    }

    await saveCanvas.mutateAsync({
      flowId: id,
      nodes: nodes.map((n) => ({
        id: n.id,
        type: n.type || "message",
        position_x: n.position.x,
        position_y: n.position.y,
        config: (n.data as DadosDoCard).config || {},
      })),
      edges: edges.map((e) => ({
        id: e.id,
        source_node_id: e.source,
        source_handle: e.sourceHandle || null,
        target_node_id: e.target,
      })),
    });
  };

  const nodeTypes = useMemo(() => customNodeTypes, []);
  const edgeTypes = useMemo(() => ({ default: InsertableEdge }), []);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Skip if user is typing in an input
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo(nodes, edges, setNodes, setEdges);
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        redo(nodes, edges, setNodes, setEdges);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "c") {
        const selectedNodes = nodes.filter((n) => n.selected);
        if (selectedNodes.length === 0) return;
        const selectedIds = new Set(selectedNodes.map((n) => n.id));
        const selectedEdges = edges.filter((e) => selectedIds.has(e.source) && selectedIds.has(e.target));
        clipboardRef.current = {
          nodes: JSON.parse(JSON.stringify(selectedNodes)),
          edges: JSON.parse(JSON.stringify(selectedEdges)),
        };
        toast.success(`${selectedNodes.length} node(s) copiado(s)`);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "v") {
        if (!clipboardRef.current || clipboardRef.current.nodes.length === 0) return;
        e.preventDefault();
        takeSnapshot(nodes, edges);

        const idMap = new Map<string, string>();
        const offset = 50;

        const newNodes = clipboardRef.current.nodes.map((n) => {
          const newId = crypto.randomUUID();
          idMap.set(n.id, newId);
          return {
            ...n,
            id: newId,
            position: { x: n.position.x + offset, y: n.position.y + offset },
            selected: true,
            data: { ...n.data, flowId: id },
          };
        });

        const newEdges = clipboardRef.current.edges
          .filter((e) => idMap.has(e.source) && idMap.has(e.target))
          .map((e) => ({
            ...e,
            id: crypto.randomUUID(),
            source: idMap.get(e.source)!,
            target: idMap.get(e.target)!,
            selected: false,
          }));

        // Deselect existing nodes
        setNodes((nds) => [
          ...nds.map((n) => ({ ...n, selected: false })),
          ...newNodes,
        ]);
        setEdges((eds) => [...eds, ...newEdges]);

        // Shift clipboard offset for subsequent pastes
        clipboardRef.current.nodes = clipboardRef.current.nodes.map((n) => ({
          ...n,
          position: { x: n.position.x + offset, y: n.position.y + offset },
        }));

        toast.success(`${newNodes.length} node(s) colado(s)`);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [nodes, edges, undo, redo, setNodes, setEdges, takeSnapshot, id]);

  // Snapshot on node drag start
  const onNodeDragStart = useCallback(() => {
    takeSnapshot(nodes, edges);
  }, [takeSnapshot, nodes, edges]);

  return (
    <div className="h-[calc(100dvh-3.5rem)] md:h-screen flex flex-col">
      {/* Ferramenta de canvas: sem PageTitle (exceção do DS, como o modo TV); o h1 fica para leitor de tela. */}
      <h1 className="sr-only">Editor do fluxo {flowName}</h1>
      <div className="h-14 border-b bg-[var(--via-surface)] flex items-center gap-3 px-4 shrink-0 z-10">
        <Button variant="ghost" size="icon" aria-label="Voltar para fluxos" onClick={() => navigate("/flows")}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <Input
          value={flowName}
          onChange={(e) => setFlowName(e.target.value)}
          aria-label="Nome do fluxo"
          className="max-w-[240px] h-8 font-medium"
        />
        {flow && (
          <Badge variant={flow.status === "active" ? "default" : "secondary"}>
            {flow.status === "active" ? "Ativo" : "Rascunho"}
          </Badge>
        )}
        <div className="flex items-center gap-1 mr-2">
          <Button
            variant="ghost"
            size="icon" aria-label="Desfazer"
            onClick={() => undo(nodes, edges, setNodes, setEdges)}
            disabled={!canUndo}
            title="Desfazer (Ctrl+Z)"
            className="h-8 w-8"
          >
            <Undo2 className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon" aria-label="Refazer"
            onClick={() => redo(nodes, edges, setNodes, setEdges)}
            disabled={!canRedo}
            title="Refazer (Ctrl+Y)"
            className="h-8 w-8"
          >
            <Redo2 className="w-4 h-4" />
          </Button>
        </div>
        <div className="flex-1" />
        {flow && (
          <div data-tour="ativar" className="flex items-center gap-1">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Dicas para ativar o fluxo" className="h-8 w-8">
                  <CircleHelp className="w-4 h-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-3 text-sm">
                <p className="font-semibold">Antes de ativar</p>
                <ul className="list-disc pl-4 space-y-1.5 text-muted-foreground">
                  <li>Clique em <strong className="font-medium text-foreground">Salvar</strong> primeiro: o fluxo ativo roda a última versão salva.</li>
                  <li>Ativo, o fluxo começa sozinho para cada contato que bater com o gatilho do card Início. O mesmo contato não entra duas vezes ao mesmo tempo.</li>
                  <li>Para testar, ligue o <strong className="font-medium text-foreground">Modo de teste</strong> no Início: só o seu número dispara o fluxo.</li>
                  <li>Fora da janela de 24 h, só Mensagem com template aprovado chega.</li>
                  <li>Para mover a tela, segure Espaço, Cmd ou Ctrl e arraste, ou use o botão do meio do mouse.</li>
                  <li>Desativar só barra quem ainda não entrou: quem já está no fluxo segue até o fim. <strong className="font-medium text-foreground">Resetar</strong> apaga as execuções para testar de novo.</li>
                </ul>
                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setTourAberto(true)}>
                  Ver o tour do editor de novo
                </Button>
              </PopoverContent>
            </Popover>
            <Button
              variant={flow.status === "active" ? "outline" : "default"}
              size="sm"
              onClick={() => {
                const newStatus = flow.status === "active" ? "draft" : "active";
                updateFlow.mutate({ id: id!, status: newStatus }, {
                  onSuccess: () => toast.success(newStatus === "active" ? "Fluxo ativado" : "Fluxo desativado"),
                });
              }}
              disabled={updateFlow.isPending}
              className="gap-2"
            >
              {flow.status === "active" ? (
                <><Pause className="w-4 h-4" />Desativar</>
              ) : (
                <><Play className="w-4 h-4" />Ativar</>
              )}
            </Button>
          </div>
        )}
        <Button
          onClick={() => id && resetExecutions.mutate(id)}
          disabled={resetExecutions.isPending}
          size="sm"
          variant="outline"
          className="gap-2"
          title="Resetar todas as execuções deste fluxo para testes"
        >
          <RotateCcw className="w-4 h-4" />
          {resetExecutions.isPending ? "Resetando..." : "Resetar"}
        </Button>
        <Button onClick={handleSave} disabled={saveCanvas.isPending} size="sm" variant="outline">
          <Save className="w-4 h-4 mr-2" />
          {saveCanvas.isPending ? "Salvando..." : "Salvar fluxo"}
        </Button>
      </div>

      <div className="flex-1 flex overflow-hidden relative">

        {/* Canvas */}
        <div
          ref={canvasRef}
          className="flex-1 relative"
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(ARRASTO_DE_CARD)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }}
          onDrop={(e) => {
            const type = e.dataTransfer.getData(ARRASTO_DE_CARD);
            if (!type) return;
            e.preventDefault();
            handleAddNode(type, { x: e.clientX, y: e.clientY });
          }}
        >
          <ReactFlow
            connectionLineType={ConnectionLineType.SmoothStep}
            nodes={nodes}
            edges={edges}
            onNodesChange={(changes) => setNodes((nds) => applyChangesWithSnap(changes, nds))}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            onInit={setRf}
            onNodeClick={onNodeClick}
            onNodeDragStart={onNodeDragStart}
            onPaneClick={onPaneClick}
            onNodeContextMenu={onNodeContextMenu}
            onBeforeDelete={onBeforeDelete}
            edgeTypes={edgeTypes}
            nodeTypes={nodeTypes}
            deleteKeyCode={["Delete", "Backspace"]}
            panOnDrag={[1]}
            // Segurar Espaço, Cmd ou Ctrl e arrastar move a tela; sem tecla, arrastar seleciona.
            panActivationKeyCode={["Space", "Meta", "Control"]}
            selectionOnDrag
            selectionMode={SelectionMode.Partial}
            fitView
            defaultEdgeOptions={{
              markerEnd: { type: MarkerType.ArrowClosed },
              style: { strokeWidth: 2 },
            }}
          >
            <Background gap={20} size={1} />
            <Controls />
            <MiniMap
              nodeStrokeWidth={3}
              className="!bg-background !border-border"
              maskColor="hsl(var(--muted) / 0.7)"
            />
            <HelperLines horizontal={helperLineH} vertical={helperLineV} />
          </ReactFlow>

        </div>

        {/* Config Panel */}
        {selectedNode && (
          <FlowNodeConfigPanel
            node={selectedNode}
            allNodes={nodes}
            onUpdate={handleUpdateNodeConfig}
            onDelete={handleDeleteNode}
            onClose={() => setSelectedNode(null)}
          />
        )}

        <PaletaDeCards onAdicionar={handleAddNode} />
      </div>

      {/* Context Menu */}
      {contextMenu && (() => {
        const node = nodes.find((n) => n.id === contextMenu.nodeId);
        const label = (node?.data as DadosDoCard)?.config?.label || "";
        return (
          <NodeContextMenu
            nodeId={contextMenu.nodeId}
            nodeLabel={label}
            x={contextMenu.x}
            y={contextMenu.y}
            onCopy={handleContextCopy}
            onDuplicate={handleContextDuplicate}
            onRename={handleContextRename}
            onClose={() => setContextMenu(null)}
          />
        );
      })()}

      {/* Edge Context Menu */}
      {edgeContextMenu && (
        <EdgeContextMenu
          edgeId={edgeContextMenu.edgeId}
          x={edgeContextMenu.x}
          y={edgeContextMenu.y}
          onDelete={handleDeleteEdge}
          onClose={() => setEdgeContextMenu(null)}
        />
      )}

      {/* Insert Node Menu */}
      {insertNodeMenu && (
        <InsertNodeMenu
          x={insertNodeMenu.x}
          y={insertNodeMenu.y}
          onSelect={handleInsertNodeBetween}
          onClose={() => setInsertNodeMenu(null)}
          tipos={CARDS_COM_SAIDA}
        />
      )}

      {proximoMenu && (
        <InsertNodeMenu
          x={proximoMenu.x}
          y={proximoMenu.y}
          titulo="Próximo passo"
          onSelect={handleAddNext}
          onClose={() => setProximoMenu(null)}
        />
      )}

      {loaded && tourAberto && <FlowTour onClose={() => setTourAberto(false)} />}
    </div>
  );
}

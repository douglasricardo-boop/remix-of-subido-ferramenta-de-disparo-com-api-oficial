import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { GitBranch, Upload, LayoutDashboard, Megaphone, Users, FileText, Smartphone, KeyRound, CircleHelp, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/layout/PageTitle";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { flowsGuide } from "@/data/help/flows-guide";
import { csvImportGuide } from "@/data/help/csv-import-guide";
import { dashboardGuide } from "@/data/help/dashboard-guide";
import { campaignsGuide } from "@/data/help/campaigns-guide";
import { contactsGuide } from "@/data/help/contacts-guide";
import { templatesGuide } from "@/data/help/templates-guide";

import { instancesGuide } from "@/data/help/instances-guide";
import { metaSetupGuide } from "@/data/help/meta-setup-guide";
import { faq } from "@/data/help/faq";

interface GuideItem {
  id: string;
  label: string;
  icon: React.ElementType;
  content: string;
}

const guides: GuideItem[] = [
  { id: "faq", label: "Perguntas frequentes", icon: CircleHelp, content: faq },
  { id: "meta-setup", label: "Conectar a API Oficial da Meta", icon: KeyRound, content: metaSetupGuide },
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, content: dashboardGuide },
  { id: "campaigns", label: "Campanhas", icon: Megaphone, content: campaignsGuide },
  { id: "contacts", label: "Contatos", icon: Users, content: contactsGuide },
  { id: "csv-import", label: "Importação CSV", icon: Upload, content: csvImportGuide },
  { id: "templates", label: "Templates", icon: FileText, content: templatesGuide },
  { id: "flows", label: "Construtor de fluxos", icon: GitBranch, content: flowsGuide },
  
  { id: "instances", label: "Canais de WhatsApp", icon: Smartphone, content: instancesGuide },
];

// Busca sem diferenciar acento nem caixa: "importacao" acha "Importação".
const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function Help() {
  const [searchParams] = useSearchParams();
  const guideParam = searchParams.get("guide");
  const initialGuide = guides.find((g) => g.id === guideParam)?.id || guides[0].id;
  const [activeGuide, setActiveGuide] = useState(initialGuide);

  useEffect(() => {
    if (guideParam && guides.some((g) => g.id === guideParam)) {
      setActiveGuide(guideParam);
    }
  }, [guideParam]);
  const [busca, setBusca] = useState("");
  const visiveis = guides.filter((g) => normalizar(g.label + " " + g.content).includes(normalizar(busca.trim())));
  const current = visiveis.find((g) => g.id === activeGuide) ?? visiveis[0];

  return (
    <div className="mx-auto max-w-5xl">
      <PageTitle
        eyebrow="Conta"
        title="Ajuda"
        description="Como conectar o número, montar campanhas e fluxos, e as dúvidas mais comuns."
      />

      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar na ajuda: webhook, template, importar planilha…"
          aria-label="Buscar na ajuda"
          className="pl-10"
        />
      </div>

      <div className="flex flex-col gap-6 items-start md:flex-row">
        {/* Sumário dos guias */}
        <Card className="w-full shrink-0 md:w-[240px]">
          <CardContent className="p-2">
            <p className="px-3 py-2 text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
              Guias
            </p>
            {visiveis.length === 0 && (
              <p className="px-3 py-2 text-sm text-muted-foreground">Nada com "{busca}". Tente outra palavra.</p>
            )}
            {visiveis.map((guide) => (
              <button
                key={guide.id}
                onClick={() => setActiveGuide(guide.id)}
                className={cn(
                  "w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors text-left",
                  current?.id === guide.id
                    ? "bg-[var(--via-navy-06)] text-[var(--via-text-primary)] font-medium"
                    : "text-muted-foreground hover:bg-[var(--via-navy-04)] hover:text-foreground"
                )}
              >
                <guide.icon className="w-4 h-4 shrink-0" />
                {guide.label}
              </button>
            ))}
          </CardContent>
        </Card>

        {/* Conteúdo do guia */}
        {current && (
          <Card className="w-full flex-1 min-w-0">
            <ScrollArea className="h-[calc(100vh-200px)]">
              <CardContent className="help-guide-content p-6 md:p-8">
                {/* O h1 da página é "Ajuda": o título de cada guia desce para h2. */}
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ h1: ({ node: _node, ...p }) => <h2 className="ds-guia-titulo" {...p} /> }}>
                  {current.content}
                </ReactMarkdown>
              </CardContent>
            </ScrollArea>
          </Card>
        )}
      </div>
    </div>
  );
}

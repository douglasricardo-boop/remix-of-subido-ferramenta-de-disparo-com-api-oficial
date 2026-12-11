import { useSearchParams } from "react-router-dom";
import { Activity, Coins, KeyRound, Smartphone, UserRound, Users } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { PageTitle } from "@/components/layout/PageTitle";
import { SettingsLayout, type Secao } from "@/components/patterns/Configuracoes";
import { useProgressoConfiguracao } from "@/components/OnboardingDialog";
import MinhaConta from "@/components/settings/MinhaConta";
import Equipe from "@/components/settings/Equipe";
import WhatsAppMeta from "@/components/settings/WhatsAppMeta";
import Sistema from "@/components/settings/Sistema";
import InteligenciaArtificial from "@/components/settings/InteligenciaArtificial";
import Precos from "@/components/settings/Precos";

type Aba = "conta" | "equipe" | "whatsapp" | "apis" | "precos" | "sistema";

const ABAS: (Secao<Aba> & { Componente: () => JSX.Element; soAdmin: boolean })[] = [
  { id: "conta", label: "Minha conta", hint: "Seu nome, foto e senha", icon: UserRound, Componente: MinhaConta, soAdmin: false },
  { id: "equipe", label: "Equipe", hint: "Quem acessa e com que papel", icon: Users, Componente: Equipe, soAdmin: true },
  { id: "whatsapp", label: "WhatsApp e Meta", hint: "Números conectados e o recebimento", icon: Smartphone, Componente: WhatsAppMeta, soAdmin: false },
  { id: "apis", label: "APIs", hint: "IA dos fluxos e voz da ElevenLabs", icon: KeyRound, Componente: InteligenciaArtificial, soAdmin: true },
  { id: "precos", label: "Preços", hint: "Custo por mensagem da Meta e por modelo de IA", icon: Coins, Componente: Precos, soAdmin: true },
  { id: "sistema", label: "Sistema", hint: "Agendador e configuração inicial", icon: Activity, Componente: Sistema, soAdmin: true },
];

export default function Settings() {
  const { ehAdmin } = useAuth();
  const { passos } = useProgressoConfiguracao(ehAdmin);
  const [params, setParams] = useSearchParams();
  // A pendência aparece escrita na seção, no lugar da linha de apoio ("Falta a chave de IA").
  const falta = (id: string) => ehAdmin && passos.find((p) => p.id === id)?.pronto === false;
  const abas = ABAS.filter((a) => ehAdmin || !a.soAdmin).map((a) => ({
    ...a,
    pendencia:
      a.id === "whatsapp" && falta("canal") ? "Falta conectar um número"
        : a.id === "apis" && falta("ia") ? "Falta a chave de IA"
          : undefined,
  }));
  // A aba fica na URL: dá para mandar o link direto para "?aba=whatsapp".
  const aba = abas.find((a) => a.id === params.get("aba"))?.id ?? "conta";
  const { Componente } = abas.find((a) => a.id === aba)!;

  return (
    <div className="mx-auto max-w-5xl">
      <PageTitle
        eyebrow="Conta"
        title="Configurações"
        description="Sua conta, a equipe, os números de WhatsApp, as APIs, os preços e a saúde da instalação."
      />
      <SettingsLayout secoes={abas} ativa={aba} onTrocar={(v) => setParams({ aba: v }, { replace: true })}>
        <Componente />
      </SettingsLayout>
    </div>
  );
}

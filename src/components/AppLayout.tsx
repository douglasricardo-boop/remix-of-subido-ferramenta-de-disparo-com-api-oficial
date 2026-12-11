import type { ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  LayoutDashboard, Users, Megaphone, FileText,
  Smartphone, GitBranch, HelpCircle, Settings, Gauge,
} from "lucide-react";
import { AppShell, type NavGroup } from "@/components/layout/AppShell";
import { useAuth } from "@/hooks/useAuth";
import { iniciais, useMeuPerfil } from "@/hooks/useMeuPerfil";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import OnboardingDialog from "./OnboardingDialog";

// Do dia a dia ao administrativo. O rótulo do grupo é o eyebrow do PageTitle de cada tela.
export const navGroups: NavGroup[] = [
  { label: "Painel", items: [{ to: "/", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Automação",
    items: [
      { to: "/campaigns", label: "Campanhas", icon: Megaphone },
      { to: "/messages", label: "Templates", icon: FileText },
      { to: "/flows", label: "Fluxos", icon: GitBranch },
      { to: "/dispatch", label: "Motor de disparo", icon: Gauge },
    ],
  },
  {
    label: "Cadastros",
    items: [
      { to: "/contacts", label: "Contatos", icon: Users },
      { to: "/instances", label: "Canais de WhatsApp", icon: Smartphone },
    ],
  },
  {
    label: "Conta",
    items: [
      { to: "/settings", label: "Configurações", icon: Settings },
      { to: "/help", label: "Ajuda", icon: HelpCircle },
    ],
  },
];

// O AppShell recebe o link do roteador; o Link do react-router aceita `To`, o shell só manda string.
function LinkDS(props: { to: string; className?: string; onClick?: () => void; children: ReactNode }) {
  return <Link {...props} />;
}

export default function AppLayout() {
  const { pathname } = useLocation();
  const { session, sair } = useAuth();
  const { data: perfil } = useMeuPerfil();
  const email = perfil?.email ?? session?.user.email ?? "";
  const nome = perfil?.full_name || email;
  // Criar/editar template é parte de Templates na navegação.
  const currentPath = pathname.startsWith("/templates") ? "/messages" : pathname;

  return (
    <AppShell
      produto="Disparos WhatsApp"
      groups={navGroups}
      currentPath={currentPath}
      linkAs={LinkDS}
      email={email}
      onSignOut={() => void sair()}
      // O editor de fluxo é um canvas: ocupa a área toda, sem o container das telas.
      fullBleed={/^\/flows\/[^/]+\/edit/.test(pathname)}
      perfil={
        // Foto e nome se editam em Configurações › Minha conta.
        <NavLink
          to="/settings?aba=conta"
          title={email}
          className="flex min-w-0 items-center gap-3 rounded-[var(--via-radius-md)] px-3 py-2 transition-colors hover:bg-sidebar-accent"
        >
          <Avatar className="h-8 w-8">
            <AvatarImage src={perfil?.avatar_url ?? undefined} alt="" className="object-cover" />
            <AvatarFallback>{iniciais(nome)}</AvatarFallback>
          </Avatar>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-sidebar-foreground">{nome}</span>
            {perfil?.full_name && <span className="block truncate text-[0.8125rem] text-sidebar-meta">{email}</span>}
          </span>
        </NavLink>
      }
    >
      <OnboardingDialog />
      <Outlet />
    </AppShell>
  );
}

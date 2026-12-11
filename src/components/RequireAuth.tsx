import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

/**
 * Portão do app. Sem sessão, ninguém passa — antes desta revisão o painel
 * inteiro abria para quem tivesse a URL.
 */
export default function RequireAuth() {
  const { carregando, session } = useAuth();
  const location = useLocation();

  if (carregando) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="sr-only">Carregando</span>
      </div>
    );
  }

  if (!session) return <Navigate to="/login" replace state={{ de: location.pathname }} />;

  return <Outlet />;
}

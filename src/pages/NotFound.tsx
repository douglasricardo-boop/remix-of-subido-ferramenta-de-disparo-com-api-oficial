import { useLocation, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { PalcoDisparos } from "@/components/auth/PalcoDisparos";

const NotFound = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <AuthShell
      produto="Disparos WhatsApp"
      palco={<PalcoDisparos />}
      eyebrow="Página não encontrada"
      title="Esta página não existe."
      lead="O endereço pode ter mudado ou estar incompleto."
    >
      <div className="lsf-in" style={{ "--i": 4 } as React.CSSProperties}>
        <button type="button" className="lsf-btn" onClick={() => navigate("/")}>
          Ir para o painel
        </button>
      </div>
    </AuthShell>
  );
};

export default NotFound;

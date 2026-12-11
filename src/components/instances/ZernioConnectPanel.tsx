import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { urlRetornoZernio, zernio } from '@/lib/zernio';
import { avisarErro } from '@/lib/erros';

/**
 * Conexão pela Zernio: a pessoa cola a API key da Zernio (vai para o Vault),
 * faz o login da Meta numa janela da Zernio e volta. Não precisa criar app nem
 * token de System User na Meta. Fluxo baseado em remix-of-remix-nina-zernio-99.
 */
export function ZernioConnectPanel({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ['zernio-status'],
    queryFn: () => zernio<{ hasKey: boolean }>({ action: 'status' }),
  });
  const [apiKey, setApiKey] = useState('');
  const [trocarChave, setTrocarChave] = useState(false);
  const [ocupado, setOcupado] = useState<null | 'chave' | 'conectar' | 'sync'>(null);

  const executar = async (etapa: 'chave' | 'conectar' | 'sync', acao: () => Promise<void>) => {
    setOcupado(etapa);
    try {
      await acao();
    } catch (e) {
      avisarErro('Não foi possível concluir na Zernio.', e);
    } finally {
      setOcupado(null);
    }
  };

  const salvarChave = () => executar('chave', async () => {
    await zernio({ action: 'save_key', apiKey: apiKey.trim() });
    setApiKey('');
    setTrocarChave(false);
    toast.success('Chave da Zernio guardada no Vault');
    await status.refetch();
  });

  const conectar = () => executar('conectar', async () => {
    const { authUrl } = await zernio<{ authUrl: string }>({ action: 'connect', redirectUrl: urlRetornoZernio() });
    window.open(authUrl, '_blank', 'noopener');
    toast.info('Faça o login da Meta na janela da Zernio. Depois volte aqui e clique em "Já conectei".');
  });

  const sincronizar = () => executar('sync', async () => {
    const { total } = await zernio<{ total: number }>({ action: 'sync' });
    await queryClient.invalidateQueries({ queryKey: ['whatsapp-instances'] });
    if (!total) {
      toast.info('Nenhum número conectado na Zernio ainda.');
      return;
    }
    toast.success(`${total} número(s) da Zernio sincronizado(s)`);
    onDone();
  });

  if (status.isLoading) {
    return <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>;
  }
  if (status.isError) {
    return <p className="text-sm text-destructive py-4">{(status.error as Error).message}</p>;
  }

  const pedirChave = !status.data?.hasKey || trocarChave;

  return (
    <div className="space-y-4 mt-2">
      {pedirChave ? (
        <div className="space-y-1.5">
          <Label htmlFor="zernio-key">API key da Zernio</Label>
          <ul className="list-disc pl-4 space-y-1 text-[0.8125rem] text-muted-foreground">
            <li>
              Entre na sua conta em{' '}
              <a href="https://zernio.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">zernio.com</a>
              {' '}(ou crie uma). A conta precisa do plano usage-based, que inclui WhatsApp e Inbox.
            </li>
            <li>
              Abra a página{' '}
              <a href="https://zernio.com/dashboard/api-keys" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">API Keys</a>
              {' '}do painel.
            </li>
            <li>Clique em <strong className="font-medium text-foreground">Create API key</strong>.</li>
            <li>Copie a chave na hora: ela começa com <code>sk_</code> e a Zernio só mostra uma vez.</li>
            <li>Cole aqui embaixo e clique em <strong className="font-medium text-foreground">Salvar</strong>. A chave fica guardada no Vault e não volta para a tela.</li>
          </ul>
          <div className="flex gap-2">
            <Input
              id="zernio-key"
              type="password"
              autoComplete="off"
              placeholder="sk_..."
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              disabled={!!ocupado}
            />
            <Button onClick={salvarChave} disabled={!apiKey.trim() || !!ocupado} className="gap-2 shrink-0">
              {ocupado === 'chave' ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              Salvar
            </Button>
          </div>
        </div>
      ) : (
        <>
          <ol className="space-y-3 text-sm">
            <li className="rounded-lg border p-3 space-y-2">
              <p className="font-medium">1. Conecte o número</p>
              <p className="text-[0.8125rem] text-muted-foreground">
                Abre uma janela da Zernio com o login da Meta. Ao conectar, a Zernio passa a receber
                as respostas e os status desse número e repassa para cá.
              </p>
              <Button onClick={conectar} disabled={!!ocupado} className="gap-2">
                {ocupado === 'conectar' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                Conectar WhatsApp pela Zernio
              </Button>
            </li>
            <li className="rounded-lg border p-3 space-y-2">
              <p className="font-medium">2. Traga o número para cá</p>
              <Button variant="outline" onClick={sincronizar} disabled={!!ocupado} className="gap-2">
                {ocupado === 'sync' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Já conectei — sincronizar
              </Button>
            </li>
          </ol>
          <button type="button" onClick={() => setTrocarChave(true)} className="text-[0.8125rem] text-muted-foreground underline-offset-4 hover:underline">
            Trocar a API key da Zernio
          </button>
        </>
      )}
    </div>
  );
}

import React, { useState } from 'react';
import { Loader2, CheckCircle, Check, ArrowRight, Smartphone, Eye, EyeOff } from 'lucide-react';
import { LogoDoCanal } from './LogoDoCanal';
import { invocar } from '@/lib/funcoes';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useQueryClient } from '@tanstack/react-query';
import { ZernioConnectPanel } from './ZernioConnectPanel';
import { MetaWebhookSetup } from './MetaWebhookSetup';
import { avisarErro } from '@/lib/erros';

interface AddInstanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Abre direto num dos caminhos (o onboarding já perguntou qual). */
  caminhoInicial?: 'meta' | 'zernio';
}

type Step = 'credentials' | 'saving' | 'connected';
/** Dois caminhos: credenciais da Meta direto, ou a Zernio fazendo a conexão. */
type Caminho = 'escolher' | 'meta' | 'zernio';

/** As duas formas de conectar o número; também no primeiro passo do onboarding. */
export function EscolherCaminho({ onEscolher }: { onEscolher: (caminho: 'meta' | 'zernio') => void }) {
  return (
    <div className="grid gap-3 mt-2">
      {/* Uma opção recomendada, primeiro e com contorno navy (Von Restorff): é o caminho mais curto. */}
      <button type="button" onClick={() => onEscolher('zernio')}
        className="flex items-start gap-3 rounded-[var(--via-radius-md)] border border-[var(--via-navy)] p-4 text-left shadow-[0_0_0_1px_var(--via-navy)_inset] transition-colors hover:bg-[var(--via-navy-02)]">
        <LogoDoCanal provedor="zernio" className="mt-0.5" />
        <div>
          <p className="text-sm font-medium text-foreground flex items-center gap-2">
            Pela Zernio
            <Badge className="bg-[var(--via-navy)] text-white hover:bg-[var(--via-navy)]">comece por aqui</Badge>
          </p>
          <p className="text-[0.8125rem] text-muted-foreground mt-0.5">Login da Meta numa janela da Zernio — sem criar app nem token na Meta.</p>
        </div>
      </button>
      <button type="button" onClick={() => onEscolher('meta')}
        className="flex items-start gap-3 rounded-[var(--via-radius-md)] border p-4 text-left transition-colors hover:border-[var(--via-navy-20)]">
        <LogoDoCanal provedor="official" className="mt-0.5" />
        <div>
          <p className="text-sm font-medium text-foreground">Credenciais da Meta</p>
          <p className="text-[0.8125rem] text-muted-foreground mt-0.5">WABA ID, Phone Number ID e token permanente de um System User.</p>
        </div>
      </button>
    </div>
  );
}

export function AddInstanceDialog({ open, onOpenChange, caminhoInicial }: AddInstanceDialogProps) {
  const queryClient = useQueryClient();
  const [caminho, setCaminho] = useState<Caminho>(caminhoInicial ?? 'escolher');
  const [step, setStep] = useState<Step>('credentials');
  const [name, setName] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [numero, setNumero] = useState<{ phone_number?: string; verified_name?: string; meta_connection_id?: string }>({});
  const [isDefault, setIsDefault] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Nome obrigatório';
    if (!wabaId.trim()) errs.wabaId = 'WABA ID obrigatório';
    if (!accessToken.trim()) errs.accessToken = 'Access Token obrigatório';
    if (!phoneNumberId.trim()) errs.phoneNumberId = 'Phone Number ID obrigatório';
    if (wabaId.trim() && phoneNumberId.trim() && wabaId.trim() === phoneNumberId.trim()) {
      errs.phoneNumberId = 'Phone Number ID deve ser diferente do WABA ID';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleCreate = async () => {
    if (!validate()) return;

    setIsSaving(true);
    setStep('saving');

    try {
      // O token vai para o Vault pela edge function — o navegador não grava
      // credencial em tabela nem recebe o valor de volta. A function testa as
      // credenciais na Meta antes e devolve a causa em português se falharem.
      setNumero(await invocar<{ phone_number?: string; verified_name?: string; meta_connection_id?: string }>('store-meta-credentials', {
        name: name.trim(),
        wabaId: wabaId.trim(),
        accessToken: accessToken.trim(),
        phoneNumberId: phoneNumberId.trim(),
        isDefault,
      }));

      queryClient.invalidateQueries({ queryKey: ['whatsapp-instances'] });
      setStep('connected');
    } catch (err: unknown) {
      avisarErro('Não foi possível conectar o canal.', err);
      setStep('credentials');
    } finally {
      setIsSaving(false);
    }
  };

  const handleClose = () => {
    setCaminho('escolher');
    setStep('credentials');
    setName('');
    setWabaId('');
    setAccessToken('');
    setPhoneNumberId('');
    setNumero({});
    setIsDefault(false);
    setShowToken(false);
    setErrors({});
    onOpenChange(false);
  };

  const stepLabels = ['Credenciais', 'Conectado'];
  const stepIndex = step === 'credentials' || step === 'saving' ? 0 : 1;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Conectar número de WhatsApp</DialogTitle>
          <DialogDescription>
            {caminho === 'zernio'
              ? 'Conecte pela Zernio, com o login da Meta'
              : caminho === 'meta'
                ? 'Conecte via API Oficial da Meta (WhatsApp Business)'
                : 'Escolha como conectar o número'}
          </DialogDescription>
        </DialogHeader>

        {caminho === 'escolher' && <EscolherCaminho onEscolher={setCaminho} />}

        {caminho === 'zernio' && <ZernioConnectPanel onDone={handleClose} />}

        {caminho === 'meta' && (<>
        {/* Step indicator */}
        <div className="flex items-center gap-2 mb-2">
          {stepLabels.map((label, i) => (
            <React.Fragment key={label}>
              <div className={`flex items-center gap-1.5 text-[0.8125rem] font-medium ${i <= stepIndex ? 'text-primary' : 'text-muted-foreground'}`}>
                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold border
                  ${i < stepIndex ? 'bg-primary border-primary text-primary-foreground' :
                    i === stepIndex ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>
                  {i < stepIndex ? <Check className="w-3 h-3" /> : i + 1}
                </div>
                {label}
              </div>
              {i < stepLabels.length - 1 && (
                <div className={`flex-1 h-px ${i < stepIndex ? 'bg-primary' : 'bg-border'}`} />
              )}
            </React.Fragment>
          ))}
        </div>

        {(step === 'credentials' || step === 'saving') && (
          <div className="space-y-4 mt-2">
            <div className="space-y-1.5">
              <Label htmlFor="name">Nome da conexão</Label>
              <Input id="name" placeholder="Ex: WhatsApp Vendas" value={name} onChange={e => setName(e.target.value)} disabled={isSaving} />
              {errors.name && <p className="text-[0.8125rem] text-destructive">{errors.name}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wabaId">WABA ID <span className="text-muted-foreground font-normal ml-1 text-[0.8125rem]">(WhatsApp Business Account)</span></Label>
              <Input id="wabaId" placeholder="Ex: 123456789012345" value={wabaId} onChange={e => setWabaId(e.target.value)} disabled={isSaving} />
              {errors.wabaId && <p className="text-[0.8125rem] text-destructive">{errors.wabaId}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="phoneNumberId">Phone Number ID</Label>
              <Input id="phoneNumberId" placeholder="Ex: 987654321098765" value={phoneNumberId} onChange={e => setPhoneNumberId(e.target.value)} disabled={isSaving} />
              {errors.phoneNumberId && <p className="text-[0.8125rem] text-destructive">{errors.phoneNumberId}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="accessToken">Access Token <span className="text-muted-foreground font-normal ml-1 text-[0.8125rem]">(permanente)</span></Label>
              <div className="relative">
                <Input
                  id="accessToken"
                  type={showToken ? 'text' : 'password'}
                  placeholder="Seu token de acesso permanente"
                  value={accessToken}
                  onChange={e => setAccessToken(e.target.value)}
                  disabled={isSaving}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.accessToken && <p className="text-[0.8125rem] text-destructive">{errors.accessToken}</p>}
            </div>

            <div className="flex items-center gap-2">
              <input type="checkbox" id="isDefault" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} className="w-4 h-4 accent-primary" />
              <Label htmlFor="isDefault" className="font-normal cursor-pointer">Definir como instância padrão</Label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={handleClose} disabled={isSaving}>Cancelar</Button>
              <Button onClick={handleCreate} disabled={isSaving || !name.trim()} className="gap-2">
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                {isSaving ? 'Conectando...' : 'Conectar'}
              </Button>
            </div>
          </div>
        )}

        {step === 'connected' && (
          <div className="flex flex-col gap-4 py-2">
            <div className="flex items-center gap-3">
              <CheckCircle className="w-8 h-8 text-primary shrink-0" />
              <div>
                <p className="font-semibold text-foreground">WhatsApp Conectado!</p>
                <p className="text-sm text-muted-foreground">
                  A Meta confirmou <strong>{numero.verified_name || name}</strong>{numero.phone_number ? ` (${numero.phone_number})` : ''}.
                  Falta só o webhook, para as respostas chegarem:
                </p>
              </div>
            </div>
            <MetaWebhookSetup conexaoId={numero.meta_connection_id} />
            <Button onClick={handleClose} className="gap-2 self-end"><Smartphone className="w-4 h-4" />Concluir</Button>
          </div>
        )}
        </>)}
      </DialogContent>
    </Dialog>
  );
}

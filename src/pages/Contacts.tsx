import { useState } from "react";
import { Plus, Loader2, Users } from "lucide-react";
import { PageTitle } from "@/components/layout/PageTitle";
import { EmptyState } from "@/components/patterns/Estados";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useContacts, Contact } from "@/hooks/useContacts";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import ContactImportDialog from "@/components/contacts/ContactImportDialog";
import ContactListPanel from "@/components/contacts/ContactListPanel";
import ContactDetailPanel from "@/components/contacts/ContactDetailPanel";
import PhoneInput from "@/components/contacts/PhoneInput";
import { splitPhone } from "@/lib/countries";
import { normalizarTelefone } from "@/lib/phoneUtils";

export default function Contacts() {
  const [search, setSearch] = useState("");
  const [activeList, setActiveList] = useState<string | null>(null);
  const { contacts, lists, isLoading, addContact, updateContact, deleteContact, addList } = useContacts(activeList);


  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addListDialogOpen, setAddListDialogOpen] = useState(false);
  const [editContact, setEditContact] = useState<Contact | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);

  // Form state
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formDialCode, setFormDialCode] = useState("+55");
  const [formCompany, setFormCompany] = useState("");
  const [formCity, setFormCity] = useState("");
  const [formTags, setFormTags] = useState("");
  const [formListIds, setFormListIds] = useState<string[]>([]);
  const [formListName, setFormListName] = useState("");
  const [formListSource, setFormListSource] = useState("manual");

  const toggleFormList = (listId: string) => {
    setFormListIds(prev =>
      prev.includes(listId) ? prev.filter(id => id !== listId) : [...prev, listId]
    );
  };

  const openAddDialog = () => {
    setFormName(""); setFormPhone(""); setFormDialCode("+55"); setFormCompany(""); setFormCity(""); setFormTags(""); setFormListIds([]);
    setEditContact(null);
    setAddDialogOpen(true);
  };

  const openEditDialog = (c: Contact) => {
    const { dialCode, phone: phoneNum } = splitPhone(c.phone);
    setFormName(c.name); setFormPhone(phoneNum); setFormDialCode(dialCode); setFormCompany(c.company); setFormCity(c.city);
    setFormTags((c.tags || []).join(", ")); setFormListIds(c.list_ids || []);
    setEditContact(c);
    setAddDialogOpen(true);
  };

  const handleSaveContact = async () => {
    if (!formName.trim() || !formPhone.trim()) { toast.error("Nome e telefone são obrigatórios"); return; }
    // Mesmo formato da importação e do webhook (com DDI; Brasil ganha o 9 quando falta).
    const fullPhone = normalizarTelefone(formDialCode + formPhone.replace(/\D/g, ""));
    const tags = formTags.split(",").map(t => t.trim()).filter(Boolean);
    if (editContact) {
      await updateContact.mutateAsync({ id: editContact.id, name: formName, phone: fullPhone, company: formCompany, city: formCity, tags, list_ids: formListIds });
    } else {
      await addContact.mutateAsync({ name: formName, phone: fullPhone, company: formCompany, city: formCity, tags, list_ids: formListIds, status: "novo", score: 0 });
    }
    setAddDialogOpen(false);
  };

  const handleCreateList = async () => {
    if (!formListName.trim()) { toast.error("Nome da lista obrigatório"); return; }
    await addList.mutateAsync({ name: formListName, source: formListSource });
    setAddListDialogOpen(false);
    setFormListName(""); setFormListSource("manual");
  };

  const handleExportCsv = () => {
    const header = "nome,telefone,empresa,cidade,status,score,tags";
    const rows = contacts.map(c =>
      `"${c.name}","${c.phone}","${c.company}","${c.city}","${c.status}",${c.score},"${(c.tags || []).join(';')}"`
    );
    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "contatos.csv"; a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exportado");
  };

  // Total contacts count (for "Geral" tab)
  const { contacts: allContacts } = useContacts(null);
  const totalCount = allContacts.length;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <PageTitle
        eyebrow="Cadastros"
        title="Contatos"
        description={`Quem recebe as suas campanhas, organizado em listas.${totalCount > 0 ? ` ${totalCount} contatos · ${lists.length} listas.` : ""}`}
        className="mb-6"
        actions={
          // Base vazia: a ação dominante é importar (no estado vazio); o "Novo contato" recua.
          <Button variant={totalCount === 0 ? "outline" : "default"} className="gap-2" onClick={openAddDialog}>
            <Plus className="w-4 h-4" /> Novo contato
          </Button>
        }
      />

      {totalCount === 0 ? (
        <EmptyState
          icon={Users}
          titulo="Nenhum contato ainda"
          descricao="Contatos são quem recebe as campanhas. Uma planilha com nome e telefone já basta para montar a primeira lista."
          acao={<Button onClick={() => setImportDialogOpen(true)}>Importar planilha</Button>}
        />
      ) : (
      <div className="flex flex-col gap-4 flex-1 min-h-0 md:flex-row">
        <ContactListPanel
          contacts={contacts}
          search={search}
          onSearchChange={setSearch}
          selectedId={selectedContact?.id ?? null}
          onSelect={setSelectedContact}
          onImport={() => setImportDialogOpen(true)}
          onExport={handleExportCsv}
          onNewList={() => { setFormListName(""); setFormListSource("manual"); setAddListDialogOpen(true); }}
          lists={lists}
          activeListId={activeList}
          onListChange={setActiveList}
        />
        <ContactDetailPanel
          contact={selectedContact}
          onEdit={openEditDialog}
          onDelete={(id) => setDeleteId(id)}
          onOptOut={(c) => {
            const atualizado = { is_blacklisted: !c.is_blacklisted, status: c.is_blacklisted ? "novo" : "optout" };
            updateContact.mutate({ id: c.id, ...atualizado }, { onSuccess: () => setSelectedContact({ ...c, ...atualizado }) });
          }}
          lists={lists}
        />
      </div>
      )}

      {/* ── Dialogs ── */}

      {/* Add/Edit Contact */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editContact ? "Editar contato" : "Novo contato"}</DialogTitle>
            <DialogDescription>{editContact ? "Atualize os dados do contato" : "Adicione um novo contato à base"}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Nome *</Label><Input placeholder="Nome completo" value={formName} onChange={e => setFormName(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label>Telefone *</Label>
              <PhoneInput dialCode={formDialCode} phone={formPhone} onDialCodeChange={setFormDialCode} onPhoneChange={setFormPhone} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Empresa</Label><Input placeholder="Empresa" value={formCompany} onChange={e => setFormCompany(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Cidade</Label><Input placeholder="Cidade" value={formCity} onChange={e => setFormCity(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label>Tags <span className="text-[0.8125rem] text-muted-foreground">(separadas por vírgula)</span></Label><Input placeholder="tag1, tag2" value={formTags} onChange={e => setFormTags(e.target.value)} /></div>
            {lists.length > 0 && (
              <div className="space-y-2">
                <Label>Listas</Label>
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {lists.map(l => (
                    <label key={l.id} className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/30 cursor-pointer">
                      <Checkbox
                        checked={formListIds.includes(l.id)}
                        onCheckedChange={() => toggleFormList(l.id)}
                      />
                      <span className="text-sm text-foreground">{l.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setAddDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleSaveContact} disabled={addContact.isPending || updateContact.isPending}>
                {(addContact.isPending || updateContact.isPending) && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                {editContact ? "Salvar contato" : "Adicionar contato"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* New List */}
      <Dialog open={addListDialogOpen} onOpenChange={setAddListDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Nova lista</DialogTitle>
            <DialogDescription>Crie uma lista para organizar seus contatos</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Nome da lista *</Label><Input placeholder="Ex: Leads Evento 2026" value={formListName} onChange={e => setFormListName(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label>Origem</Label>
              <Select value={formListSource} onValueChange={setFormListSource}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manual</SelectItem>
                  <SelectItem value="importacao">Importação</SelectItem>
                  <SelectItem value="misto">Misto</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setAddListDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleCreateList} disabled={addList.isPending}>
                {addList.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                Criar lista
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Import CSV */}
      <ContactImportDialog open={importDialogOpen} onOpenChange={setImportDialogOpen} lists={lists} activeListId={activeList} />

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover contato?</AlertDialogTitle>
            <AlertDialogDescription>Sai da base e de todas as listas, com o histórico de conversa. Não dá para desfazer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (deleteId) { deleteContact.mutate(deleteId); setDeleteId(null); setSelectedContact(null); } }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remover contato
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

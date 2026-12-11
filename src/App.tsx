import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import AppLayout from "@/components/AppLayout";
import Dashboard from "@/pages/Dashboard";
import Campaigns from "@/pages/Campaigns";
import Contacts from "@/pages/Contacts";
import Messages from "@/pages/Messages";

import Instances from "@/pages/Instances";


import Dispatch from "@/pages/Dispatch";
import Flows from "@/pages/Flows";
import FlowEditor from "@/pages/FlowEditor";
import CreateTemplate from "@/pages/CreateTemplate";
import EditTemplate from "@/pages/EditTemplate";
import Help from "@/pages/Help";
import Settings from "@/pages/Settings";
import Login from "@/pages/Login";
import ResetPassword from "@/pages/ResetPassword";
import RequireAuth from "@/components/RequireAuth";
import { AuthProvider } from "@/hooks/useAuth";

import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          {/* Tudo que não for /login exige sessão: o painel abria para
              qualquer visitante antes desta revisão. */}
          <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/campaigns" element={<Campaigns />} />
            <Route path="/contacts" element={<Contacts />} />
            
            <Route path="/messages" element={<Messages />} />
            
            <Route path="/instances" element={<Instances />} />
            
            <Route path="/dispatch" element={<Dispatch />} />
            <Route path="/flows" element={<Flows />} />
            <Route path="/flows/:id/edit" element={<FlowEditor />} />
            <Route path="/templates/create" element={<CreateTemplate />} />
            <Route path="/templates/:id/edit" element={<EditTemplate />} />
            
            <Route path="/help" element={<Help />} />
            <Route path="/settings" element={<Settings />} />
            
          </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;

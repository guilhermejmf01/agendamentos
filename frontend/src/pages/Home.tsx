import { useState } from "react";
import { CalendarCheck, KeyRound, ListChecks } from "lucide-react";
import SiteHeader from "@/components/SiteHeader";
import BookingPanel from "@/components/BookingPanel";
import MyBookings from "@/components/MyBookings";
import FirstAccess from "@/components/FirstAccess";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function Home() {
  const [tab, setTab] = useState("agendar");
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <section className="relative overflow-hidden bg-brand text-white">
        <img
          src="https://images.unsplash.com/photo-1719159381981-1327b22aff9b?crop=entropy&cs=srgb&fm=jpg&q=70&w=1600"
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-brand via-brand/90 to-brand/40" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-20">
          <p className="text-sky-200 text-xs font-semibold uppercase tracking-[0.2em]">Professores · Supervisores · Direção</p>
          <h1 className="mt-3 font-heading text-4xl sm:text-5xl font-extrabold tracking-tight max-w-2xl" data-testid="hero-title">
            Agende o laboratório, os tablets ou o projetor.
          </h1>
          <p className="mt-3 max-w-xl text-sky-100/90 leading-relaxed">
            Sem login: confirme cada agendamento com sua senha de 4 números criada pelo e-mail institucional.
          </p>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-10 pb-16 relative">
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-6">
          <TabsList className="h-auto bg-card/90 backdrop-blur shadow-lg ring-1 ring-black/5 p-1.5 rounded-xl flex-wrap" data-testid="main-tabs">
            <TabsTrigger value="agendar" className="px-4 py-2" data-testid="tab-agendar"><CalendarCheck className="size-4" /> Fazer agendamento</TabsTrigger>
            <TabsTrigger value="meus" className="px-4 py-2" data-testid="tab-meus"><ListChecks className="size-4" /> Meus agendamentos</TabsTrigger>
            <TabsTrigger value="primeiro" className="px-4 py-2" data-testid="tab-primeiro-acesso"><KeyRound className="size-4" /> Primeiro acesso</TabsTrigger>
          </TabsList>
          <TabsContent value="agendar"><BookingPanel /></TabsContent>
          <TabsContent value="meus"><MyBookings /></TabsContent>
          <TabsContent value="primeiro"><FirstAccess onDone={() => setTab("agendar")} /></TabsContent>
        </Tabs>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground" data-testid="site-footer">
        Escola Municipal Maria de Lourdes Pinheiro · Montes Claros/MG
      </footer>
    </div>
  );
}

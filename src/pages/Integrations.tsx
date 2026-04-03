import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import { Send, Copy, CheckCircle2, RefreshCw } from "lucide-react";

export default function Integrations() {
  const [loading, setLoading] = useState(true);
  const [integration, setIntegration] = useState<any>(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchIntegration();
  }, []);

  const fetchIntegration = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const { data } = await supabase
        .from("telegram_integrations")
        .select("*")
        .eq("user_id", session.user.id)
        .single();

      if (data) {
        setIntegration(data);
      }
    } catch (error) {
      console.error("Error fetching integration:", error);
    } finally {
      setLoading(false);
    }
  };

  const generateCode = async () => {
    setGenerating(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;

      const res = await fetch("/api/telegram/link", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({})
      });
      if (res.ok) {
        await fetchIntegration();
      }
    } catch (error) {
      console.error("Error generating code:", error);
    } finally {
      setGenerating(false);
    }
  };

  const copyCode = () => {
    if (integration?.link_code) {
      navigator.clipboard.writeText(`/start ${integration.link_code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) {
    return <div className="p-8 text-neutral-500">Carregando...</div>;
  }

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Integrações</h1>
        <p className="text-neutral-400 mt-1">Conecte o Selva Agent aos seus apps favoritos.</p>
      </header>

      <div className="glass-card p-8 relative overflow-hidden">
        {/* Decorative background */}
        <div className="absolute -right-20 -top-20 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="flex items-start gap-6 relative z-10">
          <div className="w-16 h-16 rounded-2xl bg-[#229ED9] flex items-center justify-center shrink-0 shadow-lg shadow-blue-500/20">
            <Send size={32} className="text-white ml-1" />
          </div>
          
          <div className="flex-1">
            <h2 className="text-xl font-bold mb-2">Telegram Bot</h2>
            <p className="text-sm text-neutral-400 mb-6 max-w-lg leading-relaxed">
              Converse com o Selva Agent diretamente pelo Telegram. Registre gastos por áudio ou texto, peça resumos e receba alertas proativos.
            </p>

            {integration?.is_connected ? (
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 flex items-center gap-4">
                <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <p className="text-sm font-medium text-emerald-400">Conectado com sucesso</p>
                  <p className="text-xs text-emerald-500/70 mt-0.5">
                    Vinculado à conta @{integration.telegram_username || integration.telegram_chat_id}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {!integration?.link_code || new Date(integration.code_expires_at) < new Date() ? (
                  <button 
                    onClick={generateCode}
                    disabled={generating}
                    className="bg-white text-black font-medium px-6 py-3 rounded-xl hover:bg-neutral-200 transition-colors flex items-center gap-2 text-sm"
                  >
                    {generating ? <RefreshCw size={16} className="animate-spin" /> : <Send size={16} />}
                    Gerar Código de Vínculo
                  </button>
                ) : (
                  <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6">
                    <h3 className="text-sm font-medium mb-4">Siga os passos:</h3>
                    <ol className="list-decimal list-inside text-sm text-neutral-400 space-y-3 mb-6">
                      <li>Abra o Telegram e busque por <strong className="text-white">@SelvaAgentBot</strong></li>
                      <li>Envie a mensagem exata abaixo para o bot:</li>
                    </ol>
                    
                    <div className="flex items-center gap-3">
                      <code className="flex-1 bg-black border border-neutral-800 rounded-lg px-4 py-3 text-emerald-400 font-mono text-sm">
                        /start {integration.link_code}
                      </code>
                      <button 
                        onClick={copyCode}
                        className="bg-neutral-800 hover:bg-neutral-700 text-white p-3 rounded-lg transition-colors"
                      >
                        {copied ? <CheckCircle2 size={18} className="text-emerald-400" /> : <Copy size={18} />}
                      </button>
                    </div>
                    <p className="text-xs text-neutral-500 mt-4">
                      Este código expira em 15 minutos.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

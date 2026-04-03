import { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";
import { Send, Bot, User, Sparkles } from "lucide-react";

export default function Chat() {
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        setUserId(session.user.id);
        fetchHistory(session.user.id);
      }
    };
    init();
  }, []);

  const fetchHistory = async (uid: string) => {
    const { data } = await supabase
      .from("agent_conversations")
      .select("*")
      .eq("user_id", uid)
      .eq("source", "app")
      .order("created_at", { ascending: true })
      .limit(50);
      
    if (data && data.length > 0) {
      setMessages(data);
    } else {
      setMessages([{
        id: 'welcome',
        message_role: 'agent',
        content: 'Olá! Sou o Selva Agent I.A. Estou aqui para ajudar com suas finanças, negócios e produtividade. Como posso ajudar hoje?'
      }]);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const handleSend = async () => {
    if (!input.trim() || !userId) return;
    
    const userMsg = input;
    setInput("");
    
    // Optimistic UI
    const tempId = Date.now().toString();
    setMessages(prev => [...prev, { id: tempId, message_role: "user", content: userMsg }]);
    setIsLoading(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setMessages(prev => [...prev, { id: Date.now().toString(), message_role: "agent", content: "Sua sessão expirou. Faça login novamente." }]);
        return;
      }

      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ text: userMsg })
      });
      
      if (res.ok) {
        const data = await res.json();
        setMessages(prev => [...prev, { id: Date.now().toString(), message_role: "agent", content: data.reply }]);
      } else {
        setMessages(prev => [...prev, { id: Date.now().toString(), message_role: "agent", content: "Erro ao conectar com o servidor." }]);
      }
    } catch (error) {
      setMessages(prev => [...prev, { id: Date.now().toString(), message_role: "agent", content: "Erro de conexão." }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full max-w-4xl mx-auto">
      <div className="p-6 border-b border-neutral-800/50 bg-neutral-900/30 backdrop-blur-md sticky top-0 z-10 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <Sparkles size={20} className="text-black" />
        </div>
        <div>
          <h2 className="text-lg font-bold tracking-tight">Selva Agent</h2>
          <p className="text-xs text-emerald-400 font-medium">Online e pronto para analisar</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex gap-4 ${msg.message_role === "user" ? "flex-row-reverse" : ""}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-md ${
              msg.message_role === "user" 
                ? "bg-neutral-800 border border-neutral-700" 
                : "bg-gradient-to-br from-emerald-400 to-cyan-500 text-black"
            }`}>
              {msg.message_role === "user" ? <User size={14} /> : <Bot size={16} />}
            </div>
            <div className={`max-w-[85%] rounded-2xl p-4 shadow-sm ${
              msg.message_role === "user" 
                ? "bg-neutral-800 text-white rounded-tr-none border border-neutral-700/50" 
                : "glass-card text-neutral-200 rounded-tl-none"
            }`}>
              <p className="whitespace-pre-wrap text-sm leading-relaxed font-sans">{msg.content}</p>
            </div>
          </div>
        ))}
        
        {isLoading && (
          <div className="flex gap-4">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-400 to-cyan-500 text-black flex items-center justify-center shrink-0 shadow-md">
              <Bot size={16} />
            </div>
            <div className="glass-card rounded-tl-none p-4 flex items-center gap-2">
              <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce"></div>
              <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: "0.2s" }}></div>
              <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: "0.4s" }}></div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-6 bg-neutral-900/80 backdrop-blur-md border-t border-neutral-800/50">
        <div className="flex gap-3 relative">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder="Ex: Gastei 50 no ifood hoje..."
            className="flex-1 bg-neutral-950 border border-neutral-800 rounded-xl px-5 py-4 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 text-white placeholder-neutral-600 shadow-inner"
          />
          <button
            onClick={handleSend}
            disabled={isLoading || !input.trim()}
            className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:hover:bg-emerald-500 text-black px-5 py-4 rounded-xl transition-all font-medium flex items-center justify-center shadow-lg shadow-emerald-500/20"
          >
            <Send size={18} />
          </button>
        </div>
        <p className="text-center text-[10px] text-neutral-500 mt-3">
          O Selva Agent pode cometer erros. Considere verificar informações importantes.
        </p>
      </div>
    </div>
  );
}

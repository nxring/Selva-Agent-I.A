import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { LayoutDashboard, MessageSquare, Link as LinkIcon, LogOut, Settings, Crown } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [isVip, setIsVip] = useState(false);
  const [userEmail, setUserEmail] = useState("");

  useEffect(() => {
    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/login");
        return;
      }
      setUserEmail(session.user.email || "");

      const { data: sub } = await supabase
        .from("subscriptions")
        .select("plan_type, status")
        .eq("user_id", session.user.id)
        .single();
      
      if (sub?.plan_type === "vip" && sub?.status === "active") {
        setIsVip(true);
      }
    };
    checkUser();
  }, [navigate]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/login");
  };

  const navItems = [
    { path: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
    { path: "/chat", icon: MessageSquare, label: "Agent Chat" },
    { path: "/integrations", icon: LinkIcon, label: "Integrações" },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 glass-panel border-r border-neutral-800/50 flex flex-col z-10">
        <div className="p-6 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <div className="w-3 h-3 bg-black rounded-sm"></div>
          </div>
          <span className="font-bold tracking-tight text-lg">Selva Agent</span>
        </div>

        <nav className="flex-1 px-4 space-y-1 mt-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 text-sm font-medium ${
                  isActive 
                    ? "bg-neutral-800/80 text-emerald-400 shadow-sm" 
                    : "text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/40"
                }`}
              >
                <Icon size={18} className={isActive ? "text-emerald-400" : "text-neutral-500"} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 mt-auto">
          <div className="glass-card p-4 mb-4 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Plano</span>
              {isVip ? (
                <span className="flex items-center gap-1 text-xs font-medium text-amber-400 bg-amber-400/10 px-2 py-1 rounded-full">
                  <Crown size={12} /> VIP
                </span>
              ) : (
                <span className="text-xs font-medium text-neutral-300 bg-neutral-800 px-2 py-1 rounded-full">Free</span>
              )}
            </div>
            {!isVip && (
              <button className="w-full mt-2 text-xs font-medium bg-white text-black py-2 rounded-lg hover:bg-neutral-200 transition-colors">
                Fazer Upgrade
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center text-xs font-medium text-neutral-300 border border-neutral-700">
              {userEmail.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-neutral-200 truncate">{userEmail}</p>
            </div>
            <button onClick={handleLogout} className="text-neutral-500 hover:text-red-400 transition-colors p-1">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden relative">
        {/* Background glow effects */}
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none"></div>
        
        <div className="flex-1 overflow-y-auto z-10">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

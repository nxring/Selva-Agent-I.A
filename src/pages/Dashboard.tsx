import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { ArrowUpRight, ArrowDownRight, Wallet, TrendingUp, Activity } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { format, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";

export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ income: 0, expense: 0, balance: 0 });
  const [recentEntries, setRecentEntries] = useState<any[]>([]);
  const [chartData, setChartData] = useState<any[]>([]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      // Fetch entries for the last 30 days
      const thirtyDaysAgo = subDays(new Date(), 30).toISOString();
      
      const { data: entries } = await supabase
        .from("financial_entries")
        .select("*")
        .eq("user_id", session.user.id)
        .gte("entry_date", thirtyDaysAgo)
        .order("entry_date", { ascending: false });

      if (entries) {
        let inc = 0;
        let exp = 0;
        
        // Process for stats
        entries.forEach(e => {
          if (e.type === 'income') inc += Number(e.amount);
          if (e.type === 'expense') exp += Number(e.amount);
        });

        setStats({ income: inc, expense: exp, balance: inc - exp });
        setRecentEntries(entries.slice(0, 5));

        // Process for chart (group by day)
        const grouped = entries.reduce((acc: any, curr) => {
          const date = curr.entry_date;
          if (!acc[date]) acc[date] = { date, income: 0, expense: 0 };
          if (curr.type === 'income') acc[date].income += Number(curr.amount);
          if (curr.type === 'expense') acc[date].expense += Number(curr.amount);
          return acc;
        }, {});

        // Fill empty days
        const data = [];
        for (let i = 29; i >= 0; i--) {
          const d = format(subDays(new Date(), i), 'yyyy-MM-dd');
          data.push({
            name: format(subDays(new Date(), i), 'dd MMM', { locale: ptBR }),
            income: grouped[d]?.income || 0,
            expense: grouped[d]?.expense || 0,
          });
        }
        setChartData(data);
      }
    } catch (error) {
      console.error("Error fetching dashboard data:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="p-8 flex items-center justify-center h-full text-neutral-500">Carregando dados...</div>;
  }

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Visão Geral</h1>
        <p className="text-neutral-400 mt-1">Acompanhe seu desempenho financeiro e operacional.</p>
      </header>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-neutral-400">Saldo Atual</h3>
            <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center">
              <Wallet size={16} className="text-blue-400" />
            </div>
          </div>
          <p className="text-3xl font-bold">R$ {stats.balance.toFixed(2)}</p>
        </div>

        <div className="glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-neutral-400">Ganhos (30d)</h3>
            <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center">
              <ArrowUpRight size={16} className="text-emerald-400" />
            </div>
          </div>
          <p className="text-3xl font-bold text-emerald-400">R$ {stats.income.toFixed(2)}</p>
        </div>

        <div className="glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-neutral-400">Gastos (30d)</h3>
            <div className="w-8 h-8 rounded-full bg-red-500/10 flex items-center justify-center">
              <ArrowDownRight size={16} className="text-red-400" />
            </div>
          </div>
          <p className="text-3xl font-bold text-red-400">R$ {stats.expense.toFixed(2)}</p>
        </div>
      </div>

      {/* Chart & Recent */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="font-semibold flex items-center gap-2">
              <TrendingUp size={18} className="text-emerald-400" />
              Fluxo de Caixa
            </h3>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34d399" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#34d399" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorExpense" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f87171" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#f87171" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                <XAxis dataKey="name" stroke="#525252" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#525252" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `R$${value}`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#171717', borderColor: '#262626', borderRadius: '12px', color: '#e5e5e5' }}
                  itemStyle={{ color: '#e5e5e5' }}
                />
                <Area type="monotone" dataKey="income" name="Ganhos" stroke="#34d399" fillOpacity={1} fill="url(#colorIncome)" />
                <Area type="monotone" dataKey="expense" name="Gastos" stroke="#f87171" fillOpacity={1} fill="url(#colorExpense)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-6 flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <h3 className="font-semibold flex items-center gap-2">
              <Activity size={18} className="text-cyan-400" />
              Últimos Registros
            </h3>
          </div>
          
          <div className="flex-1 overflow-y-auto pr-2 space-y-4">
            {recentEntries.length === 0 ? (
              <p className="text-sm text-neutral-500 text-center mt-10">Nenhum registro encontrado.</p>
            ) : (
              recentEntries.map((entry) => (
                <div key={entry.id} className="flex items-center justify-between p-3 rounded-xl bg-neutral-800/30 border border-neutral-800/50">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                      entry.type === 'income' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
                    }`}>
                      {entry.type === 'income' ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                    </div>
                    <div>
                      <p className="text-sm font-medium capitalize">{entry.category}</p>
                      <p className="text-xs text-neutral-500">{format(new Date(entry.entry_date), 'dd/MM/yyyy')}</p>
                    </div>
                  </div>
                  <span className={`text-sm font-semibold ${entry.type === 'income' ? 'text-emerald-400' : 'text-red-400'}`}>
                    {entry.type === 'income' ? '+' : '-'} R$ {Number(entry.amount).toFixed(2)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

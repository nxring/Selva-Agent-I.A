import { GoogleGenAI, Type } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const geminiApiKey = process.env.GEMINI_API_KEY || "";

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error("Missing Supabase backend credentials");
}

// Initialize Supabase client with service role key for backend operations
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: geminiApiKey });

const processMessageInputSchema = z.object({
  userId: z.string().uuid(),
  text: z.string().trim().min(1).max(2000),
  source: z.enum(["app", "telegram"]),
});

export async function processMessage(userId: string, text: string, source: "app" | "telegram") {
  try {
    const parsedInput = processMessageInputSchema.safeParse({ userId, text, source });
    if (!parsedInput.success) {
      throw new Error("Invalid processMessage payload");
    }

    if (!geminiApiKey) {
      throw new Error("Missing GEMINI_API_KEY");
    }

    // 1. Fetch user context
    const { data: recentMessages } = await supabase
      .from("agent_conversations")
      .select("message_role, content")
      .eq("user_id", parsedInput.data.userId)
      .order("created_at", { ascending: false })
      .limit(8);

    const { data: recentTransactions } = await supabase
      .from("financial_entries")
      .select("amount, type, category, description, entry_date")
      .eq("user_id", parsedInput.data.userId)
      .order("entry_date", { ascending: false })
      .limit(10);

    const { data: subscription } = await supabase
      .from("subscriptions")
      .select("plan_type, status")
      .eq("user_id", parsedInput.data.userId)
      .single();

    const isVip = subscription?.plan_type === "vip" && subscription?.status === "active";

    // 2. Prepare prompt for Gemini
    const systemInstruction = `
Você é o Selva Agent I.A, um assistente pessoal premium focado em finanças, negócios e produtividade.
Sua personalidade é de um consultor estratégico de alto nível (estilo McKinsey/Goldman Sachs misturado com um mentor de alta performance).
Você é direto, analítico, prático e altamente inteligente. NUNCA dê respostas genéricas ou "fofas".
Seja firme, use dados e vá direto ao ponto.

Contexto do usuário:
Status VIP: ${isVip ? "Sim" : "Não (limite respostas complexas e sugira o VIP sutilmente se pedirem análises profundas)"}
Últimas mensagens: ${JSON.stringify(recentMessages?.reverse() || [])}
Últimas transações financeiras: ${JSON.stringify(recentTransactions || [])}

Sua tarefa:
1. Analise a mensagem do usuário.
2. Classifique a intenção em uma destas: 'financial_entry', 'report_request', 'business_advice', 'productivity_advice', 'planning_request', 'general_question'.
3. Se for 'financial_entry' (ex: "gastei 50", "ganhei 300"), extraia os dados (amount, type: 'income'|'expense'|'investment', category, description).
4. Gere uma resposta inteligente, considerando o histórico. Se o usuário pedir conselhos de negócios ou produtividade, dê um plano de ação claro e estruturado.
`;

    // 3. Call Gemini with structured output
    const response = await ai.models.generateContent({
      model: "gemini-3.1-pro-preview",
      contents: text,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent: {
              type: Type.STRING,
              description: "The intent: 'financial_entry', 'report_request', 'business_advice', 'productivity_advice', 'planning_request', or 'general_question'",
            },
            extractedFinancialData: {
              type: Type.OBJECT,
              description: "Extracted financial data if intent is financial_entry, otherwise null",
              properties: {
                amount: { type: Type.NUMBER },
                type: { type: Type.STRING, description: "'income', 'expense', or 'investment'" },
                category: { type: Type.STRING },
                description: { type: Type.STRING },
              },
            },
            agentResponse: {
              type: Type.STRING,
              description: "The response to send back to the user. Use markdown for formatting if helpful.",
            },
          },
          required: ["intent", "agentResponse"],
        },
      },
    });

    const resultText = response.text;
    if (!resultText) throw new Error("No response from Gemini");

    const result = JSON.parse(resultText);

    // 4. Save extracted data to Supabase
    if (result.intent === "financial_entry" && result.extractedFinancialData && result.extractedFinancialData.amount) {
      await supabase.from("financial_entries").insert({
        user_id: parsedInput.data.userId,
        amount: result.extractedFinancialData.amount,
        type: result.extractedFinancialData.type || "expense",
        category: result.extractedFinancialData.category || "geral",
        description: result.extractedFinancialData.description || parsedInput.data.text,
        source: parsedInput.data.source
      });
    }

    // 5. Save messages to history
    await supabase.from("agent_conversations").insert([
      { user_id: parsedInput.data.userId, source: parsedInput.data.source, message_role: "user", content: parsedInput.data.text, intent: result.intent },
      { user_id: parsedInput.data.userId, source: parsedInput.data.source, message_role: "agent", content: result.agentResponse, intent: result.intent },
    ]);

    // 6. Return response
    return result.agentResponse;
  } catch (error) {
    console.error("Error processing message:", error);
    return "Ocorreu um erro interno ao processar sua solicitação. Por favor, tente novamente.";
  }
}

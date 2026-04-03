import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import dotenv from "dotenv";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";
import { processMessage } from "./src/server/agent.js";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";

dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseServiceKey);
const telegramWebhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET || "";

const chatBodySchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

const telegramLinkBodySchema = z.object({});

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const rateLimits = new Map<string, { count: number; windowStart: number }>();

function isRateLimited(key: string) {
  const now = Date.now();
  const current = rateLimits.get(key);

  if (!current || now - current.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateLimits.set(key, { count: 1, windowStart: now });
    return false;
  }

  current.count += 1;
  if (current.count > RATE_LIMIT_MAX_REQUESTS) {
    return true;
  }
  return false;
}

function safeCompare(valueA: string, valueB: string) {
  if (valueA.length !== valueB.length) return false;
  let mismatch = 0;
  for (let i = 0; i < valueA.length; i++) {
    mismatch |= valueA.charCodeAt(i) ^ valueB.charCodeAt(i);
  }
  return mismatch === 0;
}

async function getAuthenticatedUserId(req: express.Request) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return null;

  const accessToken = authHeader.slice(7);
  if (!accessToken) return null;

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user?.id) return null;
  return data.user.id;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Telegram Webhook Endpoint
  app.post("/api/webhook/telegram", async (req, res) => {
    try {
      if (telegramWebhookSecret) {
        const incomingSecret = String(req.headers["x-telegram-bot-api-secret-token"] || "");
        if (!safeCompare(incomingSecret, telegramWebhookSecret)) {
          return res.status(401).send("Unauthorized");
        }
      }

      const { message } = req.body;
      if (!message || !message.text) {
        return res.status(200).send("OK");
      }

      const chatId = message.chat.id;
      const text = message.text.trim();
      const telegramUserId = message.from.id;
      const telegramUsername = message.from.username;

      if (isRateLimited(`telegram:${telegramUserId}`)) {
        await sendTelegramMessage(chatId, "⚠️ Muitas mensagens em pouco tempo. Aguarde alguns segundos e tente novamente.");
        return res.status(200).send("OK");
      }

      // Check if this is a linking code
      if (text.startsWith("/start ") || text.length === 6) {
        const code = text.replace("/start ", "").trim();
        
        // Find integration by code
        const { data: integration } = await supabase
          .from("telegram_integrations")
          .select("user_id, code_expires_at")
          .eq("link_code", code)
          .single();

        if (integration) {
          if (new Date(integration.code_expires_at) < new Date()) {
            await sendTelegramMessage(chatId, "⚠️ Este código expirou. Gere um novo no app.");
            return res.status(200).send("OK");
          }

          // Link successful
          await supabase
            .from("telegram_integrations")
            .update({
              telegram_chat_id: telegramUserId,
              telegram_username: telegramUsername,
              is_connected: true,
              connected_at: new Date().toISOString(),
              link_code: null, // clear code
            })
            .eq("user_id", integration.user_id);

          await sendTelegramMessage(chatId, "✅ Conta vinculada com sucesso! Sou o Selva Agent I.A. Como posso te ajudar hoje?");
          return res.status(200).send("OK");
        }
      }

      // Find user by telegram_chat_id
      const { data: integration } = await supabase
        .from("telegram_integrations")
        .select("user_id")
        .eq("telegram_chat_id", telegramUserId)
        .eq("is_connected", true)
        .single();

      let replyText = "";

      if (!integration) {
        replyText = "Olá! Não encontrei sua conta. Por favor, acesse o app Selva Agent I.A, vá em Integrações e gere um código de vínculo.";
      } else {
        // Process message via Agent
        replyText = await processMessage(integration.user_id, text, "telegram");
      }

      await sendTelegramMessage(chatId, replyText);
      res.status(200).send("OK");
    } catch (error) {
      console.error("Error in Telegram webhook:", error);
      res.status(500).send("Internal Server Error");
    }
  });

  // In-App Chat Endpoint
  app.post("/api/agent/chat", async (req, res) => {
    try {
      const userId = await getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      const parsedBody = chatBodySchema.safeParse(req.body);
      if (!parsedBody.success) {
        return res.status(400).json({ error: "Invalid request payload" });
      }

      if (isRateLimited(`chat:${userId}`)) {
        return res.status(429).json({ error: "Rate limit exceeded. Try again shortly." });
      }

      const replyText = await processMessage(userId, parsedBody.data.text, "app");
      res.json({ reply: replyText });
    } catch (error) {
      console.error("Error in app chat:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // Generate Telegram Link Code
  app.post("/api/telegram/link", async (req, res) => {
    try {
      const userId = await getAuthenticatedUserId(req);
      if (!userId) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      const parsedBody = telegramLinkBodySchema.safeParse(req.body);
      if (!parsedBody.success) {
        return res.status(400).json({ error: "Invalid request payload" });
      }

      if (isRateLimited(`telegram-link:${userId}`)) {
        return res.status(429).json({ error: "Rate limit exceeded. Try again shortly." });
      }

      const code = Math.random().toString(36).substring(2, 8).toUpperCase();
      const expiresAt = new Date();
      expiresAt.setMinutes(expiresAt.getMinutes() + 15); // 15 mins expiry

      // Upsert integration record
      const { error } = await supabase
        .from("telegram_integrations")
        .upsert({
          user_id: userId,
          link_code: code,
          code_expires_at: expiresAt.toISOString(),
          is_connected: false
        }, { onConflict: 'user_id' });

      if (error) throw error;

      res.json({ code, expiresAt });
    } catch (error) {
      console.error("Error generating link code:", error);
      res.status(500).json({ error: "Internal Server Error" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

async function sendTelegramMessage(chatId: number, text: string) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    console.log("TELEGRAM_BOT_TOKEN not set. Would have sent:", text);
    return;
  }
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: text,
      }),
    });
  } catch (e) {
    console.error("Failed to send telegram message", e);
  }
}

startServer();

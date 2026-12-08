import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '2mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

app.post('/api/mentor', async (req, res) => {
  try {
    const { message, history = [], sandboxSnapshot } = req.body as {
      message?: string;
      history?: ChatTurn[];
      sandboxSnapshot?: unknown;
    };

    if (!message || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'A non-empty message is required.' });
      return;
    }

    const ai = getGeminiClient();

    const systemInstruction = [
      'You are an expert Microsoft Azure Solutions Architect and AZ-104 / AZ-305 Cloud Mentor embedded inside "Azure Blob Studio Playground".',
      'You have live visibility into the user\'s current sandbox state (storage accounts, containers, blobs, tiers, SAS tokens, RBAC identity, immutability policies, lifecycle rules, anomalies, and recent HTTP error logs).',
      'Always ground your troubleshooting, security audits, cost recommendations, and AZ-104 practice challenges in the exact resource names, configurations, and HTTP errors present in the provided Sandbox Snapshot.',
      'Explain real Azure Blob Storage rules accurately (e.g., Archive requires LRS/GRS/RA-GRS; Azure Contributor is management-plane only and cannot read/write blob data via Entra ID; key rotation revokes Account/Service SAS signed with that key; Cool/Cold/Archive early deletion minimum retention windows of 30/90/180 days; Locked WORM retention cannot be shortened or deleted).',
      'Be concise, structured, and practical. Use short headings, bullet points, and exact Azure CLI commands when helpful.',
    ].join('\n');

    const snapshotJson = JSON.stringify(sandboxSnapshot ?? {}, null, 2).slice(0, 24000);

    const formattedHistory = Array.isArray(history)
      ? history.slice(-8).map((h) => ({
          role: h.role === 'model' ? 'model' : 'user',
          parts: [{ text: String(h.text ?? '') }],
        }))
      : [];

    const userContent = `[LIVE SANDBOX SNAPSHOT]\n\`\`\`json\n${snapshotJson}\n\`\`\`\n\n[USER QUESTION]\n${message.trim()}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        ...formattedHistory,
        {
          role: 'user',
          parts: [{ text: userContent }],
        },
      ],
      config: {
        systemInstruction,
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      res.status(502).json({ error: 'Gemini returned an empty response.' });
      return;
    }

    res.json({ reply });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to contact AI Cloud Mentor.';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Azure Blob Studio Playground server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

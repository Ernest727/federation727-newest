// Chat via Groq + lightweight retrieval from /assets/content/*.md
// Env: GROQ_API_KEY
import fs from 'fs';
import path from 'path';

let KB = null;

function loadKnowledgeBase() {
  if (KB) return KB;
  const contentDir = path.join(process.cwd(), 'assets', 'content');
  let docs = [];
  try {
    const files = fs.readdirSync(contentDir).filter(f => f.endsWith('.md'));
    for (const f of files) {
      const full = fs.readFileSync(path.join(contentDir, f), 'utf8');
      docs.push({ title: f.replace(/\.md$/,''), text: full });
    }
  } catch (e) {
    console.warn('No content dir or unable to read docs:', e.message);
  }
  // chunk
  const chunks = [];
  for (const doc of docs) {
    const raw = doc.text.replace(/\r/g,'').split('\n').join(' ');
    for (let i=0;i<raw.length;i+=900){
      const slice = raw.slice(i, i+900);
      chunks.push({ title: doc.title, text: slice });
    }
  }
  KB = chunks;
  return KB;
}

function score(query, chunk){
  const q = query.toLowerCase().split(/\W+/).filter(Boolean);
  const t = chunk.text.toLowerCase();
  let s = 0;
  for (const w of q) if (t.includes(w)) s += 1;
  // small boost for treaty/history terms
  if (t.includes('treaty') || t.includes('protocol') || t.includes('eac')) s += 0.5;
  return s;
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS'
    }, body: ''};
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'Method not allowed' }) };
  }
  try {
    const { messages } = JSON.parse(event.body || '{}');
    if (!process.env.GROQ_API_KEY) {
      return { statusCode: 500, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: 'GROQ_API_KEY missing' }) };
    }

    const kb = loadKnowledgeBase();
    let query = '';
    const lastUser = [...(messages||[])].reverse().find(m => m.role === 'user');
    if (lastUser) query = lastUser.content;

    // rank top chunks
    let top = [];
    if (kb && kb.length){
      const scored = kb.map(ch => ({...ch, _s: score(query, ch)})).sort((a,b)=>b._s-a._s).slice(0,5);
      top = scored.filter(s => s._s > 0);
    }

    const contextBlock = top.length ?
      'Context from YEF knowledge base (not to be hallucinated beyond these facts):\\n' +
      top.map((c,i)=> `[${i+1}] (${c.title}) ${c.text}`).join('\\n\\n') :
      'No internal context available for this question.';

    const sources = top.map((c,i)=> ({ idx: i+1, title: c.title }));

    const systemTone = 'You are YEF Assistant. Tone: unifying, factual, hopeful; promote peaceful civic engagement; reply in English, Kiswahili, or Luganda based on user input; if unsure, say so and suggest credible sources.';

    const payload = {
      model: 'llama-3.1-8b-instant',
      messages: [
        { role: 'system', content: systemTone },
        { role: 'system', content: contextBlock },
        ...(messages || [])
      ],
      temperature: 0.4,
      stream: true,
      max_tokens: 700
    };

    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method:'POST',
      headers: { 'Content-Type':'application/json', 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify(payload)
    });

    if (!r.ok) {
      const t = await r.text();
      return { statusCode: r.status, headers: { 'Access-Control-Allow-Origin': '*' }, body: t };
    }

    // We will append a final SSE frame containing `sources`
    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let sse = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sse += decoder.decode(value, { stream: true });
    }
    const tail = 'data: ' + JSON.stringify({ sources }) + '\\n\\n' + 'data: [DONE]\\n\\n';

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff'
      },
      body: sse + tail
    };
  } catch (e) {
    return { statusCode: 500, headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ error: e.message }) };
  }
}

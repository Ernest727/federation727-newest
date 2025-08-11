# YEF Site (Improved UI + RAG Chat)
- Restores your earlier aesthetic (hero + cards) and keeps the floating chat.
- Chat now does **lightweight retrieval** from Markdown files in `assets/content/` (manifesto, treaties, history).
- Backend uses **Groq** (LLaMA 3.1) for fast, low-cost streaming.

## Add Your Knowledge
Replace the placeholder files in `assets/content/` with your real text:
- `manifesto.md`
- `treaties.md`
- `history.md`
You can add more `.md` files — they’ll be auto-loaded and chunked.

## Deploy (GitHub → Netlify)
1) Upload the contents of this folder to your GitHub repo root (not nested).
2) Netlify: Link the repo.
3) Build settings: Base dir blank; Publish dir `.`; Functions dir `netlify/functions`.
4) Env var: add `GROQ_API_KEY` (from console.groq.com/keys).
5) Redeploy (Retry without cache).

## Verify
- `/.netlify/functions/diag` should show `hasGroq: true`.
- Use the chat → answers stream + show "Sources" at end (doc titles).

## Notes
- No external UI libs; vanilla JS only.
- Retrieval ranking is keyword-based to keep costs low. For heavier RAG (embeddings), we can integrate a vector store later.

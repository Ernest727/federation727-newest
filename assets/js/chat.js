// YEF Chat (with sources rendering)
(function() {
  'use strict';
  const chatButton = document.getElementById('chatButton');
  const chatPanel = document.getElementById('chatPanel');
  const chatClose = document.getElementById('chatClose');
  const chatInput = document.getElementById('chatInput');
  const chatSend = document.getElementById('chatSend');
  const chatMessages = document.getElementById('chatMessages');
  const typingIndicator = document.getElementById('typingIndicator');

  let isStreaming = false;
  const messages = [{
    role: 'system',
    content: 'UNIFYING, FACTUAL, HOPEFUL; reply in English, Kiswahili, or Luganda based on user input.'
  }];

  function init() {
    chatButton.addEventListener('click', toggleChat);
    chatClose.addEventListener('click', closeChat);
    chatSend.addEventListener('click', sendMessage);
    chatInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    });
    document.addEventListener('click', (e) => { if (!chatPanel.contains(e.target) && !chatButton.contains(e.target)) closeChat(); });
  }

  function toggleChat() { chatPanel.classList.toggle('active'); if (chatPanel.classList.contains('active')) chatInput.focus(); }
  function closeChat() { chatPanel.classList.remove('active'); }

  async function sendMessage() {
    const message = chatInput.value.trim();
    if (!message || isStreaming) return;
    appendMessage('user', message);
    messages.push({ role: 'user', content: message });
    chatInput.value = ''; setStreaming(true); showTyping();

    try {
      const response = await fetch('/.netlify/functions/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages })
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);

      hideTyping();
      const messageElement = appendMessage('assistant', '');
      const contentElement = messageElement.querySelector('.message-content');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let assistantMessage = '';
      let sourcesRendered = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') continue;

          try {
            const parsed = JSON.parse(data);

            // Normal token deltas
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              assistantMessage += delta;
              contentElement.textContent = assistantMessage;
              scrollToBottom();
            }

            // Optional sources metadata from server
            if (!sourcesRendered && parsed.sources && Array.isArray(parsed.sources)) {
              sourcesRendered = true;
              const srcDiv = document.createElement('div');
              srcDiv.style.fontSize = '12px';
              srcDiv.style.opacity = '0.8';
              srcDiv.style.marginTop = '6px';
              srcDiv.textContent = 'Sources: ' + parsed.sources.map(s => s.title).join(', ');
              messageElement.appendChild(srcDiv);
            }
          } catch (e) { /* ignore partial lines */ }
        }
      }

      if (assistantMessage) messages.push({ role: 'assistant', content: assistantMessage });
    } catch (err) {
      console.error('Chat error:', err);
      hideTyping();
      appendMessage('assistant', 'Chat temporarily unavailable. Please try again later.');
    } finally {
      setStreamingState(false);
    }
  }

  function appendMessage(role, content) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}`;
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    contentDiv.textContent = content;
    messageDiv.appendChild(contentDiv);
    chatMessages.appendChild(messageDiv);
    scrollToBottom();
    return messageDiv;
  }

  function showTyping() { typingIndicator.classList.add('active'); chatMessages.appendChild(typingIndicator); scrollToBottom(); }
  function hideTyping() { typingIndicator.classList.remove('active'); if (typingIndicator.parentNode === chatMessages) chatMessages.removeChild(typingIndicator); }
  function setStreamingState(streaming) { isStreaming = streaming; chatInput.disabled = streaming; chatSend.disabled = streaming; }
  function scrollToBottom() { chatMessages.scrollTop = chatMessages.scrollHeight; }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

// Reconhecimento de voz nativo do navegador (Web Speech API). Gratuito, sem chave de API.
// Observação: no Chrome do Android o áudio pode ser transcrito pelo serviço de voz do próprio
// navegador/sistema. Quando o aparelho oferece reconhecimento local (processLocally), o app o usa.

const Reconhecedor = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export const vozSuportada = () => !!Reconhecedor;

const ERROS = {
  'not-allowed': 'Permissão do microfone negada. Libere o microfone nas configurações do navegador para este site.',
  'service-not-allowed': 'O navegador bloqueou o serviço de voz. Use a digitação da frase ou o lançamento manual.',
  'no-speech': 'Não ouvi nada. Toque no microfone e fale novamente.',
  'audio-capture': 'Nenhum microfone encontrado no aparelho.',
  network: 'O reconhecimento de voz deste navegador precisa de internet. Sem conexão, digite a frase ou use o lançamento manual.',
  'language-not-supported': 'O idioma português não está disponível para reconhecimento neste aparelho.',
  aborted: 'Gravação cancelada.',
};

/**
 * Escuta uma frase. Callbacks: onParcial(texto), onFinal(texto), onErro(msg), onFim().
 * Devolve uma função para parar.
 */
export function ouvir({ onParcial, onFinal, onErro, onFim, local = false }) {
  if (!Reconhecedor) { onErro?.('Este navegador não oferece reconhecimento de voz. Digite a frase ou use o lançamento manual.'); onFim?.(); return () => {}; }
  const r = new Reconhecedor();
  r.lang = 'pt-BR';
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  if (local && 'processLocally' in r) r.processLocally = true;
  let final = '', entregue = false;
  r.onresult = ev => {
    let parcial = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) final += t; else parcial += t;
    }
    onParcial?.((final + ' ' + parcial).trim());
  };
  r.onerror = ev => { entregue = true; onErro?.(ERROS[ev.error] || `Falha no reconhecimento de voz (${ev.error}).`); };
  r.onend = () => {
    if (!entregue) { if (final.trim()) onFinal?.(final.trim()); else onErro?.(ERROS['no-speech']); }
    onFim?.();
  };
  try { r.start(); } catch (e) { onErro?.('Não foi possível iniciar o microfone: ' + e.message); onFim?.(); }
  return () => { try { r.stop(); } catch (_) {} };
}

/** Lê uma resposta em voz alta (síntese local do aparelho), se disponível. */
export function falar(texto) {
  try {
    if (!globalThis.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto.replace(/-?R\$\s?([\d.]+),(\d{2})/g, (m, r, c) => `${r.replace(/\./g, '')} reais` + (c !== '00' ? ` e ${Number(c)} centavos` : '')));
    u.lang = 'pt-BR';
    speechSynthesis.speak(u);
  } catch (_) {}
}

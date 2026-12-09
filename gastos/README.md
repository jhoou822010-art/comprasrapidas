# Meu Controle de Gastos

Aplicativo pessoal de controle financeiro (PWA) com lançamento por voz, planilhas mensais em Excel e dados guardados **somente no seu celular** (IndexedDB). Não usa Supabase, Firebase, servidor, banco externo, IA paga nem mensalidade.

Endereço depois de publicado: **https://comprasrapidasandrade.com.br/gastos/**

> O endereço é público, mas cada aparelho tem o próprio banco de dados. Quem abrir o link vê um app vazio: seus lançamentos nunca saem do seu celular.

---

## 1. Estrutura

```
gastos/
├── index.html            tela única do app (ícones SVG embutidos)
├── manifest.json         configuração de instalação (PWA)
├── service-worker.js     cache offline e atualização segura
├── css/app.css           visual mobile-first
├── icons/                ícones 192, 512, maskable, apple-touch e SVG
├── js/
│   ├── app.js            interface (telas, formulários, voz, fechamento, backup, PIN)
│   ├── db.js             IndexedDB: abertura, migração, transações, backup/restauração
│   ├── servicos.js       gravações com regras (despesa+parcelas, fatura, contas, retenção, PIN)
│   ├── regras.js         cálculos puros: faturas, parcelas, totais, retenção de 90 dias
│   ├── parser.js         interpretação das frases em português (offline, sem IA)
│   ├── voz.js            reconhecimento de voz nativo (Web Speech API)
│   ├── exportar.js       planilha do fechamento (7 abas) e CSV
│   ├── xlsx.js           gerador de .xlsx local, sem dependências
│   └── fmt.js            formatação (R$, DD/MM/AAAA, 24 h) e utilitários
└── testes/
    ├── unitarios.test.mjs   regras, interpretador e planilha (Node)
    └── e2e.cjs              teste completo no navegador (Playwright)
```

Não há etapa de build: os arquivos são publicados como estão.

## 2. Publicar e atualizar pelo GitHub Pages

O repositório já é publicado pelo GitHub Pages com domínio próprio. Como o app está na pasta `gastos/`, ele fica disponível em `/gastos/` assim que o código chega à branch publicada (`main`).

1. Junte (merge) a branch com o app na `main`.
2. Aguarde 1 a 2 minutos e abra `https://comprasrapidasandrade.com.br/gastos/`.

Todos os caminhos são relativos e o service worker tem escopo próprio (`/gastos/`), por isso o app funciona em subdiretório e não interfere no site principal.

**Para publicar uma nova versão:**

1. Altere os arquivos.
2. Em `service-worker.js`, aumente `VERSAO` (ex.: `v1.0.0` → `v1.0.1`). Isso é **obrigatório**: sem isso o celular continua usando a versão em cache.
3. (Opcional) Atualize `VERSAO` em `js/app.js`, que aparece em Mais.
4. Faça commit e merge na `main`.

No celular aparece "Nova versão do app disponível → Atualizar". A atualização troca apenas os arquivos do app. **O IndexedDB nunca é apagado**: o service worker não mexe nele, e a migração do banco só cria o que falta.

## 3. Instalar no Android

1. Abra `https://comprasrapidasandrade.com.br/gastos/` no **Google Chrome**.
2. Toque em **Instalar** (faixa no app) ou no menu ⋮ → **Instalar app** / **Adicionar à tela inicial**.
3. O ícone "Meus Gastos" aparece na tela inicial e abre em tela cheia, como um app comum.
4. Na primeira vez que usar a voz, permita o acesso ao microfone.
5. Em Mais → Backup, toque em **Pedir armazenamento permanente**: assim o Android não apaga os dados para liberar espaço.

Ao tocar e segurar o ícone aparecem os atalhos: *Lançar por voz*, *Despesas* e *Fechamento mensal*.

## 4. Manual de uso

**Primeiro passo:** em **Cartões**, cadastre os bancos (Nubank, Itaú…) e os cartões: tipo (crédito/débito), bandeira, limite, dia de fechamento e de vencimento. O app não pede nem guarda número do cartão, CVV ou senha.

**Lançar por voz:** toque no microfone (botão azul central, presente em todas as telas) e fale, por exemplo:

| Frase | O que o app entende |
|---|---|
| "Gastei 45 reais no mercado no Nubank" | despesa, R$ 45,00, Mercado, cartão do Nubank |
| "Paguei 120 reais de internet no Pix" | despesa no Pix (ou pagamento da conta "Internet", se houver uma pendente) |
| "Gastei 80 reais no cartão Itaú em três vezes" | compra no crédito, 3 parcelas |
| "Recebi 500 reais" / "Recebi 1500 de salário" | entrada |
| "Acrescenta 200 reais no dinheiro" | entrada em dinheiro |
| "Paguei a conta de luz" | marca a conta de luz pendente como paga |
| "Paguei a fatura do Nubank" | pagamento de fatura |
| "Quanto gastei este mês?" / "Quanto gastei no cartão Nubank?" / "Qual meu saldo?" | consulta, com resposta falada |

A data e a hora são preenchidas automaticamente ("ontem" e "anteontem" também funcionam). **Sempre aparece uma tela de confirmação** com todos os campos editáveis. Se faltar o valor, a forma de pagamento ou o cartão, o app avisa e não salva até você completar. Também dá para **digitar a frase** (funciona sem internet) ou usar **Despesa manual** / **Entrada manual**.

**Despesas e Entradas:** tabelas com pesquisa, filtros (período, categoria, banco, cartão, forma) e ordenação por data ou valor. Toque em uma linha para editar ou excluir. Os totais se atualizam na hora.

**Contas:** cadastre água, luz, internet, telefone, aluguel etc. com valor e vencimento. Toque em **Pagar** (ou fale "Paguei a conta de luz"). Contas vencidas aparecem em vermelho.

**Cartões de crédito:** cada cartão mostra o limite usado e o disponível, as faturas (aberta, fechada ou paga) e os parcelamentos ativos com quantas parcelas faltam.

### Como os valores são somados

- **Despesa** conta no mês da compra, pelo valor total, mesmo quando parcelada (o valor total nunca se repete em outros meses).
- **Parcelas** caem nas faturas seguintes. Compras no dia do fechamento ou depois vão para a próxima fatura.
- **Pagar a fatura não cria despesa nova**: só quita as parcelas daquela fatura e libera o limite. Pagamentos parciais são aceitos.
- **Contas** entram no saldo quando marcadas como pagas.
- **Saldo** = entradas − despesas − contas pagas.

## 5. Fechamento mensal

Em **Mais → Fechamento mensal**, escolha o mês e toque em **Exportar Excel (.xlsx)**. O arquivo `Gastos_Dezembro_2026.xlsx` tem as abas:

1. **RESUMO**: entradas, despesas, pagamentos de contas, saldo, despesas e faturas pendentes, gastos por forma de pagamento, por cartão e por categoria.
2. **DESPESAS**: ID, data, horário, descrição, estabelecimento, categoria, valor, banco, cartão, forma, parcelas e observações.
3. **ENTRADAS**
4. **PAGAMENTOS**: contas e faturas pagas no mês, mais as contas pendentes.
5. **CARTÕES**: limite, utilizado, disponível e faturas de cada cartão.
6. **PARCELAMENTOS**: compras parceladas, parcelas pagas e que faltam, saldo restante.
7. **CATEGORIAS**: valor, percentual e quantidade por categoria.

Também há **Exportar CSV** (separador `;`, abre direto no Excel em português) e **Salvar no Drive / compartilhar**, que envia o arquivo direto para o Google Drive, o e-mail etc.

Depois de exportar, o app pergunta se o arquivo foi salvo. Clicar em exportar **não prova** que o arquivo ficou guardado, por isso a confirmação é explícita (marcar a caixa + botão). Se responder "Ainda não", dá para confirmar depois no **Histórico de fechamentos**, que registra mês, data da exportação, quantidade de registros, nome do arquivo e a confirmação.

## 6. Retenção de 90 dias (proteção contra exclusão acidental)

O app guarda os lançamentos por até 90 dias. **Nada é apagado sem a sua confirmação.**

Ao abrir o app (e em **Mais → Manutenção**), ele verifica:

1. Quais registros têm 90 dias ou mais.
2. Se o mês deles tem fechamento exportado **e confirmado**, feito **depois** da última alteração do registro. Se você editou um lançamento antigo depois de exportar, ele só sai depois de uma nova exportação.
3. Se o registro não tem obrigação pendente.

Se houver registros que podem sair, aparece um aviso com a quantidade por tipo e os meses. A exclusão só acontece se você marcar "Confirmo que as planilhas desses meses estão salvas" e tocar em Excluir. Em "Manter os dados", nada é apagado. Nunca há limpeza silenciosa em segundo plano.

**Nunca são excluídos:** contas pendentes, parcelas futuras ou não pagas, compras com parcelas pendentes, pagamentos de faturas que ainda têm parcelas guardadas, bancos, cartões, configurações e o histórico de fechamentos. Cada exclusão fica registrada no fechamento do mês (quantidade e data).

O comparativo mensal do painel continua mostrando meses antigos, porque o resumo de cada fechamento fica guardado.

## 7. Backup e restauração

Em **Mais → Backup**:

- **Baixar backup JSON**: arquivo `Backup_MeuControleGastos_AAAA-MM-DD_HHhMM.json` com todos os dados e preferências (o PIN não vai junto). Guarde-o no Google Drive ou no computador. O app avisa quando você passa 7 dias sem backup.
- **Restaurar**: escolha o arquivo. O app valida o arquivo (formato, campos obrigatórios e valores) antes de mexer em qualquer coisa e mostra quantos registros ele tem. Depois você escolhe:
  - **Mesclar (recomendado)**: adiciona só o que não existe. Repetir a restauração não duplica nada.
  - **Substituir tudo**: apaga os dados atuais e grava os do backup. Pede confirmação explícita.
  - No fim, o app mostra quantos registros foram recuperados. Se der erro, nada é alterado (a restauração acontece numa única transação).

Para trocar de celular: faça o backup no antigo, instale o app no novo e restaure.

## 8. Segurança e privacidade

- Os dados financeiros ficam só no IndexedDB do aparelho. A política de segurança da página (CSP `connect-src 'self'`) impede o app de enviar dados a outros servidores.
- **PIN local** (Mais → Segurança): bloqueia a abertura do app e volta a bloquear depois de 1 minuto em segundo plano. Depois de 5 tentativas erradas, espera 30 segundos. O PIN é guardado como hash PBKDF2 com sal. **Importante:** o PIN não é criptografia profissional. Os dados continuam no armazenamento do navegador sem criptografia própria, então mantenha também o bloqueio de tela do celular. Se esquecer o PIN, é preciso apagar os dados do site e restaurar um backup.
- **Voz:** o reconhecimento é o nativo do navegador (gratuito, sem chave de API). No Chrome do Android, o áudio da frase pode ser transcrito pelo serviço de voz do Google. Os seus dados financeiros guardados não são enviados, só o áudio do que você falou. Se preferir não usar esse serviço, você tem três opções: a opção "Preferir reconhecimento no próprio aparelho" (quando o Chrome tiver suporte), digitar a frase (interpretação 100% local) ou o lançamento manual. A interpretação das frases é sempre local, por regras em português, sem IA.

## 9. Limitações conhecidas (e alternativas gratuitas)

| Limitação | Alternativa |
|---|---|
| O reconhecimento de voz depende do navegador. Firefox não tem suporte; no Chrome pode precisar de internet. | Digitar a frase (mesmo interpretador, offline) ou lançamento manual. O app avisa quando não há suporte. |
| O interpretador funciona por regras, sem IA, e pode não entender frases muito diferentes dos exemplos. | A tela de confirmação permite corrigir qualquer campo antes de salvar. |
| Não há sincronização automática entre aparelhos (não existe servidor). | Backup JSON + restauração com mesclagem sem duplicar. |
| Limpar os dados do navegador ou desinstalar o app apaga o IndexedDB. | Backups regulares e armazenamento permanente. |

## 10. Testes

```bash
# na raiz do repositório
node --test gastos/testes/unitarios.test.mjs
python3 -m http.server 8765 &          # serve a raiz, simulando o GitHub Pages em /gastos/
node gastos/testes/e2e.cjs             # precisa do Playwright com Chromium
```

O teste ponta a ponta emula um Pixel 7 e cobre: despesa manual, despesa por voz (com reconhecimento simulado), voz sem valor, entrada, dois bancos, três cartões, compra parcelada, pagamento de fatura sem duplicar, edição, exclusão com confirmação, totais e consulta, Excel com 7 abas e confirmação de salvamento, CSV, backup, restauração (inválida, válida e repetida sem duplicar), retenção de 90 dias (identificação, aviso ao abrir, recusa, confirmação, preservação de pendências), atualização do service worker sem perder dados, uso offline e requisitos de instalação do Chrome.

# Manual do Finanças

Guia completo de uso. Para instalar, veja o [README](../README.md) ou o [`LEIA-ME.txt`](../LEIA-ME.txt).

- [Uso diário](#uso-diário)
- [Onde ficam meus dados](#onde-ficam-meus-dados)
- [Backup e restauração](#backup-e-restauração)
- [Atualização](#atualização)
- [Senha local](#senha-local-opcional)
- [Importar extratos e faturas](#importar-extratos-e-faturas)
- [Categorização automática](#categorização-automática)
- [A receber](#a-receber)
- [Investimentos](#investimentos)
- [Imposto de Renda (IRPF)](#imposto-de-renda-irpf)
- [Open Finance via Meu Pluggy](#open-finance-via-meu-pluggy-opcional)
- [Assistente](#assistente-opcional)
- [Como o app calcula](#como-o-app-calcula-regras-contábeis)

## Uso diário

- **Abrir:** dois cliques em `start.bat` (Windows) ou `start.command` (Mac/Linux). Se o app já estiver aberto, ele só abre o navegador.
- **Encerrar:** feche a janela preta "Financas - servidor local", ou pressione `Ctrl+C` nela,
  ou use **Configurações → Sistema → Encerrar**. Os dados são gravados a cada alteração.
- **Esconder valores:** o ícone de olho no topo borra todos os valores (útil em público ou ao compartilhar a tela).

## Onde ficam meus dados

- Banco de dados: `data\finance.db`
- Cópias automáticas (antes de restaurar backup ou de atualizar o banco): `data\backups\`

O servidor escuta apenas em `127.0.0.1` (não fica visível na rede) e recusa requisições de outros sites.

## Backup e restauração

**Configurações → Backup e restauração → Exportar backup completo** gera um `.json` com tudo
(contas, transações, cartões, faturas, parcelas, categorias, metas, orçamentos, recorrências, investimentos, IRPF, pessoas, com os vínculos).
Para escolher a pasta de destino, ative no navegador "Perguntar onde salvar cada arquivo".
O app mostra a data do último backup e avisa se ele tiver mais de 7 dias. Senha e chaves (Pluggy, assistente) ficam fora do backup.

Também é possível copiar o arquivo `data\finance.db` com o app **fechado**.

**Restaurar:** **Configurações → Restaurar backup** e escolha o `.json`. O app pede confirmação antes de substituir os dados
e salva uma cópia dos dados atuais em `data\backups\` antes de restaurar. Se o arquivo for inválido, nada é alterado.

## Atualização

**Automática.** Toda vez que você abre o app pelo `start`, ele confere no GitHub se existe versão nova. Se existir,
baixa, troca os arquivos do app e só então abre (na janela preta aparece "Atualizando da versão X para a Y").
- Nunca mexe na pasta `data\`. Mudanças no banco são aplicadas por *migrations*, com cópia de segurança automática antes.
- A versão anterior fica em `.update\previous\` até a próxima atualização.
- Sem internet, ou se algo falhar, o app abre normalmente na versão que já está instalada.
- A consulta é um download comum do GitHub: nenhum dado seu é enviado.
- Para desligar: **Configurações → Segurança e sistema → Atualizações automáticas** (a versão instalada aparece ali).

**Manual** (com a automática desligada): feche o app, baixe o ZIP de novo no GitHub, copie por cima **mantendo a pasta
`data\`** e abra normalmente; ele reinstala as dependências e regera a interface se preciso.

## Senha local (opcional)

**Configurações → Proteção por senha.** Guardamos só o hash (scrypt). Se esquecer a senha:
feche o app, abra `data\finance.db` em um editor SQLite e apague a linha `password_hash` da tabela `app_settings`.

## Importar extratos e faturas

**Transações → Importar.**

- **Extrato em CSV** de conta: ignora linhas já importadas e lançamentos manuais equivalentes
  (mesmo valor, mesma conta/cartão, data até 3 dias de diferença). No extrato do Inter, aplicações/resgates podem virar
  transferências para uma conta de investimento e pagamentos de fatura viram pagamento do cartão (não despesa).
- **Fatura do cartão Inter em PDF** (destino = cartão): o texto é lido localmente. Uma linha "Parcela 3 de 5" vira uma única
  compra em 5x, com a 3ª parcela nessa fatura; nas faturas seguintes a mesma compra é reconhecida e não duplica. O valor
  total da compra é a parcela × N (pode diferir alguns centavos do banco). Pagamentos e estornos da fatura não são importados
  (pagamentos vêm do extrato; estornos registre na compra).
- **Fatura em PDF de outros bancos**: se o app não reconhece o formato, oferece **Ler com a IA**, usando o assistente
  (precisa da chave da OpenRouter, que tem opção gratuita). Só envia depois do seu clique. O texto da fatura vai para a
  OpenRouter com CPF e números longos (cartão, código de barras) apagados; nome e endereço podem ir. A IA pode errar:
  o app avisa se a soma das compras não bate com o total. Confira antes de importar. PDF escaneado (imagem) não funciona.
- Para outros bancos, a forma mais simples é o [Open Finance via Meu Pluggy](#open-finance-via-meu-pluggy-opcional).

As descrições de extrato de vários bancos são entendidas ("Compra no débito — Loja", Nubank "Transferência enviada pelo Pix|Fulano",
Itaú "PIX TRANSF FULANO 03/12", Bradesco "TRANSFERENCIA PIX DES: FULANO"…) e cada lançamento ganha um **nome de exibição** limpo
("iFood", "Uber", "Padaria Dona Marta"). A descrição original do banco nunca é alterada.

## Categorização automática

Tudo local, sem IA. Ordem de prioridade: **suas regras → seu histórico** (o que você já escolheu para aquele estabelecimento)
**→ código da loja (MCC) → palavras-chave** (iFood → Delivery, Uber → Transporte por app, farmácias, mercados…)
**→ forma de pagamento** (Pix, TED, boleto: só quando nada mais identifica).

**Transações → Categorizar** mostra os lançamentos agrupados por estabelecimento ou pessoa, com a sugestão já marcada:
confirme em lote e, se quiser, crie uma regra para os próximos. Categorias que você escolheu à mão nunca são trocadas.

## A receber

Para quando você paga algo por outra pessoa (conta dividida, compra no seu cartão). Na transação, informe quanto é de
cada pessoa (ou **Dividir igualmente**). A aba **A receber** mostra quanto cada uma deve, o que já pagou e o saldo:

- Compra no cartão (à vista ou parcelada) só é devida no mês de vencimento da fatura em que cai; parcelas futuras aparecem à parte.
- Pix recebidos com o nome da pessoa (ou um apelido cadastrado) são sugeridos como pagamento; os pagamentos abatem as dívidas mais antigas.
- **Copiar cobrança** gera um texto com os itens em aberto ("parcela 3/10") para mandar à pessoa. O app só copia; nada é enviado.

## Investimentos

Carteira por classe e instituição, compras/vendas com preço médio, proventos, eventos e comparação com CDI, IPCA e Ibovespa.
Cotações automáticas são **opcionais e vêm desligadas**: quando ligadas, só os códigos dos ativos (ex.: PETR4, BTC) são enviados
ao Banco Central, brapi.dev, CoinGecko e Yahoo Finance; nenhum valor, quantidade ou conta. Preços com atraso, não em tempo real.

## Imposto de Renda (IRPF)

Aba **Imposto de Renda**: organiza a declaração por **ano-calendário** (o exercício é o ano seguinte). Os valores são
**estimativas para conferência**: o app não substitui o programa da Receita Federal, e os PDFs/CSVs gerados não são a declaração
oficial nem arquivos de importação da Receita. Nada sai do computador.

Como usar, em ordem:

1. **Configurações tributárias**: confira as regras do ano. 2023 e 2024 vêm validadas (fonte: Receita Federal). 2025 e 2026 vêm
   **pendentes** (2025: limite do desconto simplificado divergente entre fontes; 2026: redução da Lei 15.270/2025, mas a tabela
   oficial do exercício 2027 ainda não foi publicada). Edite o JSON e marque “validada” só depois de conferir na fonte. Sem regra
   cadastrada, o imposto não é calculado; com regra pendente, tudo aparece como provisório.
2. **Rendimentos → Importar do app**: receitas viram “Não classificado” (agrupadas por descrição, mês a mês); o app não presume a
   natureza tributária. Classifique pelo informe de rendimentos ou use “Remover não classificados” para o que não é rendimento
   (ex.: Pix de reembolso). Rendimentos de investimentos (dividendos, JCP, FII, juros) já vêm classificados e marcados “a revisar”.
3. **Deduções → Buscar nas despesas**: sugere despesas de saúde/educação; farmácia, cursos livres e academia vêm com aviso.
   Limites (educação por pessoa, PGBL 12%, dependentes) vêm da regra do ano.
4. **Bens e direitos**: importa saldos das contas e investimentos pelo **custo de aquisição** (nunca pela cotação). Mostra
   patrimônio inicial/final, variação, adquiridos, vendidos e baixados.
5. **Investimentos e operações**: vendas importadas com custo pelo preço médio. Ações (isenção até R$ 20 mil/mês), ETFs, BDRs,
   FIIs (20%) e cripto (isenção até R$ 35 mil/mês) são apurados mês a mês com compensação de prejuízo dentro do ano. Imóveis,
   veículos e ativos no exterior ficam **pendentes de apuração**. Day trade e prejuízo de anos anteriores não são calculados.
6. **Documentos**: anexe PDF/PNG/JPEG (até 15 MB, conteúdo conferido) ligados aos lançamentos; a lista “o que falta” pode ser
   exportada. O app não lê o conteúdo dos documentos.
7. **Apuração**: compara deduções legais × desconto simplificado e indica o menor imposto estimado; salve fotografias por exercício.
8. **Revisão da declaração**: conferência + relatório completo ou resumo em PDF (imprimir → Salvar como PDF) e CSVs.

Importações não duplicam (cada item guarda a origem) e nunca alteram as transações, contas ou investimentos. “Copiar para o ano
seguinte” leva dependentes, bens (a situação de 31/12 vira a do ano anterior) e dívidas com saldo. Tudo entra no backup,
inclusive os comprovantes. CPF/CNPJ aparecem mascarados nas listas.

## Open Finance via Meu Pluggy (opcional)

Traz contas, cartões e transações reais pelo [Meu Pluggy](https://meu.pluggy.ai/api-guide) (uso pessoal, gratuito,
até 5 conexões). Cada pessoa usa a **própria** conta. Configuração em **Configurações → Conexões bancárias**:

1. Conecte seus bancos no Meu Pluggy (a autorização do banco acontece lá; o app nunca pede senha de banco).
2. No [Dashboard da Pluggy](https://dashboard.pluggy.ai), com a mesma conta: Applications → sua aplicação → Demo →
   Connect Account → escolha **MeuPluggy** (não o banco).
3. Cole no app o **Client ID** e o **Client Secret** da aplicação (o app confere antes de salvar) e o **ID de cada item**
   (aparece em Connected Items; um por banco — a Pluggy não deixa listar itens em contas pessoais).
4. Para cada conta devolvida, escolha para onde importar (uma conta/cartão existente ou “criar nova”), a data de início
   (padrão: dia seguinte ao último lançamento já existente, para não sobrepor extratos importados), o cartão que os
   pagamentos de fatura quitam e a conta para onde vão aplicações/resgates.
5. **Sincronizar agora** (ou ligue “sincronizar ao abrir”, 1× por dia).

Como os dados entram:
- Conta: entradas = receitas, saídas = despesas (com [categoria sugerida automaticamente](#categorização-automática)),
  pagamento de fatura = pagamento do cartão, aplicação/resgate = transferência. Pendentes/agendadas só entram quando liquidadas.
- Cartão: pelo mesmo importador das faturas em PDF (parcelas viram uma compra, estornos ligados à compra, pagamentos
  ignorados porque vêm da conta). O que já veio dos PDFs/CSVs não duplica.
- Cada transação é lembrada pela chave estável (`providerId`); o que você apagar no app não volta.
- O resumo mostra o saldo do app × o do banco. Uma conta criada pelo app tem o saldo inicial ajustado ao do banco.

Limites: a Pluggy entrega até 12 meses de histórico e atualiza os bancos a cada 24 h; a autorização da aplicação vale 1 ano
(o app avisa quando expira — reconecte no Dashboard). O Client Secret fica só neste computador (fora do backup) e só vai para api.pluggy.ai.

## Assistente (opcional)

Um chat sobre finanças no canto da tela e na aba **Assistente**, via [OpenRouter](https://openrouter.ai) com a **sua** chave
(você escolhe o modelo). Desligado até você configurar em **Configurações → Assistente**.
**Tem versão gratuita:** crie a chave sem colocar crédito e use o modelo `openrouter/free` (escolhe um modelo gratuito)
ou qualquer um terminado em `:free`. Os gratuitos têm limite de perguntas por minuto e por dia, e alguns provedores
podem guardar o que é enviado (confira em openrouter.ai → Settings → Privacy). Modelos pagos cobram por uso na sua conta.
Por padrão ele **não lê** seus dados. Se você ligar "Deixar o assistente ler meus dados", um resumo (saldos, faturas,
gastos por categoria, metas, transações recentes; sem números de cartão nem chaves) é enviado ao provedor do modelo a cada pergunta.

## Como o app calcula (regras contábeis)

| Situação | Saldo da conta | Despesa nos relatórios | Limite do cartão |
|---|---|---|---|
| Compra no débito | diminui na hora | conta na data da compra | — |
| Compra no crédito (à vista ou parcelada) | não muda | conta **o valor total** na data da compra | diminui o total |
| Pagamento de fatura | diminui | **não conta** (é quitação de dívida) | libera o valor pago |
| Transferência entre contas | sai de uma, entra na outra | não conta | — |
| Estorno | volta para a conta (débito) ou abate a fatura (crédito) | abate a despesa original | libera (crédito) |
| Lançamento com data futura | só quando a data chegar ("Agendada") | na data | — |

- Valores em **centavos inteiros** (sem erros de arredondamento). Parcelas: o resto dos centavos vai na 1ª.
- Fatura = mês do vencimento. Compras **no dia do fechamento ou depois** vão para a fatura seguinte.
- Status de fatura: *Aberta* (atual), *Futura*, *Fechada · aguardando pagamento*, *Paga*, *Vencida*. Pagamento parcial é aceito.
- Recorrências geram o lançamento na data prevista; um índice único no banco impede duplicar, mesmo reiniciando o app.
